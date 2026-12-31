// Builds the player's site into dist/site: `player` is for its own address, and `work` for each address where works run.
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pack } from '@jagveerllc/ayrport-file';
import { build } from 'esbuild';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const { version } = JSON.parse(await readFile(here('package.json'), 'utf8'));
/** Whether the app that the page offers has the signatures of Apple and Microsoft. */
const { signed } = JSON.parse(await readFile(here('../../apps/desktop/package.json'), 'utf8'));
const { resolve } = createRequire(import.meta.url);
const [PLAYER, WORK] = [here('dist/site/player/'), here('dist/site/work/')];

const mark = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 8).toUpperCase();

/** One script of the site, with these texts in it. */
async function script(path, texts = {}, format = 'iife') {
  const { outputFiles } = await build({
    entryPoints: [here(`src/${path}`)],
    bundle: true,
    write: false,
    format,
    minify: true,
    target: ['chrome120', 'firefox121', 'safari17.4'],
    legalComments: 'none',
    logLevel: 'warning',
    define: Object.fromEntries(
      Object.entries({ VERSION: version, SIGNED: signed, ...texts }).map(([name, text]) => [
        name,
        JSON.stringify(text),
      ])
    ),
  });
  return outputFiles[0].text;
}

/** Puts a file into the player's site, and gives its address. */
async function put(name, body) {
  await writeFile(join(PLAYER, name), body);
  return `/${name}`;
}
/** The same with a mark of what is in it, so that browsers can keep it for good. */
const putLasting = (name, body) => put(name.replace(/(\.\w+)$/, `-${mark(body)}$1`), body);

await rm(here('dist/site'), { recursive: true, force: true });
await mkdir(join(WORK, '__ayr'), { recursive: true });
await mkdir(join(PLAYER, 'examples'), { recursive: true });

// The addresses of works
const keeper = await script('works/keeper.ts');
if (/<\/script|<!--/i.test(keeper)) throw new Error('This script would end its element.');
const KEEPER_PAGE = `<!doctype html>\n<html lang="en">\n<meta charset="utf-8">\n<title>Ayrport Player</title>\n<script>${keeper}</script>\n</html>\n`;
await writeFile(join(WORK, '__ayr/keeper.html'), KEEPER_PAGE);
await writeFile(join(WORK, '__ayr/sw.js'), await script('works/sw.ts', { KEEPER_PAGE }));

// The page
const PAGE_LOADER = await script('site/saved-page.ts');
const READER = await putLasting(
  'reader.js',
  await script('site/reader.ts', { PAGE_LOADER }, 'esm')
);
const APP = await putLasting('app.js', await script('site/app.ts', { READER }, 'esm'));
const golos = dirname(resolve('@fontsource-variable/golos-text/package.json'));
const FONT = await putLasting(
  'golos-text.woff2',
  await readFile(join(golos, 'files/golos-text-latin-wght-normal.woff2'))
);
const style = (await readFile(here('src/site/style.css'), 'utf8')).replace('FONT', FONT);
const STYLE = await putLasting('style.css', style);
const start = await put('start.js', await script('site/start.ts', { APP }, 'esm'));
const html = (await readFile(here('src/site/index.html'), 'utf8')).replace('STYLE', STYLE);
await put('index.html', html);
const others = [];
for (const name of [
  'icon.svg',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
  'manifest.webmanifest',
])
  others.push(await put(name, await readFile(here(`src/site/${name}`))));

// What others made and is in these files
const lexer = dirname(dirname(resolve('es-module-lexer')));
const licenses = await put(
  'licenses.txt',
  [
    'Ayrport Player\n\nhttps://github.com/jagveerllc/ayr\n',
    await readFile(here('NOTICE'), 'utf8'),
    await readFile(here('LICENSE'), 'utf8'),
    'Golos Text, the font\n',
    await readFile(join(golos, 'LICENSE'), 'utf8'),
    'es-module-lexer\n',
    await readFile(join(lexer, 'LICENSE'), 'utf8'),
    'fflate\n',
    await readFile(join(dirname(dirname(resolve('fflate'))), 'LICENSE'), 'utf8'),
    'What it knows of Unicode\n',
    await readFile(here('../file/UNICODE-LICENSE.txt'), 'utf8'),
  ].join('\n----------------------------------------\n\n')
);

// What it needs without a network
const PAGE_FILES = ['/', start, APP, READER, STYLE, FONT, licenses, ...others];
const all = [html];
for (const path of PAGE_FILES.slice(1)) all.push(await readFile(join(PLAYER, path)));
const PAGE_NAME = `page-${mark(Buffer.concat(all.map((one) => Buffer.from(mark(one)))))}`;
await put('sw.js', await script('site/sw.ts', { PAGE_FILES, PAGE_NAME }));

// Works to try
const WORKS = here('../../eval/works/');
const examples = [];
for (const name of ['night-garden', 'the-last-lamp', 'slow-train', 'nine-words']) {
  const folder = join(WORKS, name);
  const files = [];
  let list;
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true }))
    if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name);
      const file = path.slice(folder.length + 1).replaceAll('\\', '/');
      const bytes = await readFile(path);
      if (file === 'ayr.json') list = JSON.parse(bytes);
      files.push({ name: file, read: () => bytes });
    }
  const { parts, problems } = await pack(files);
  if (!parts) throw new Error(`${name}: ${JSON.stringify(problems)}`);
  const { title, creators, description, cover } = list;
  const picture = cover.file.replace(/^.*(?=\.)/, name);
  await cp(join(folder, cover.file), join(PLAYER, 'examples', picture));
  await put(`examples/${name}.ayr`, Buffer.concat(parts));
  examples.push({
    file: `${name}.ayr`,
    picture,
    title,
    makers: creators.map((creator) => creator.name).join(', '),
    text: description,
  });
}
await put('examples/index.json', JSON.stringify(examples));
