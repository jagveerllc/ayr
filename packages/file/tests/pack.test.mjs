// What a tool that packs files has to do. The names in brackets are those of tests/steps.json, which are done here by a program.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { build } from '../../../tests/make/work.mjs';
import { COVER } from '../../../tests/make/picture.mjs';
import { check, checkDraft, isLeftOver, open, pack } from '../dist/index.js';
import { small } from './cases.mjs';

const collection = new URL('../../../tests/', import.meta.url);
const LIST = {
  id: '3b1f8a52-7c4e-4d0a-9f26-5e8c1a7d4b90',
  version: '1.0.0',
  title: 'A work',
  description: 'What it is.',
  language: 'en',
  creators: [{ name: 'Mara Example' }],
  cover: { file: 'media/cover.png', alt: 'A white circle on black' },
  entry: 'index.html',
};
/** Looks like a key, and is in two parts here so that nobody who searches this repository for keys finds one. */
const KEY = ['4f9a7c21d8', 'e34b0f9a6c'].join('');
const work = (list = {}, files = {}) =>
  Object.entries({
    'ayr.json': JSON.stringify({ ...LIST, ...list }),
    'index.html': '<!doctype html><title>A work</title><p>What it is.',
    'media/cover.png': COVER,
    ...files,
  })
    .filter(([, content]) => content !== null)
    .map(([name, content]) => ({ name, read: () => Buffer.from(content) }));
const bytesOf = ({ parts }) => Buffer.concat(parts);
const filesOf = (file) =>
  [...file.entries.keys()].map((name) => ({ name, read: () => file.read(name) }));
const textOf = async (file, name) => new TextDecoder().decode(await file.read(name));
const errors = ({ problems }) =>
  problems
    .filter(({ level }) => level === 'error')
    .map(({ rule, entry }) => (entry ? `${rule} ${entry}` : rule));
/** What lets in everything in these files that looks like a password or a key. */
const allowed = async (files) => ({
  allow: (await checkDraft(files)).problems.flatMap(({ allow }) => allow ?? []),
});
const right = async (list, files, options) => {
  const packed = await pack(work(list, files), options);
  assert.deepEqual(errors(packed), []);
  const checked = await check(bytesOf(packed));
  assert.deepEqual(errors(checked), []);
  assert.equal(checked.fingerprint, packed.fingerprint);
  return { packed, file: await open(bytesOf(packed)) };
};

test('fills in what a program knows, and leaves the rest as it was written', async () => {
  const files = [{ path: 'media/cover.png', description: 'A circle', 'example.com:by': 'hand' }];
  const { file } = await right({ files, 'example.com:mine': [1] }, { 'a.js': 'let a;' });
  const { contents } = file;
  assert.equal(contents.format, '1.0');
  assert.deepEqual(contents.content, { audience: 'unknown', notes: [] });
  assert.deepEqual(contents['example.com:mine'], [1]);
  assert.deepEqual(
    contents.files.map(({ path, type, size }) => [path, type, size]),
    [
      ['media/cover.png', 'image/png', COVER.length],
      ['a.js', 'text/javascript', 6],
      ['index.html', 'text/html', 50],
    ]
  );
  assert.equal(contents.files[0].description, 'A circle');
  assert.equal(contents.files[0]['example.com:by'], 'hand');
});

test('never says something about access that the maker did not (unknown-access)', async () => {
  const unknown = ['unknown'];
  const nothing = await right();
  const all = { features: unknown, hazards: unknown, controls: unknown };
  assert.deepEqual(nothing.file.contents.accessibility, all);
  assert.ok(nothing.packed.problems.some(({ rule }) => rule === 'ACC-3'));
  const some = await right({ accessibility: { features: ['captions'] } });
  assert.deepEqual(some.file.contents.accessibility, { ...all, features: ['captions'] });
});

test('gives a new work an ID that is random (new-id)', async () => {
  const ids = [];
  for (const time of [1, 2]) {
    const { problems } = await checkDraft(work({ id: undefined }));
    const [{ message }] = problems.filter(({ rule }) => rule === 'ID-1');
    ids.push(
      /"id": "([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})"/.exec(
        message
      )[1]
    );
  }
  assert.notEqual(ids[0], ids[1]);
});

