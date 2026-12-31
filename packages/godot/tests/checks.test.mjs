// What the add-on checks before it exports, compared with what `ayrport check` finds. They have to say the same, because the
// add-on is in GDScript and can't use the other's code. Needs GODOT, the command of Godot.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { crc32, deflateSync } from 'node:zlib';
import { hiddenIn } from '../../file/dist/details.js';
import { Checker } from '../../file/dist/schema.js';
import { secretsIn } from '../../file/dist/secrets.js';
import { everyList, listTests } from '../../file/tests/lists.mjs';
import { mistakes, quiet, settings } from '../../file/tests/secrets.mjs';

const { GODOT } = process.env;
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const schema = JSON.parse(await readFile(here('../../../spec/ayr.schema.json'), 'utf8'));

/** The names of files with what is in them. */
const FILES = {
  ...settings,
  ...Object.fromEntries(
    [...Object.values(mistakes).flat(), ...quiet].map((text, i) => [`${i}.gd`, text])
  ),
  'windows.gd': Buffer.from(`\ufeffvar a := 1\n\n${mistakes['github-token']}\n`, 'utf16le'),
  'many.txt': Array.from({ length: 30 }, (_, i) => `ghp_${String(i).padStart(36, 'a')}`).join('\n'),
  'maps/index.js.map': '{}',
  '.env': 'A=1',
  id_rsa: 'x',
  'empty.txt': '',
};

const DETAILS = here('../../../tests/make/details/');
/** What only the command reads: films, which Godot doesn't play in these formats, and pictures that it doesn't show. */
const ONLY_THERE = /\.(gif|avif|mp4|webm|py)$/;
const bytes = (...parts) =>
  Buffer.concat(parts.map((part) => (part instanceof Uint8Array ? part : Buffer.from(part))));
const u32 = (value) => [value >>> 24, (value >> 16) & 255, (value >> 8) & 255, value & 255];
const pngPart = (type, ...data) => {
  const all = bytes(type, ...data);
  return bytes(u32(all.length - 4), all, u32(crc32(all)));
};
const png = (...data) =>
  bytes([137, 80, 78, 71, 13, 10, 26, 10], pngPart(...data), pngPart('IEND'));
const id3 = (flags, ...data) => {
  const all = bytes(...data, Buffer.alloc(20));
  return bytes('ID3\x03\0', [flags, 0, 0, all.length >> 7, all.length & 127], all);
};
const PHOTO = readFileSync(DETAILS + 'exif.jpg');
const wide = Buffer.from('Zoë Example', 'utf16le');
const CREATOR =
  '<x:xmpmeta><rdf:Description><dc:creator><rdf:Seq><rdf:li>Zoë &amp; Jane</rdf:li></rdf:Seq></dc:creator></rdf:Description></x:xmpmeta>';
const press = bytes('8BIM\x04\x04\0\0', u32(17), '\x1c\x02\x50\0\x0cJane Example\0');
/** What programs write in other ways than in the files of the collection. */
const MEDIA = {
  'packed.png': png('zTXt', 'Author\0\0', deflateSync('Jane Example')),
  'packet.png': png('iTXt', 'XML:com.adobe.xmp\0\x01\0\0\0', deflateSync(CREATOR)),
  'text.png': png('iTXt', 'Source\0\0\0en\0\0', 'file:///home/zoë/a.xcf'),
  'numbers.png': png(
    ...['zTXt', 'Raw profile type iptc\0\0'],
    deflateSync(`\niptc\n      ${press.length}\n${press.toString('hex')}\n`)
  ),
  'person.png': png('caBX', '{"@type":"Person","name":"Jane Example"}'),
  'nobody.png': png('tEXt', 'Copyright\0CC BY 4.0'),
  'wide.mp3': id3(0, 'TPE1', u32(wide.length + 3), [0, 0, 1, 0xff, 0xfe], wide),
  'spread.mp3': id3(128, 'TPE1', u32(wide.length + 3), [0, 0, 1, 0xff, 0, 0xfe], wide),
  'own.mp3': id3(0, 'TXXX', u32(32), [0, 0], '\0Source\0/Users/janeexample/a.wav'),
  'cover.mp3': id3(...[0, 'APIC', u32(PHOTO.length + 14), [0, 0], '\0image/jpeg\0\x03\0'], PHOTO),
  'old.mp3': bytes('\0TAG', 'A song'.padEnd(30, '\0'), 'Jane Example'.padEnd(95, '\0')),
  'drawing.svg': `<svg><!-- C:\\Users\\janeexample\\a.ai --><g x:export="/home/zoë/a.png"/>${CREATOR}</svg>`,
  'shown.svg': '<svg><text>By Jane Example, /home/janeexample/a</text></svg>',
};

/** The rules about a contents list that the add-on checks. */
const RULES = [
  ...['LIST-2', 'LIST-4', 'LIST-5', 'LIST-6', 'LIST-11', 'LIST-14'],
  ...['PRE-1', 'PRE-9', 'ACC-1', 'VER-7'],
];
/** Vocabularies that grow without the format. A word that they don't have is a warning. */
const GROW = /^(features|hazards|controls|digitalSourceType) /;

