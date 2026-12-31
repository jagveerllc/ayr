// Puts the app into dist: its own code, and the player as packages/player has built it.
import { cp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const all = {
  bundle: true,
  platform: 'node',
  target: 'node24',
  external: ['electron'],
  legalComments: 'none',
  logLevel: 'warning',
};

await rm(here('dist'), { recursive: true, force: true });
const { metafile } = await build({
  ...all,
  entryPoints: [here('src/main.ts')],
  format: 'esm',
  outfile: here('dist/main.js'),
  metafile: true,
  // Some packages in it still ask for the parts of Node in the older way.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});
await build({
  ...all,
  entryPoints: [here('src/preload.ts')],
  format: 'cjs',
  outfile: here('dist/preload.cjs'),
});
await cp(here('../../packages/player/dist/site'), here('dist/site'), { recursive: true });

// Whoever offers the app to others can name a Privacy Policy and terms. The page shows them at its end.
const { PRIVACY_POLICY, TERMS_OF_SERVICE } = process.env;
const links = Object.entries({
  'privacy-policy': PRIVACY_POLICY,
  'terms-of-service': TERMS_OF_SERVICE,
})
  .filter(([, address]) => address)
  .map(([what, address]) => `<link rel="${what}" href="${new URL(address).href}" />\n`);
const page = here('dist/site/player/index.html');
await writeFile(
  page,
  (await readFile(page, 'utf8')).replace('</head>', () => `${links.join('')}</head>`)
);

// What others made and is in the app: the player's own list, the packages in main.js, and then those of Electron and Chromium.
const read = (path) => readFile(here(path), 'utf8');
const packages = new Set(
  Object.keys(metafile.inputs).flatMap(
    (path) => /^.*node_modules\/(@[^/]+\/)?[^/]+/.exec(path)?.[0] ?? []
  )
);
const texts = [await read('dist/site/player/licenses.txt')];
for (const folder of [...packages].sort()) {
  const { name, license } = JSON.parse(await readFile(`${folder}/package.json`, 'utf8'));
  const file = (await readdir(folder)).find((one) => /^licen[cs]e/i.test(one));
  texts.push(`${name}\n\n${file ? await readFile(`${folder}/${file}`, 'utf8') : license}`);
}
texts.push(`Electron\n\n${await read('node_modules/electron/dist/LICENSE')}`);
const text = texts
  .join('\n----------------------------------------\n\n')
  .replace(/[&<]/g, (sign) => `&#${sign.charCodeAt(0)};`);
const chromium = await read('node_modules/electron/dist/LICENSES.chromium.html');
await writeFile(
  here('dist/licenses.html'),
  chromium.replace('<body>', () => `<body>\n<pre style="white-space: pre-wrap">${text}</pre>`)
);
