// Files for the rules about ayr.json that need the bytes of a file. lists.json has the cases that a list alone can show.
import { readFileSync } from 'node:fs';
import { on, right, wrong } from './container.mjs';
import { GIF, hugePng, movingPng, png } from './picture.mjs';
import { json, source, uuid } from './work.mjs';
import { extra } from './zip.mjs';

/** Changes the text of ayr.json. */
const text = (change) => ({ text: (contents) => change(json(contents)) });
/** Puts a member in front of the others, as it is written. */
const member = (written) => text((all) => all.replace('{', `{${written},`));
const nested = (depth) => `"example.com:deep": ${'['.repeat(depth - 1)}${']'.repeat(depth - 1)}`;
const MIB = 2 ** 20;
/** Fills ayr.json up to that many bytes, in lines that are short enough for every editor. */
const long = (bytes) =>
  text((all) => {
    const start = all.replace('{', '{"example.com:long": ["');
    const more = bytes - Buffer.byteLength(start) - '"],'.length;
    return all.replace('{', `{"example.com:long": ["${'x'.repeat(more)}"],`);
  });

const MP3 = readFileSync(new URL('players/media/sound.mp3', import.meta.url));
const AVIF = readFileSync(new URL('players/media/picture.avif', import.meta.url));
const FILM = readFileSync(new URL('players/media/film-vp9.webm', import.meta.url));
const cover = (name, data, type) => ({
  files: { 'media/cover.png': null, [name]: type ? { data, type } : data },
  list: { cover: { file: name, alt: 'A cover' } },
});
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800"><path d="M0 0h1200v800z"/></svg>';
/** What a reader doesn't look for. A program that checks works says it. */
const CHECKED = { answer: ['open'] };
const OTHER = { 'main.txt': 'What was edited.', 'notes/plan.txt': 'What was planned.' };

const sourceWith = (change) => source(OTHER, change);
export const sourceWritten = (write) => source(OTHER, undefined, write);
/** The source part, with other files than its list says. */
const sourceBut = (files) => {
  const good = source(OTHER);
  return { ...good, files: { ...good.files, ...files } };
};

const EVERYTHING = {
  version: '2.10.3-rc.1',
  title: 'Everything at once 🌙',
  description: 'Every member of the contents list.\n\nA second paragraph.',
  language: 'en-GB',
  translations: {
    de: { title: 'Alles auf einmal', description: 'Jedes Feld der Liste.' },
    'zh-Hant': { title: '一次全部', description: '清單的每一個欄位。' },
  },
  creators: [
    { name: 'Mara Example', role: 'Pictures', homepage: 'https://example.com/mara?a=1#b' },
    { name: 'Ilo Example' },
  ],
  copyright: '© 2026 Mara Example',
  license: { spdx: '(MIT OR Apache-2.0) AND CC-BY-4.0' },
  date: '2026-12-31',
  changes: 'More of everything.',
  homepage: 'https://example.com/',
  basedOn: [
    {
      id: uuid('an older work'),
      title: 'An older work',
      creators: [{ name: 'Olga Example' }],
      license: { name: 'My own license', file: 'texts/license.txt' },
      homepage: 'http://example.com/older',
    },
  ],
  color: '#1c2a4f',
  action: 'explore',
  categories: ['picture', 'poem', 'example.com:postcard'],
  tags: ['test', 'every member'],
  content: { audience: 'mature', notes: ['Has every member there is'] },
  accessibility: {
    features: ['alternativeText', 'transcript'],
    hazards: ['noFlashingHazard', 'noMotionSimulationHazard', 'noSoundHazard'],
    controls: ['fullKeyboardControl', 'fullTouchControl'],
    summary: 'All of it is text.\nIt needs no sound.',
  },
  display: { layout: 'tall', inputs: ['keyboard', 'touch'], sound: 'optional', howTo: 'Read it.' },
  requires: [],
  uses: ['saves', 'scores', 'achievements', 'fullscreen', 'example.com:rooms'],
  chapters: [
    { id: 'one', title: 'One', entry: 'index.html#one' },
    { id: 'two', title: 'Two', entry: 'texts/two page.html?chapter=2#top' },
  ],
  previews: [
    {
      id: 'try',
      mode: 'challenge',
      title: 'Try it',
      objective: 'Find the moon.',
      seconds: 30,
      entry: 'index.html?preview=try',
      continueAt: 'two',
      files: ['index.html', 'media/cover.png'],
    },
    {
      id: 'part',
      mode: 'excerpt',
      title: 'A part',
      seconds: 60,
      entry: 'texts/two page.html?preview=part',
      files: ['texts/two page.html', 'media/cover.png'],
    },
  ],
  boards: [
    { id: 'points', title: 'Points', order: 'highest', format: 'number', decimals: 2 },
    { id: 'fastest', title: 'Fastest', order: 'lowest', format: 'time' },
  ],
  achievements: [
    { id: 'seen', title: 'Seen', description: 'See everything.', hidden: false },
    { id: 'found', title: 'Found', description: 'Find what is hidden.', hidden: true },
  ],
  'example.com:editor': { template: 'gallery', revision: 12 },
};