test('says that a picture was made by a model when the picture does (made-by-a-model)', async () => {
  const says = (word) =>
    Buffer.concat([COVER, Buffer.from(`http://cv.iptc.org/newscodes/digitalsourcetype/${word}"`)]);
  const { file } = await right({}, { 'media/moon.png': says('trainedAlgorithmicMedia') });
  const typeOf = ({ contents }, name) =>
    contents.files.find(({ path }) => path === name).digitalSourceType;
  assert.equal(typeOf(file, 'media/moon.png'), 'trainedAlgorithmicMedia');
  assert.equal(typeOf(file, 'media/cover.png'), undefined);
  const other = await right({}, { 'media/moon.png': says('madeUpByNobody') });
  assert.equal(typeOf(other.file, 'media/moon.png'), undefined);
  // Another picture under the same name says for itself what it is. What the maker wrote about a picture stays.
  const list = { files: file.contents.files };
  const next = await right(list, { 'media/moon.png': says('digitalCapture') });
  assert.equal(typeOf(next.file, 'media/moon.png'), 'digitalCapture');
  const mine = { files: [{ path: 'media/moon.png', digitalSourceType: 'digitalArt' }] };
  const said = await right(mine, { 'media/moon.png': says('digitalCapture') });
  assert.equal(typeOf(said.file, 'media/moon.png'), 'digitalArt');
});

test('makes the same bytes from the same files, in whatever order they come', async () => {
  const files = { 'é.txt': 'é', 'a.txt': 'a'.repeat(5000), 'Z.txt': 'Z', 'META-INF/x': 'x' };
  const source = { 'source/source.json': '{"kind":"web"}', 'source/a.txt': 'a' };
  const all = work({}, { ...files, ...source });
  const first = bytesOf(await pack(all));
  assert.deepEqual(bytesOf(await pack(all.toReversed())), first);
  const { entries } = await open(first);
  assert.deepEqual(
    [...entries.keys()],
    [
      'mimetype',
      'ayr.json',
      'Z.txt',
      'a.txt',
      'index.html',
      'media/cover.png',
      'é.txt',
      'META-INF/x',
      'source/a.txt',
      'source/source.json',
    ]
  );
  assert.equal(entries.get('a.txt').stored, false);
  assert.equal(entries.get('media/cover.png').stored, true);
  // 1980-01-01 00:00:00 in the first entry.
  assert.deepEqual([...first.subarray(10, 14)], [0, 0, 0x21, 0]);
});

test('packs every right case of the collection again without changing what it says', async () => {
  for (const one of small.filter(({ valid }) => valid)) {
    const file = await open(build(one));
    const options = await allowed(filesOf(file));
    const packed = await pack(filesOf(file), options);
    assert.deepEqual(errors(packed), [], one.id);
    assert.equal(packed.fingerprint, file.fingerprint, one.id);
    const checked = await check(bytesOf(packed));
    assert.ok(checked.ok, `${one.id}: ${errors(checked)}`);
    const again = await pack(filesOf(await open(bytesOf(packed))), options);
    assert.deepEqual(bytesOf(again), bytesOf(packed), one.id);
  }
});

/** tools.json: what is true of a file after a tool had it. */
const { tests: tools } = JSON.parse(await readFile(new URL('tools.json', collection), 'utf8'));
for (const { id, open: from, do: what, change, kept = [], keptInSource = [], ...then } of tools)
  test(`tools.json: ${id}`, async () => {
    const file = await open(await readFile(new URL(from, collection)));
    const files = filesOf(file);
    const { allow } = await allowed(files);
    if (what === 'pack twice') {
      const packed = await pack(files, { allow });
      assert.deepEqual([...(await open(bytesOf(packed))).entries.keys()], then.entries);
      assert.deepEqual(bytesOf(await pack(files, { allow })), bytesOf(packed));
    } else if (what === 'leave out the source') {
      const lean = await open(bytesOf(await pack(files, { allow, withoutSource: true })));
      assert.deepEqual([...lean.entries.keys()], then.entries);
      for (const name of then.same)
        assert.deepEqual(await lean.read(name), await file.read(name), name);
    } else {
      assert.equal(what, 'change');
      const list = Buffer.from(JSON.stringify({ ...file.contents, ...change, version: '99.0.0' }));
      const others = files.filter(({ name }) => name !== 'ayr.json');
      const packed = await pack([{ name: 'ayr.json', read: () => list }, ...others], { allow });
      const same = (before, after, names) => {
        for (const name of names) {
          assert.ok(Object.hasOwn(after, name), name);
          assert.deepEqual(after[name], before[name], name);
        }
      };
      same(file.contents, packed.contents, ['id', ...kept]);
      const after = await open(bytesOf(packed));
      same(file.contents, after.contents, ['id', ...kept]);
      same(file.source ?? {}, after.source ?? {}, keptInSource);
      const added = Object.keys(after.contents).filter((name) => !(name in file.contents));
      assert.deepEqual(added, []);
    }
  });

