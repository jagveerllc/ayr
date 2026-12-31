// The parts of the page that need no browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const { outputFiles } = await build({
  stdin: {
    contents: ['progress', 'words', 'save-page']
      .map((name) => `export * from './src/site/${name}.ts';`)
      .join('\n'),
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true,
  write: false,
  format: 'esm',
  define: { PAGE_LOADER: '""' },
});
const { dayOf, fromFile, lengthOf, looksLikeProgress, moved, scoreOf, sizeOf, titleIn, toFile } =
  await import(
    `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`
  );

const work = {
  id: '7f1d3c52-0a4e-4b6f-9d21-5c8e3a7b9f10',
  version: '1.0.0',
  title: 'Moon',
  language: 'en',
  creators: ['Mara Example'],
};
const at = '2026-12-31T08:00:00.000Z';
const values = new Map([
  ['revision', 7],
  ['save/main', { revision: 7, savedAt: at, savedBy: '1.0.0', sent: 'text' }],
  ['data/main', { level: 3 }],
  ['settings', { volume: 0.5 }],
  ['score/best', -12],
  ['achievement/first', at],
]);

test('takes progress out as a file and in again', () => {
  const text = toFile('a'.repeat(64), work, values);
  assert.ok(looksLikeProgress(text));
  const found = fromFile(text);
  assert.deepEqual(found.work, work);
  assert.equal(found.fingerprint, 'a'.repeat(64));
  assert.deepEqual(found.values.get('data/main'), { level: 3 });
  assert.deepEqual(found.values.get('save/main'), {
    revision: 1,
    savedAt: at,
    savedBy: '1.0.0',
    sent: null,
  });
  for (const name of ['settings', 'score/best', 'achievement/first'])
    assert.deepEqual(found.values.get(name), values.get(name));
});

test('knows how old the progress in a file is', () => {
  const age = (more, shelf = values) =>
    fromFile(toFile('a'.repeat(64), { ...work, ...more }, shelf)).savedAt;
  assert.equal(age({ savedAt: '2026-12-30T08:00:00.000Z' }), '2026-12-30T08:00:00.000Z');
  assert.equal(age({}), at);
  assert.equal(age({}, new Map([['score/best', 1]])), null);
  // One in the future would be the newest for good.
  assert.ok(age({ savedAt: '2999-01-01T00:00:00.000Z' }) <= new Date().toISOString());
});

test('says the day of a work as it is in the file, wherever the person is', () => {
  const { TZ } = process.env;
  for (const zone of ['America/New_York', 'Pacific/Auckland']) {
    process.env.TZ = zone;
    assert.equal(dayOf('2026-12-31'), 'December 31, 2026', zone);
  }
  assert.equal(dayOf('2026-12-31T12:30:00Z'), 'January 1, 2027');
  if (TZ === undefined) delete process.env.TZ;
  else process.env.TZ = TZ;
});

test('takes nothing in that a work couldn’t have stored', () => {
  const right = JSON.parse(toFile('a'.repeat(64), work, values));
  const save = right.saves.main;
  const wrong = {
    'not a file of this kind': { ayrProgress: 2 },
    'a fingerprint that is none': { fingerprint: 'A'.repeat(64) },
    'no title': { work: { ...work, title: '' } },
    'makers that are none': { work: { ...work, creators: [7] } },
    'a slot with a wrong name': { saves: { 'a/b': save } },
    'a slot named like a part of a program': {
      saves: JSON.parse(`{"__proto__": ${JSON.stringify(save)}}`),
    },
    'more than 50 slots': {
      saves: Object.fromEntries(Array.from({ length: 51 }, (_, n) => [`s${n}`, save])),
    },
    'a save that is too large': { saves: { main: { ...save, data: 'x'.repeat(2 ** 20) } } },
    'a day that is none': { saves: { main: { ...save, savedAt: 'yesterday' } } },
    'a setting that is a list': { settings: { a: [] } },
    'a score that is no whole number': { scores: { best: 1.5 } },
    'an achievement without a time': { achievements: { first: true } },
  };
  assert.ok(fromFile(JSON.stringify(right)));
  for (const [what, change] of Object.entries(wrong))
    assert.equal(fromFile(JSON.stringify({ ...right, ...change })), null, what);
  assert.equal(fromFile('{"ayrProgress": 1'), null);
});

test('writes sizes, times and scores for people', () => {
  assert.equal(sizeOf(900), '1 KB');
  assert.match(sizeOf(13_395), /^13 KB$/);
  assert.match(sizeOf(28_854_754), /^2[78](\.\d)? MB$/);
  assert.equal(typeof lengthOf({ seconds: 90 }), 'string');
  assert.equal(scoreOf({ id: 'a', title: 'A', order: 'highest' }, 1200), '1,200');
});

test('has the title in a language that the person reads', () => {
  const contents = {
    ...work,
    title: 'Größe',
    description: 'Ein Werk',
    language: 'de',
    translations: { en: { title: 'Size', description: 'A work' } },
  };
  assert.equal(titleIn(contents, ['en-GB']).title, 'Size');
  assert.equal(titleIn(contents, ['de-CH', 'en']).title, 'Größe');
  assert.equal(titleIn(contents, ['fr', 'en']).language, 'en');
  assert.equal(titleIn(contents, ['fr']).title, 'Größe');
});

test('gives every import of a saved page an address that the page knows', () => {
  const base = 'https://work.invalid/0123/';
  const script = (text) => moved(text, 'js/main.js', base);
  assert.equal(
    script(`import { a } from './b.js';`),
    `import { a } from '${base}js/b.js';`.replace(/'/g, "'")
  );
  assert.equal(script(`export * from "../c.js"`), `export * from "${base}c.js"`);
  assert.equal(script(`import '/d.js'`), `import '${base}d.js'`);
  assert.equal(script(`import x from 'three'`), `import x from 'three'`);
  assert.match(
    script(`await import(name)`),
    /ayrModule\?\.\(name, "https:\/\/work\.invalid\/0123\/js\/main\.js"\)/
  );
  assert.match(
    script(`new URL('a.png', import.meta.url)`),
    /url: "https:\/\/work\.invalid\/0123\/js\/main\.js"/
  );
  assert.equal(
    script(`const a = "import './b.js'"; // import './b.js'`),
    `const a = "import './b.js'"; // import './b.js'`
  );
  assert.equal(script('this is no script ('), 'this is no script (');
});
