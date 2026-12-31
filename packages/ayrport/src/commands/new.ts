import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { filesBelow, godotExport, quoted } from '../disk.js';
import { line, say } from '../print.js';

/** What there is to start from: what it makes, and where its content is. */
export const TEMPLATES: Record<string, { makes: string; content: string }> = {
  poem: { makes: 'a poem, with its line breaks', content: 'index.html has the poem.' },
  gallery: {
    makes: 'one or more pictures, which can move',
    content: 'index.html names the pictures, and pictures/ has them.',
  },
  track: {
    makes: 'a piece of music or speech, with its words',
    content: 'index.html names the sound and has its words.',
  },
  story: {
    makes: 'a story in scenes, with pictures, sound and choices',
    content: 'story.json has the story, art/ its pictures and audio/ its recordings.',
  },
  'web-game': {
    makes: 'a game on a canvas, with keys, touch and gamepad, saves, a board and achievements',
    content: 'nights.json has the levels, words.js the texts and game.js the rules.',
  },
  'web-app': {
    makes: 'an app with forms that keeps what people enter, also from two windows at once',
    content: 'start.json has the first list, words.js the texts and list.js what is kept.',
  },
  'godot-2d': {
    makes: 'a Godot project: run, jump and light lamps in three levels',
    content: 'levels/ has the levels, parts/ what is in them and game/ the menu and the rules.',
  },
  'godot-3d': {
    makes: 'a Godot project: roll a marble through three islands',
    content: 'levels/ has the levels, parts/ what is in them and game/ the menu and the rules.',
  },
};

const GUIDE = 'https://github.com/jagveerllc/ayr/blob/main/packages/ayrport/templates/README.md';

export const HELP = `ayrport new <template> <folder>

Makes a folder for a new work. It is whole from the start, so it can be packed at once, and you put your own content into it.

${Object.entries(TEMPLATES)
  .map(([name, { makes }]) => `  ${name.padEnd(12)} ${makes}`)
  .join('\n')}

  --title <text>    the title of the work. Without it, the name of the folder
  --by <name>       who made it, as people should read it

More about each: ${GUIDE}`;

const from = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));

export async function run(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      title: { type: 'string' },
      by: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [name, folder, ...others] = positionals;
  if (values.help || !name || !folder || others.length) {
    say(HELP);
    return values.help ? 0 : 2;
  }
  const template = Object.hasOwn(TEMPLATES, name) && TEMPLATES[name];
  if (!template) {
    say(`There is no template "${line(name)}".\n\n${HELP}`);
    return 2;
  }
  const inside = await readdir(folder).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  if (inside.length) throw new Error(`${folder} is there already, and isn't empty.`);
  const title = values.title?.trim() || titleFrom(folder);
  await create(name, folder, { title, maker: values.by?.trim() || NOBODY });
  const path = line(quoted(folder));
  say(
    [
      `ok   ${line(title)}: ${template.makes}, in ${path}`,
      `     ${template.content} ayr.json says what the work is and who made it, and names the cover.`,
      ...(isGodot(name)
        ? [
            `     Open its project.godot in Godot 4.7 to play and change it. This puts the .ayr file into ${path}:`,
            `     ${line(godotExport(folder))}`,
          ]
        : [
            `     ayrport dev ${path}     shows it, and every change at once`,
            `     ayrport pack ${path}    makes the .ayr file`,
          ]),
      ...(values.by ? [] : [`     Its maker is "${NOBODY}" for now. Write yours into ayr.json.`]),
      `     ${GUIDE}#${name}`,
    ].join('\n')
  );
  return 0;
}

const NOBODY = 'Your name';
const isGodot = (name: string) => name.startsWith('godot-');

/** `my-first_poem` is "My first poem". */
function titleFrom(folder: string): string {
  const words =
    basename(resolve(folder))
      .replace(/[-_\s]+/g, ' ')
      .trim() || 'Untitled';
  return words[0]!.toUpperCase() + words.slice(1);
}

/** Copies a template, with a new title, maker and ID (ID-2), and with what every work from a template has. */
export async function create(
  name: string,
  folder: string,
  { title, maker }: { title: string; maker: string }
): Promise<void> {
  const template = from(`templates/${name}`);
  const list = JSON.parse(await readFile(join(template, 'ayr.json'), 'utf8'));
  const own: [string, string][] = [
    [list.title, title],
    [list.creators[0].name, maker],
  ];
  const write = async (path: string, content: string | Uint8Array) => {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), content, { flag: 'wx' });
  };
  for (const file of (await filesBelow(template)).files) {
    const bytes = await file.read();
    const escape = ESCAPES[extname(file.name)];
    let content: string | Uint8Array = bytes;
    if (escape) {
      content = new TextDecoder().decode(bytes);
      for (const [old, now] of own) content = content.replaceAll(escape(old), () => escape(now));
    }
    if (file.name === 'ayr.json')
      content = (content as string).replace(/"format": .*\n/, `$&  "id": "${randomUUID()}",\n`);
    await write(file.name, content);
  }
  if (isGodot(name)) {
    // What both games have. The add-on brings the SDK and the license into the .ayr file.
    for (const [part, inside] of [
      ['templates/godot', ''],
      ['dist/addons', 'addons/'],
    ] as const)
      for (const file of (await filesBelow(from(part))).files)
        // npm leaves a file named .gitignore out of a package.
        await write(inside + file.name.replace(/^gitignore$/, '.gitignore'), await file.read());
    return;
  }
  await write('ayrport.js', await readFile(new URL(import.meta.resolve(SDK))));
  const terms = await Promise.all(
    ['NOTICE', 'LICENSE'].map((path) => readFile(from(path), 'utf8'))
  );
  await write('licenses/ayrport.txt', [LICENSED, ...terms].join('\n\n'));
}

const SDK = '@jagveerllc/ayrport-sdk/ayrport.js';
const LICENSED = `This work began with a template of the Ayrport format. What came with the template has the license below. It asks that this file
stays with the work. What you wrote, drew or recorded yourself is yours, under any terms you like.`;

const inJson = (text: string) => JSON.stringify(text).slice(1, -1);

/** How a text is written in the files that have the title or the maker in them. */
const ESCAPES: Record<string, (text: string) => string> = {
  '.html': (text) => text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`),
  '.json': inJson,
  '.godot': inJson,
};