test('lists the source part, and leaves all of it out when asked to', async () => {
  const files = {
    'source/source.json': '{"kind":"web","files":[{"path":"b.txt","example.com:x":1}]}',
    'source/a.txt': 'a',
    'source/b.txt': 'b',
  };
  const { packed, file } = await right({}, files);
  assert.equal(packed.sourceFiles, 2);
  assert.deepEqual(
    file.source.files.map(({ path, size }) => [path, size]),
    [
      ['b.txt', 1],
      ['a.txt', 1],
    ]
  );
  assert.equal(file.source.files[0]['example.com:x'], 1);
  const without = await pack(filesOf(file), { withoutSource: true });
  assert.equal(without.sourceFiles, 0);
  const lean = await open(bytesOf(without));
  assert.deepEqual(
    [...lean.entries.keys()].filter((name) => name.startsWith('source/')),
    []
  );
  assert.equal(await textOf(lean, 'ayr.json'), await textOf(file, 'ayr.json'));
  assert.deepEqual(errors(await checkDraft(work({}, { 'source/a.txt': 'a' }))), ['SRC-1']);
});

test('stops at what nobody wants to give away, in the work and in its source (left-inside)', async () => {
  const lines = (kind) => `-----BEGIN ${kind}-----\n${'A'.repeat(64)}\n-----END ${kind}-----`;
  const given = {
    '.env': 'A=1',
    'key.pem': lines('PRIVATE KEY'),
    'service.js': `const apiKey = "${KEY}";`,
    'index.js.map': '{"version":3}',
  };
  for (const inside of ['', 'source/']) {
    const files = Object.fromEntries(
      Object.entries(given).map(([name, text]) => [`${inside}${name}`, text])
    );
    if (inside) files['source/source.json'] = '{"kind":"web"}';
    const packed = await pack(work({}, files));
    assert.equal(packed.parts, null);
    assert.deepEqual(packed.leftOut, [`${inside}.env`]);
    const found = ['index.js.map', 'key.pem', 'service.js'].map(
      (name) => `SEC-23 ${inside}${name}`
    );
    assert.deepEqual(errors(packed).sort(), found);
    const options = await allowed(work({}, files));
    assert.equal(options.allow.length, 3);
    assert.deepEqual(errors(await pack(work({}, files), options)), []);
    // It is for these three, and not for what is added to the same file later.
    const added = `${given['service.js']}\n${given['key.pem'].replaceAll('AAAA', 'BBBB')}`;
    const more = await pack(work({}, { ...files, [`${inside}service.js`]: added }), options);
    assert.deepEqual(errors(more), [`SEC-23 ${inside}service.js`]);
    assert.deepEqual(
      errors(await pack(work({}, files), { allow: Object.keys(files) })).sort(),
      found
    );
    if (inside) assert.deepEqual(errors(await pack(work({}, files), { withoutSource: true })), []);
  }
  // Named in the list, it is meant to be there, and is looked at like the others.
  const named = await pack(work({ files: [{ path: '.env' }] }, { '.env': 'A=1' }));
  assert.deepEqual([named.leftOut, errors(named)], [[], ['SEC-23 .env']]);
});

test('takes out what a picture says without showing it only when asked (hidden-details)', async () => {
  const details = new URL('make/details/', collection);
  const [photo, voice] = await Promise.all(
    ['exif.jpg', 'tags.mp3'].map((name) => readFile(new URL(name, details)))
  );
  const media = { 'photo.jpg': photo, 'source/voice.mp3': voice };
  const files = { ...media, 'source/source.json': '{"kind":"other"}' };
  const { packed, file } = await right({}, files);
  assert.deepEqual(packed.cleaned, []);
  for (const [name, content] of Object.entries(media)) {
    assert.deepEqual(Buffer.from(await file.read(name)), content);
    const problem = packed.problems.find(({ entry, hidden }) => hidden && entry === name);
    assert.deepEqual([problem.level, problem.removable], ['warning', true]);
  }
  const other = await right({}, files, { withoutDetails: true });
  assert.deepEqual(other.packed.cleaned.sort(), Object.keys(media));
  assert.ok(!other.packed.problems.some(({ hidden }) => hidden));
  assert.doesNotMatch(bytesOf(other.packed).toString('latin1'), /Jane/);
  assert.match(photo.toString('latin1'), /Jane/);
});