test('the add-on has the version of its package', async () => {
  const { version } = JSON.parse(await readFile(here('../package.json'), 'utf8'));
  const plugin = await readFile(here('../addons/ayrport/plugin.cfg'), 'utf8');
  assert.equal(/^version="(.*)"$/m.exec(plugin)[1], version);
});

test('each script of the add-on has its ID', async () => {
  // Without one, Godot makes up another in every project, and the copies of the add-on are no longer the same.
  const names = await readdir(here('../addons'), { recursive: true });
  const scripts = names.filter((name) => name.endsWith('.gd'));
  const ids = scripts.map((name) => readFileSync(here(`../addons/${name}.uid`), 'utf8'));
  for (const id of ids) assert.match(id, /^uid:\/\/[a-y0-8]+\n$/);
  assert.equal(new Set(ids).size, scripts.length);
});

describe('the checks of the export', { skip: GODOT ? false : 'GODOT is not set' }, () => {
  const lists = everyList(1500);
  // What an export puts into a list by itself, or never writes, isn't compared: licenses, and the list of the files.
  const works = listTests.filter(({ rules }) => rules.some((rule) => RULES.includes(rule)));
  let folder;
  let answers;
  let media;

  before(async () => {
    folder = await mkdtemp(join(tmpdir(), 'ayrport-godot-'));
    await cp(here('../addons'), join(folder, 'addons'), { recursive: true });
    await writeFile(join(folder, 'project.godot'), 'config_version=5\n');
    for (const [name, content] of Object.entries(FILES)) {
      await mkdir(dirname(join(folder, name)), { recursive: true });
      await writeFile(join(folder, name), content);
    }
    const details = (await readdir(DETAILS)).filter((name) => !ONLY_THERE.test(name));
    media = [
      ...(await Promise.all(details.map(async (name) => [name, await readFile(DETAILS + name)]))),
      ...Object.entries(MEDIA).map(([name, content]) => [name, bytes(content)]),
      // Broken ones.
      ...['exif.jpg', 'iptc.jpg', 'texts.png', 'info.wav'].flatMap((name) =>
        [40, 90, 150].map((end) => [name, readFileSync(DETAILS + name).subarray(0, end)])
      ),
    ].flatMap(([name, content]) =>
      [[], ['JANE EXAMPLE', 'Zoë']].map((people) => ({ name, content, people }))
    );
    await mkdir(join(folder, 'media'));
    for (const [i, { content }] of media.entries())
      await writeFile(join(folder, 'media', String(i)), content);
    const questions = {
      media: media.map(({ name, people }, i) => ({ name, people, file: `media/${i}` })),
      files: Object.keys(FILES).map((name) => `res://${name}`),
      lists,
      works: works.map(({ list }) => list),
    };
    await writeFile(join(folder, 'questions.json'), JSON.stringify(questions));
    const { stdout, stderr } = await promisify(execFile)(GODOT, [
      ...['--headless', '--path', folder, '--script', here('ask.gd'), '--'],
      ...[join(folder, 'questions.json'), join(folder, 'answers.json')],
    ]);
    assert.doesNotMatch(stdout + stderr, /SCRIPT ERROR/);
    answers = JSON.parse(await readFile(join(folder, 'answers.json'), 'utf8'));
  });
  after(() => rm(folder, { recursive: true, force: true }));

  test('find the same passwords and keys', () => {
    for (const [name, content] of Object.entries(FILES)) {
      const said = answers.files[`res://${name}`];
      const found = secretsIn(name, Buffer.from(content));
      assert.equal(said.length, found.length, `${name}: ${said}`);
      for (const [i, { allow, message }] of found.entries())
        assert.ok(
          said[i].includes(allow) && said[i].includes(message.slice(0, -1)),
          `${said[i]} ${message} ${allow}`
        );
    }
  });

  test('find the same hidden details in pictures and sounds', () => {
    const found = media.map(
      ({ name, content, people }) => hiddenIn(name, content, people)?.message ?? ''
    );
    assert.ok(found.filter(Boolean).length > 25);
    for (const [i, { name, people }] of media.entries())
      assert.equal(answers.media[i], found[i], `${name} ${people}`);
  });

  test('find the same mistakes in a contents list', () => {
    // The place and the kind of each mistake. How a value is quoted is up to each.
    const short = (wrong) => wrong.map((text) => text.split(' ').slice(0, 2).join(' ')).sort();
    for (const [i, list] of lists.entries()) {
      const text = JSON.stringify(list);
      // Godot reads the character with the number 0 as another one, and writes that into the file.
      if (text.includes('\\u0000')) continue;
      const checker = new Checker(schema);
      checker.check(schema, list);
      const { wrong, unknown } = answers.lists[i];
      assert.deepEqual(short(wrong), short(checker.wrong), `${wrong} ${checker.wrong} ${text}`);
      assert.deepEqual(unknown.sort(), checker.unknown.map(({ path }) => path).sort(), text);
    }
  });
  test('refuse the lists that the test collection refuses', () => {
    // The first two get a sentence or a value elsewhere. Godot reads the third as another character.
    const others = ['id is missing', 'files is missing', 'title has a zero'];
    const wrong = works.flatMap(({ about, valid }, i) =>
      others.includes(about) || GROW.test(about) || valid === !answers.works[i].length
        ? []
        : [`${about}: ${valid} ${answers.works[i]}`]
    );
    assert.deepEqual(wrong, []);
  });
});