/** The work that has every member. */
export const everything = {
  list: { ...EVERYTHING, ...sourceWith().list },
  files: {
    'texts/license.txt': 'You can do with it what you want.',
    'texts/two page.html': '<!doctype html><title>Two</title><p id="top">The second page.',
    'media/sound.txt': 'The words that are spoken.',
    'media/picture.svg': {
      data: SVG,
      list: {
        description: 'A black rectangle.\nNothing else.',
        creators: [{ name: 'Olga Example' }],
        copyright: '© 2025 Olga Example',
        license: { spdx: 'CC0-1.0' },
        origin: 'https://example.com/pictures/1',
        digitalSourceType: 'digitalCreation',
        transcript: 'media/sound.txt',
      },
    },
    ...sourceWith().files,
  },
};

export const contents = [
  right(
    'right-everything',
    ['LIST-2', 'LIST-3', 'LIST-4', 'LIST-5', 'LIST-6', 'VER-7'],
    'Every member of the contents list is there.',
    everything
  ),

  // LIST-1: the text itself
  right(
    'right-list-spaces',
    ['LIST-1'],
    'ayr.json has tabs, line ends of Windows and an empty line at its end.',
    { text: (all) => JSON.stringify(all, null, '\t').replaceAll('\n', '\r\n') + '\r\n\r\n' }
  ),
  right(
    'right-list-escapes',
    ['LIST-1'],
    'ayr.json has only ASCII, and everything else is written with \\u, a moon as a pair.',
    {
      list: { title: 'Größe 🌙 "quoted" \\ /' },
      text: (all) =>
        json(all)
          .replaceAll('/', '\\/')
          .replace(/[^\0-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`),
    }
  ),
  right(
    'right-list-numbers',
    ['LIST-1'],
    'Numbers are written as 1.0, 1e1 and 791.0. A number is its value.',
    {
      list: {
        previews: [
          { id: 'a', mode: 'excerpt', title: 'A', seconds: 10, entry: 'index.html?preview=a' },
        ],
        boards: [{ id: 'b', title: 'B', order: 'highest', format: 'number', decimals: 1 }],
      },
      text: (all) =>
        json(all)
          .replace('"seconds": 10', '"seconds": 1e1')
          .replace('"decimals": 1', '"decimals": 1.0')
          .replace('"size": 791', '"size": 791.0'),
    }
  ),
  right(
    'right-list-number-long',
    ['LIST-1'],
    'A size is written as 791.00000000000000000001. The double that this is has no fraction.',
    { text: (all) => json(all).replace('"size": 791', '"size": 791.00000000000000000001') }
  ),
  right(
    'right-list-deep',
    ['LIST-1'],
    'Objects and lists are nested 32 deep, counted from the outermost object.',
    member(nested(32))
  ),
  right(
    'right-list-almost-twice',
    ['LIST-1'],
    'Two members have names that differ only in how an é is made of characters. These are two names.',
    member('"example.com:\\u00e9": 1, "example.com:e\\u0301": 2')
  ),
  wrong(
    'ver-7-proto',
    ['VER-7', 'VER-4'],
    'A member that a reader doesn’t know is called __proto__, and it has a title in it. It should have a prefix, and a reader ignores it.',
    member('"__proto__": {"title": 5, "example.com:x": 1}'),
    { answer: ['open'] }
  ),
  right(
    'right-addition-proto',
    ['VER-7', 'VER-6'],
    'An addition has a member in it that is called __proto__.',
    member('"example.com:editor": {"__proto__": {"layers": 3}, "revision": 12}')
  ),
  right(
    'right-list-large-number',
    ['LIST-1'],
    'A member that a reader doesn’t know has the number 1e400, which is larger than most programs can hold.',
    member('"example.com:large": 1e400')
  ),
  right('right-list-long', ['LIST-1'], 'ayr.json has exactly 1 MiB.', long(MIB), { large: true }),
  wrong('list-1-too-long', ['LIST-1'], 'ayr.json has 1 MiB and one byte.', long(MIB + 1), {
    large: true,
  }),
  wrong(
    'list-1-mark',
    ['LIST-1'],
    'ayr.json begins with a byte order mark.',
    text((all) => '\ufeff' + all)
  ),
  wrong('list-1-latin-1', ['LIST-1'], 'ayr.json is in Latin-1: the ö of its title is one byte.', {
    list: { title: 'Größe' },
    text: (all) => Buffer.from(json(all), 'latin1'),
  }),
  wrong(
    'list-1-utf-16',
    ['LIST-1'],
    'ayr.json is in UTF-16.',
    text((all) => Buffer.from(all, 'utf16le'))
  ),
  wrong(
    'list-1-surrogate-bytes',
    ['LIST-1'],
    'The title has half of a surrogate pair, written as three bytes (ED A0 BD), which is no UTF-8.',
    {
      list: { title: 'Moon ###' },
      text: (all) =>
        Buffer.concat(
          json(all)
            .split('###')
            .flatMap((part, i) =>
              i ? [Buffer.from([0xed, 0xa0, 0xbd]), Buffer.from(part)] : [Buffer.from(part)]
            )
        ),
    }
  ),
  wrong(
    'list-1-half-pair',
    ['LIST-1'],
    'The title has half of a surrogate pair, written as \\ud83c.',
    { list: { title: 'Moon ###' }, text: (all) => json(all).replace('###', '\\ud83c') }
  ),
  wrong(
    'list-1-half-pair-in-name',
    ['LIST-1'],
    'The name of a member that a reader doesn’t know has half of a surrogate pair.',
    member('"example.com:\\udf19": 1')
  ),
  wrong(
    'list-1-twice',
    ['LIST-1'],
    'There are two titles. Most programs take the last one and say nothing.',
    member('"title": "Another title"')
  ),
  wrong(
    'list-1-twice-escaped',
    ['LIST-1'],
    'There are two titles, and one is written as \\u0074itle.',
    member('"\\u0074itle": "Another title"')
  ),
  wrong(
    'list-1-twice-inside',
    ['LIST-1'],
    'The cover has two descriptions.',
    text((all) => all.replace('"cover": {', '"cover": {"alt": "Another description",'))
  ),
  wrong(
    'list-1-twice-unknown',
    ['LIST-1'],
    'A member that a reader doesn’t know has the same member twice.',
    member('"example.com:x": {"a": 1, "a": 1}')
  ),
  wrong(
    'list-1-deep',
    ['LIST-1'],
    'Objects and lists are nested 33 deep, in a member that a reader doesn’t know.',
    member(nested(33))
  ),
  wrong(
    'list-1-very-deep',
    ['LIST-1'],
    'Lists are nested 100,000 deep. A reader must not run out of its stack.',
    member(nested(100000))
  ),
  wrong(
    'list-1-list',
    ['LIST-1'],
    'ayr.json is a list with the object in it.',
    text((all) => `[${all}]`)
  ),
  wrong(
    'list-1-null',
    ['LIST-1'],
    'ayr.json is null.',
    text(() => 'null')
  ),
  wrong(
    'list-1-empty',
    ['LIST-1'],
    'ayr.json has no bytes.',
    text(() => '')
  ),
  wrong(
    'list-1-two',
    ['LIST-1'],
    'ayr.json has two objects, one behind the other.',
    text((all) => all + '\n{}')
  ),
  wrong(
    'list-1-cut',
    ['LIST-1'],
    'The last brace of ayr.json is missing.',
    text((all) => all.slice(0, -1))
  ),
  wrong(
    'list-1-comma',
    ['LIST-1'],
    'There is a comma behind the last member.',
    text((all) => all.replace(/\n\}$/, ',\n}'))
  ),
  wrong(
    'list-1-comment',
    ['LIST-1'],
    'There is a comment.',
    text((all) => all.replace('{', '{ /* the title comes later */'))
  ),
  wrong(
    'list-1-quotes',
    ['LIST-1'],
    'The title is in single quotes.',
    text((all) => all.replace(/"title": "([^"]*)"/, `"title": '$1'`))
  ),
  wrong(
    'list-1-number',
    ['LIST-1'],
    'A number begins with a zero: 010.',
    member('"example.com:x": 010')
  ),
  wrong(
    'list-1-nan',
    ['LIST-1'],
    'A member that a reader doesn’t know has the value NaN.',
    member('"example.com:x": NaN')
  ),
  wrong(
    'list-1-tab',
    ['LIST-1'],
    'There is a tab in a text that isn’t written as \\t.',
    member('"example.com:x": "a\tb"')
  ),
  wrong(
    'list-1-zero-byte',
    ['LIST-1'],
    'There is a zero byte behind the object.',
    text((all) => all + '\0')
  ),

  // LIST-3: the list and the ZIP
  wrong('list-3-not-listed', ['LIST-3'], 'text.txt is in the ZIP and not in files.', {
    files: { 'text.txt': 'A' },
    listed: (files) => files.filter(({ path }) => path !== 'text.txt'),
  }),
  wrong('list-3-not-there', ['LIST-3'], 'text.txt is in files and not in the ZIP.', {
    files: { 'text.txt': 'A' },
    entries: (entries) => entries.filter(({ name }) => name !== 'text.txt'),
  }),
  wrong('list-3-twice', ['LIST-3'], 'text.txt is in files twice.', {
    files: { 'text.txt': 'A' },
    listed: (files) => [...files, files.at(-1)],
  }),
  wrong('list-3-case', ['LIST-3'], 'The file text.txt is called Text.txt in files.', {
    files: { 'text.txt': 'A' },
    listed: (files) =>
      files.map((file) => (file.path === 'text.txt' ? { ...file, path: 'Text.txt' } : file)),
  }),
  wrong(
    'list-3-form',
    ['LIST-3', 'ZIP-12'],
    'In files, the ö of größe.txt is an o with two dots behind it. In the ZIP it is one character.',
    {
      files: { 'größe.txt': 'A' },
      listed: (files) => files.map((file) => ({ ...file, path: file.path.normalize('NFD') })),
    }
  ),
  wrong('list-3-size', ['LIST-3'], 'files says that text.txt has one byte more than it has.', {
    files: { 'text.txt': 'A' },
    listed: (files) =>
      files.map((file) => (file.path === 'text.txt' ? { ...file, size: 2 } : file)),
  }),
  ...['mimetype', 'ayr.json'].map((name) =>
    wrong(`list-3-${name.replace('.', '-')}`, ['LIST-3'], `${name} is in files.`, {
      listed: (files) => [...files, { ...files[0], path: name, type: 'text/plain', size: 31 }],
    })
  ),
  wrong('list-3-source', ['LIST-3'], 'A file of the source part is in files.', {
    ...sourceWith(),
    listed: (files) => [
      ...files,
      { path: 'source/main.txt', type: 'text/plain', size: 16, sha256: files[0].sha256 },
    ],
  }),
  wrong('list-3-meta-inf', ['LIST-3'], 'A file in META-INF/ is in files.', {
    files: { 'META-INF/a.txt': 'A' },
    listed: (files) => [
      ...files,
      { path: 'META-INF/a.txt', type: 'text/plain', size: 1, sha256: files[0].sha256 },
    ],
  }),

  // LIST-8 and LIST-12: what the pictures and texts are
  right(
    'list-8-largest',
    ['LIST-8'],
    'The cover has 4,096 by 4,096 pixels.',
    cover('media/cover.png', png(4096, 4096))
  ),
  right(
    'list-8-small',
    ['LIST-8'],
    'The cover has 640 by 360 pixels, less than it should.',
    cover('media/cover.png', png(640, 360)),
    { advice: true }
  ),
  wrong(
    'list-8-svg',
    ['LIST-8'],
    'The cover is an SVG. Its type in files says so.',
    cover('media/cover.svg', SVG),
    CHECKED
  ),
  wrong(
    'list-8-gif',
    ['LIST-8'],
    'The cover is a GIF. Its type in files says so.',
    cover('media/cover.gif', GIF),
    CHECKED
  ),
  wrong(
    'list-8-moves',
    ['LIST-8'],
    'The cover is a PNG with two frames.',
    cover('media/cover.png', movingPng(1200, 632)),
    CHECKED
  ),
  wrong(
    'list-8-wide',
    ['LIST-8'],
    'The cover is 4,104 pixels wide.',
    cover('media/cover.png', png(4104, 8)),
    CHECKED
  ),
  wrong(
    'sec-15-cover',
    ['LIST-8', 'SEC-15'],
    'The cover says that it has 30,000 by 30,000 pixels. The file is small, and the picture would take up to 3.6 GB of memory.',
    cover('media/cover.png', hugePng(30000, 30000)),
    CHECKED
  ),
  wrong(
    'list-12-type',
    ['LIST-8', 'LIST-12'],
    'The type of the cover is image/jpeg, and it is a PNG.',
    cover('media/cover.jpg', png(1200, 632), 'image/jpeg'),
    CHECKED
  ),
  wrong(
    'list-12-latin-1',
    ['LIST-12'],
    'text.txt is in Latin-1, and its type is text/plain.',
    { files: { 'text.txt': Buffer.from('Größe', 'latin1') } },
    CHECKED
  ),
  wrong(
    'list-12-json',
    ['LIST-12'],
    'data.json is in UTF-16.',
    { files: { 'data.json': Buffer.from('{"a": "é"}', 'utf16le') } },
    CHECKED
  ),

  // What a program that checks files says beside the rules
  right(
    'acc-4-picture',
    ['ACC-4'],
    'media/moon.png has no description in files.',
    { files: { 'media/moon.png': png(8, 8) } },
    { advice: true }
  ),
  right(
    'acc-4-speech',
    ['ACC-4'],
    'media/voice.mp3 has neither a description nor a transcript. The words are in media/voice.txt, and files doesn’t say so.',
    {
      files: {
        'media/voice.mp3': { data: MP3, type: 'audio/mpeg' },
        'media/voice.txt': 'Good evening.',
      },
    },
    { advice: true }
  ),
  right(
    'acc-4-film',
    ['ACC-4'],
    'media/film.webm has a description, and nothing says that there are captions or a transcript.',
    {
      files: {
        'media/film.webm': { data: FILM, list: { description: 'Two people talk at a table.' } },
      },
    },
    { advice: true }
  ),
  right(
    'run-18-avif',
    ['RUN-18'],
    'A picture is there only as AVIF, which not every player shows.',
    {
      files: {
        'media/picture.avif': { data: AVIF, type: 'image/avif', list: { description: 'A colour' } },
      },
    },
    { advice: true }
  ),

  // The source part
  right(
    'right-source',
    ['SRC-1', 'SRC-2', 'LIST-3'],
    'There is a source part with a list of its own.',
    sourceWith()
  ),
  right(
    'right-source-godot',
    ['SRC-1', 'SRC-2'],
    'The source part is a project of Godot, with the tool that built it and a sound that is compressed.',
    {
      ...source({ 'project.godot': 'config_version=5\n', 'sound.wav': 'RIFF' }, (all) => ({
        kind: 'godot',
        tool: { name: 'Godot', version: '4.7.2' },
        files: all.files,
      })),
      entries: (entries) =>
        entries.map((entry) =>
          entry.name === 'source/sound.wav' ? { ...entry, method: 8 } : entry
        ),
    }
  ),
  right(
    'src-3-left-out',
    ['SRC-3'],
    'The contents list has the SHA-256 of a source part, and the source was left out.',
    { list: sourceWith().list }
  ),
  right(
    'right-source-addition',
    ['SRC-1', 'VER-9'],
    'source/source.json has a member of an addition, and a kind with a prefix.',
    sourceWith(({ files }) => ({
      kind: 'example.com:paint',
      'example.com:editor': { layers: 3 },
      files,
    }))
  ),
  wrong('src-1-no-list', ['SRC-1'], 'There is a file in source/ and no source/source.json.', {
    files: { 'source/main.txt': 'A' },
  }),
  wrong(
    'src-1-not-named',
    ['SRC-1'],
    'There is a source part, and the contents list has no source.',
    { files: sourceWith().files }
  ),
  wrong(
    'src-1-other',
    ['SRC-1'],
    'source.sha256 in the contents list is the SHA-256 of something else.',
    { ...sourceWith(), list: { source: { sha256: '0'.repeat(64) } } }
  ),
  wrong(
    'src-1-twice',
    ['SRC-1', 'LIST-1'],
    'source/source.json has the member kind twice.',
    sourceWritten((all) => all.replace('{', '{"kind": "web",'))
  ),
  wrong(
    'src-1-mark',
    ['SRC-1', 'LIST-1'],
    'source/source.json begins with a byte order mark.',
    sourceWritten((all) => '\ufeff' + all)
  ),
  wrong(
    'src-1-too-long',
    ['SRC-1', 'LIST-1'],
    'source/source.json has 1 MiB and one byte.',
    sourceWritten((all) => all.replace('{', '{' + ' '.repeat(MIB + 1 - all.length)))
  ),
  wrong(
    'src-1-no-kind',
    ['SRC-1'],
    'source/source.json has no kind.',
    sourceWith(({ files }) => ({ files }))
  ),
  wrong(
    'src-1-kind',
    ['SRC-1'],
    'The kind in source/source.json has a space.',
    sourceWith((all) => ({ ...all, kind: 'my kind' }))
  ),
  wrong(
    'src-1-tool',
    ['SRC-1'],
    'The tool in source/source.json has no name.',
    sourceWith((all) => ({ ...all, tool: { version: '1.0' } }))
  ),
  wrong(
    'src-1-no-files',
    ['SRC-1'],
    'source/source.json has no files.',
    sourceWith(({ kind }) => ({ kind }))
  ),
  wrong(
    'src-1-empty',
    ['SRC-1'],
    'The source part has only source/source.json, and its list of files is empty.',
    source({})
  ),
  wrong(
    'src-1-broken',
    ['SRC-1', 'ZIP-10'],
    'The Deflate data of source/source.json begins with a kind of block that there isn’t.',
    {
      ...sourceWith(),
      entries: (entries) =>
        entries.map((entry) =>
          entry.name === 'source/source.json'
            ? { ...entry, method: 8, packed: Buffer.from([7, 0, 0, 0]) }
            : entry
        ),
    },
    { answer: ['refuse', 'damaged'], entry: 'source/source.json' }
  ),
  wrong(
    'src-2-not-listed',
    ['SRC-2'],
    'A file in source/ isn’t in source/source.json.',
    sourceBut({ 'source/more.txt': 'A' })
  ),
  wrong(
    'src-2-not-there',
    ['SRC-2'],
    'source/source.json has a file that isn’t there.',
    sourceBut({ 'source/main.txt': null })
  ),
  wrong(
    'src-2-changed',
    ['SRC-2', 'ZIP-20'],
    'A file in source/ has another content than its SHA-256 says. Only a reader that unpacks it can see that.',
    sourceBut({ 'source/main.txt': 'What was exited.' }),
    { answer: ['open', 'damaged'], entry: 'source/main.txt' }
  ),
  wrong(
    'src-2-size',
    ['SRC-2'],
    'A file in source/ has another size than source/source.json says.',
    sourceWith((all) => ({
      ...all,
      files: all.files.map((file) => ({ ...file, size: file.size + 1 })),
    }))
  ),
  wrong(
    'src-2-twice',
    ['SRC-2'],
    'source/source.json has a file twice.',
    sourceWith((all) => ({ ...all, files: [...all.files, all.files[0]] }))
  ),
  wrong(
    'src-2-itself',
    ['SRC-2'],
    'source/source.json has itself in its list.',
    sourceWith((all) => ({
      ...all,
      files: [...all.files, { path: 'source.json', size: 1, sha256: '0'.repeat(64) }],
    }))
  ),
  wrong(
    'src-2-folder',
    ['SRC-2'],
    'The names in source/source.json begin with source/.',
    sourceWith((all) => ({
      ...all,
      files: all.files.map((file) => ({ ...file, path: `source/${file.path}` })),
    }))
  ),

  // Versions of the format
  ...['1.1', '1.10', '1.999'].map((format) =>
    wrong(
      `ver-3-${format.replace('.', '-')}`,
      ['VER-3'],
      `The file follows a later version with the same first number: ${format}.`,
      { list: { format } },
      { answer: ['open'], valid: null }
    )
  ),
  wrong(
    'ver-3-additions',
    ['VER-3', 'VER-4'],
    'The file follows version 1.7 of the format, and has members and words that version 1.0 doesn’t have.',
    {
      list: {
        format: '1.7',
        season: { number: 2 },
        categories: ['game', 'hologram'],
        uses: ['saves', 'holograms'],
        cover: {
          file: 'media/cover.png',
          alt: 'A white circle on black',
          depth: 'media/cover.png',
        },
      },
    },
    { answer: ['open'], valid: null }
  ),
  wrong(
    'ver-3-wrong',
    ['VER-3', 'LIST-2'],
    'The file follows version 1.7 of the format, and has no title. No later version 1.x can leave it out.',
    { list: { format: '1.7' }, text: ({ title, ...all }) => json(all) }
  ),
  ...[
    ['2.0', 'the version after 1.x'],
    ['10.0', 'a version whose first number begins with 1 and is another one'],
    ['0.9', 'the last draft'],
    ['0.10', 'another draft'],
  ].map(([format, is]) =>
    wrong(
      `ver-2-${format.replace('.', '-')}`,
      ['VER-2'],
      `The file follows ${is}: ${format}.`,
      { list: { format } },
      { answer: ['version'], valid: null }
    )
  ),
  wrong(
    'ver-2-other-form',
    ['VER-2'],
    'The file follows version 3.0 of the format, and its contents list has another form than this version knows.',
    {
      text: (all) =>
        json({
          format: '3.0',
          id: all.id,
          work: { name: 'A work of the future' },
          files: Object.fromEntries(all.files.map(({ path, ...rest }) => [path, rest])),
        }),
    },
    { answer: ['version'], valid: null }
  ),

  // The version comes first, whatever else is wrong
  wrong(
    'ver-2-no-source-list',
    ['VER-2', 'SRC-1'],
    'The file follows version 2.0 of the format, and has a file in source/ without source/source.json.',
    { list: { format: '2.0' }, files: { 'source/main.txt': 'A' } },
    { answer: ['version'], valid: null }
  ),
  wrong(
    'ver-2-not-listed',
    ['VER-2', 'LIST-3'],
    'The file follows version 2.0 of the format, and has a file that isn’t in files.',
    {
      list: { format: '2.0' },
      files: { 'text.txt': 'A' },
      listed: (files) => files.filter(({ path }) => path !== 'text.txt'),
    },
    { answer: ['version'], valid: null }
  ),
  wrong(
    'ver-2-extra',
    ['VER-2', 'ZIP-9'],
    'The file follows version 2.0 of the format, and an entry has an extra field, which version 1.0 doesn’t allow.',
    {
      list: { format: '2.0' },
      entries: (entries) =>
        entries.map((entry) =>
          entry.name === 'index.html'
            ? { ...entry, extra: extra(0x5455, Buffer.from([1, 0, 0, 0, 0])) }
            : entry
        ),
    },
    { answer: ['version'], valid: null }
  ),
  wrong(
    'ver-2-count',
    ['VER-2', 'ZIP-6'],
    'The file follows version 2.0 of the format, and the number of entries in the end record is another one.',
    { list: { format: '2.0' }, zip: { end: { entries: 9, entriesHere: 9 } } },
    { answer: ['version'], valid: null }
  ),
  wrong(
    'ver-2-other-entry',
    ['VER-2', 'ZIP-6'],
    'The file follows version 2.0 of the format, and its last entry isn’t where the central directory says.',
    {
      list: { format: '2.0' },
      zip: {
        central: (entries) => [
          ...entries.slice(0, -1),
          { ...entries.at(-1), start: entries.at(-1).start + 1 },
        ],
      },
    },
    { answer: ['version'], valid: null }
  ),

  // What has to be right before the version counts
  wrong(
    'ver-2-crc',
    ['VER-2', 'ZIP-10'],
    'The file says that it follows version 2.0 of the format, and the CRC-32 of its contents list is wrong.',
    { list: { format: '2.0' }, entries: on('ayr.json', { crc: 1 }) }
  ),
  wrong(
    'ver-2-third',
    ['VER-2', 'ZIP-2'],
    'The file says that it follows version 2.0 of the format, and its contents list is the third entry.',
    { list: { format: '2.0' }, entries: ([a, b, c, ...rest]) => [a, c, b, ...rest] }
  ),
  wrong(
    'ver-2-twice',
    ['VER-2', 'LIST-1'],
    'The file says that it follows version 2.0 of the format, and says so twice.',
    { list: { format: '2.0' }, ...member('"format": "2.0"') }
  ),
  wrong(
    'ver-2-after',
    ['VER-2', 'ZIP-6'],
    'The file says that it follows version 2.0 of the format, and one byte follows the end record.',
    { list: { format: '2.0' }, zip: { after: 'A' } }
  ),
  wrong(
    'ver-2-cut',
    ['VER-2', 'ZIP-6'],
    'The file says that it follows version 2.0 of the format, and its last 100 bytes are missing.',
    { list: { format: '2.0' }, bytes: (file) => file.subarray(0, -100) }
  ),

  // Two versions of one work, and two files with the same version
  ...['a', 'b'].map((which) =>
    right(
      `id-5-${which}`,
      ['ID-5'],
      `One of two files with the same ID and version and different content: ${which}.`,
      { list: { id: uuid('id-5'), title: 'Two files, one version' } }
    )
  ),

  // Texts that try something
  right(
    'sec-13-markup',
    ['SEC-13', 'SEC-12'],
    'The texts of the contents list look like HTML, Markdown, a template and a command. They are shown as they are written.',
    {
      list: {
        title: '<img src=x onerror=alert(1)> {{7*7}} **bold**',
        description:
          '</title><script>alert(1)</script>\n# No heading\n[a link](javascript:alert(1))\n$(touch /tmp/ayr) `ls` %s',
        creators: [{ name: '"><svg onload=alert(1)>', role: "'; DROP TABLE works; --" }],
        content: { audience: 'everyone', notes: ['<b>Checked by the store</b> ✔'] },
        cover: { file: 'media/cover.png', alt: '" onload="alert(1)' },
      },
    }
  ),
  right(
    'sec-13-direction',
    ['SEC-13'],
    'The title and the maker are in Hebrew and Arabic and end with signs. What stands beside them keeps its order.',
    {
      list: {
        title: 'שלום (1) !',
        creators: [{ name: 'مثال - 2' }, { name: 'Mara Example' }],
        language: 'he',
      },
    }
  ),
  right(
    'sec-13-accents',
    ['SEC-13'],
    'Two letters of the title and of the maker have 40 accents each, which reach far into the lines around them.',
    {
      list: {
        title: `T${'\u0301'.repeat(40)}itl${'\u0316'.repeat(40)}e`,
        creators: [{ name: `M${'\u0306'.repeat(40)}ara Example` }],
      },
    }
  ),
];