test('looks for secrets in the two lists as well', async () => {
  const homepage = `https://ada:${KEY}@example.com/`;
  const files = {
    'source/source.json': JSON.stringify({ kind: 'web', 'example.com:x': homepage }),
  };
  files['source/a.txt'] = 'a';
  const packed = await pack(work({ homepage }, files));
  assert.deepEqual(errors(packed), ['SEC-23 ayr.json', 'SEC-23 source/source.json']);
  const { parts, problems } = await pack(
    work({ homepage }, files),
    await allowed(work({ homepage }, files))
  );
  const said = (all) => all.filter(({ rule }) => rule === 'SEC-23').map(({ entry }) => entry);
  assert.deepEqual(said(problems), ['ayr.json', 'source/source.json']);
  assert.deepEqual(said((await check(bytesOf({ parts }))).problems), said(problems));
});

test('warns of what a page loads and can not have, for a draft and for a file', async () => {
  const files = {
    'index.html': `<!doctype html><title>A work</title><script src="https://cdn.example.com/a.js"></script>
      <img alt="" src="Media/Cover.png"><script src="wait.js"></script><link rel="stylesheet" href="style/a.css">`,
    'style/a.css': '@font-face { src: url(a.woff2) } p { background: url(../media/cover.png) }',
    'wait.js': 'const r = new XMLHttpRequest(); r.open("GET", "a.txt", false);',
    'worker.js': 'const r = new XMLHttpRequest(); r.open("GET", "a.txt", false);',
    'main.js': 'import * as THREE from "https://cdn.example.com/three.js";',
  };
  const packed = await pack(work({}, files));
  assert.ok(packed.ok, errors(packed));
  const { problems } = await check(bytesOf(packed));
  for (const all of [packed.problems, problems]) {
    const said = all.filter(({ rule }) => ['SEC-5', 'RUN-6', 'RUN-24'].includes(rule));
    assert.deepEqual(
      said.map(({ rule, entry }) => `${rule} ${entry}`),
      [
        'SEC-5 index.html',
        'RUN-6 index.html',
        'SEC-5 main.js',
        'RUN-6 style/a.css',
        'RUN-24 wait.js',
      ]
    );
    assert.match(said[0].message, /"https:\/\/cdn\.example\.com\/a\.js"/);
    assert.match(said[1].message, /"Media\/Cover\.png".* There is "media\/cover\.png"\./);
    assert.match(said[3].message, /"style\/a\.woff2"/);
  }
});

test('leaves out what systems and tools put into a folder', () => {
  const all = [
    '.DS_Store',
    'a/.git/config',
    'node_modules/a.js',
    'Thumbs.db',
    '__MACOSX/a.js',
    'a/desktop.ini',
    'old.ayr',
  ];
  for (const name of all) assert.ok(isLeftOver(name), name);
  for (const name of ['a.b', 'media/x.ayr', 'my_modules/a.js']) assert.ok(!isLeftOver(name), name);
});

test('says what is wrong with a draft, and writes nothing', async () => {
  const wrong = async (list, files, expected) => {
    const packed = await pack(work(list, files));
    assert.equal(packed.parts, null);
    assert.deepEqual(errors(packed), expected);
  };
  await wrong({}, { 'ayr.json': null }, ['ZIP-2']);
  await wrong({}, { 'ayr.json': '{' }, ['LIST-1 ayr.json']);
  await wrong({ format: '0.9' }, {}, ['VER-1 ayr.json']);
  await wrong({ format: '1.7' }, {}, ['VER-1 ayr.json']);
  await wrong({ entry: undefined }, {}, ['LIST-2 ayr.json']);
  await wrong({ files: [{ path: 'gone.txt' }] }, {}, ['LIST-3 gone.txt']);
  await wrong({ titel: 'x' }, {}, ['VER-7 ayr.json']);
  await wrong({}, { 'a\\b.txt': 'x' }, ['ZIP-12 a\\b.txt']);
  await wrong({}, { 'Index.html': 'x' }, ['ZIP-14 index.html']);
  const twice = work({}, { 'a.txt': 'a' });
  assert.deepEqual(errors(await pack([...twice, twice.at(-1)])), ['ZIP-14 a.txt']);
  await wrong({}, { 'a.png': 'GIF89a' }, ['LIST-12 a.png']);
  await wrong({}, { 'source/source.json': '{' }, ['SRC-1 source/source.json']);
  await wrong(
    {},
    { 'source/source.json': '{"kind":"web","files":[{"path":"a"}]}', 'source/b': 'b' },
    ['LIST-3 source/a']
  );
});
