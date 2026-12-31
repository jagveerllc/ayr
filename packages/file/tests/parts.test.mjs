// The parts that the test collection doesn't reach, and what has to agree with the specification.
import Ajv from 'ajv/dist/2020.js';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { build } from '../../../tests/make/work.mjs';
import { licenseProblem } from '../dist/license.js';
import { readJson } from '../dist/json.js';
import { sizeOf, typeOf } from '../dist/media.js';
import { Checker } from '../dist/schema.js';
import { secretsIn } from '../dist/secrets.js';
import * as words from '../dist/words.js';
import { FORMAT, LIMITS, check } from '../dist/index.js';

const text = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
const schema = JSON.parse(text('spec/ayr.schema.json'));

test('needs nothing that only Node or only a browser has', () => {
  const folder = new URL('../dist/', import.meta.url);
  for (const name of readdirSync(folder).filter((name) => name.endsWith('.js'))) {
    const code = readFileSync(new URL(name, folder), 'utf8');
    for (const [, from] of code.matchAll(/\bfrom '([^']+)'/g))
      assert.ok(from.startsWith('./') || from === 'fflate', `${name} takes ${from}`);
    assert.doesNotMatch(code, /\b(process|Buffer|document|window)\.|\beval\(|new Function/, name);
  }
});

test('has the version, the limits and the words of the specification', () => {
  assert.equal(FORMAT, schema.properties.format.const);
  assert.deepEqual(LIMITS, limits());
  const [contents, playing, messages] = ['contents', 'playing', 'messages'].map((name) =>
    text(`spec/${name}.md`)
  );
  const inTicks = (all) => [...all.matchAll(/`([^`]+)`/g)].map(([, word]) => word);
  const row = (page, name) =>
    inTicks(page.split('\n').find((line) => line.startsWith(`| \`${name}\` |`)));
  const firsts = (page, title) =>
    page
      .split(new RegExp(`^#+ ${title}$`, 'm'))[1]
      .split(/^#/m)[0]
      .split('\n')
      .flatMap((line) => /^\| (`[^|]+) \|/.exec(line)?.[1] ?? [])
      .flatMap(inTicks);
  assert.deepEqual([...new Set(row(contents, 'action').slice(1))], words.ACTIONS);
  assert.deepEqual(row(contents, 'categories').slice(1), words.CATEGORIES);
  assert.deepEqual(row(contents, 'display').slice(6, 10), words.INPUTS);
  assert.deepEqual(firsts(playing, 'Features').sort(), words.FEATURES.toSorted());
  assert.deepEqual(firsts(messages, 'Services').sort(), words.SERVICES.toSorted());
});

/** The limits as the test collection has them, which are compared with the text of the specification there. */
function limits() {
  const { file, entries, entry, unpacked } = JSON.parse(text('tests/limits.json'));
  return { file, entries, entry, unpacked };
}

/** Changes one place in a value in one of many ways, always the same ones for the same number. */
function spoil(value, seed) {
  const random = (most) => (seed = (seed * 48271) % 0x7fffffff) % most;
  const copy = structuredClone(value);
  const places = [];
  const walk = (inside) => {
    for (const key of Object.keys(inside)) {
      places.push([inside, key]);
      if (inside[key] && typeof inside[key] === 'object') walk(inside[key]);
    }
  };
  walk(copy);
  const [inside, key] = places[random(places.length)];
  const old = inside[key];
  const ways = [
    () => (Array.isArray(inside) ? inside.splice(key, 1) : delete inside[key]),
    () => (inside[key] = [null, 1.5, -1, '', ' ', 'x', true, {}, [], 1e21][random(10)]),
    () => (inside[key] = [old]),
    () => (inside[key] = `${old} `),
    () => (inside[key] = `${old}\n`),
    () => (inside[key] = 'é'.repeat([64, 65, 200, 201, 5000][random(5)])),
    () => (inside['somethingNew'] = old),
    () => Array.isArray(old) && old.push(structuredClone(old[0] ?? 1)),
  ];
  ways[random(ways.length)]();
  return copy;
}

test('finds the same lists right as another program for schemas', () => {
  const other = new Ajv({ strict: false }).compile(schema);
  const { base, tests } = JSON.parse(text('tests/lists.json'));
  const lists = tests.map(({ with: more, without = [] }) => {
    const list = { ...base, ...more };
    for (const name of without) delete list[name];
    return list;
  });
  const counts = { right: 0, wrong: 0 };
  const compare = (list) => {
    const checker = new Checker(schema);
    checker.check(schema, list);
    const right = other(list);
    counts[right ? 'right' : 'wrong']++;
    const said = JSON.stringify([checker.wrong, other.errors, list]);
    assert.equal(checker.wrong.length === 0, right, said);
  };
  lists.forEach(compare);
  for (let i = 1; i <= 5000; i++) compare(spoil(lists[i % lists.length], i));
  assert.ok(counts.right > 500 && counts.wrong > 500, JSON.stringify(counts));
});

test('reads JSON in one way', () => {
  const wrong = (json) => readJson(Buffer.from(json)).wrong;
  assert.equal(wrong('{"a": {"b": 1}, "c": [{"b": 1}, {"b": "a\\"b"}]}'), undefined);
  assert.match(wrong('{"a": 1, "\\u0061": 2}'), /"a"/);
  assert.match(wrong('{"a": "\\ud800"}'), /half/i);
  assert.equal(wrong('{"a": "\\ud83c\\udf19"}'), undefined);
  assert.match(wrong('[1]'), /one object/);
  assert.match(wrong('\ufeff{}'), /byte order mark/);
  assert.match(wrong('{"a": 1,}'), /isn't JSON/);
});

test('knows expressions for licenses', () => {
  for (const right of [
    'MIT',
    'mit',
    'Apache-2.0 OR MIT',
    '(MIT AND CC-BY-4.0) OR GPL-2.0-only WITH Classpath-exception-2.0',
    'GPL-2.0+',
  ])
    assert.equal(licenseProblem(right), null, right);
  for (const wrong of ['', 'MIT OR', '(MIT', 'MIT)', 'MIT CC0-1.0', 'OR MIT', 'MIT WITH'])
    assert.ok(licenseProblem(wrong) && !licenseProblem(wrong).unknown, wrong);
  assert.equal(licenseProblem('MTI').unknown, true);
});

test('takes a word in a story for no secret', () => {
  const found = (code, name = 'a.js') => secretsIn(name, Buffer.from(code)).length > 0;
  for (const code of [
    'const password = "swordfish";',
    'password: "the old lighthouse",',
    'if (key === "ArrowUp") secret = "behind the door";',
    'const apiKey = "YOUR_API_KEY_GOES_HERE";',
    'say("My password is: open sesame 1234");',
  ])
    assert.equal(found(code), false, code);
  // In two parts, so that nobody who searches this repository for keys finds one.
  const secret = ['4f9a7c21d8', 'e34b0f9a6c'].join('');
  for (const code of ['password = "hunter2hunter2"', `"client_secret": "${secret}"`])
    assert.equal(found(code), true, code);
  assert.equal(found('', '.env.example'), false);
  // In the middle of a large file, across the border of two pieces.
  const key = `const apiKey = "${secret}";`;
  assert.equal(found(' '.repeat(2 ** 20 - 20) + key), true);
});

test('knows the types of files and the sizes of pictures', () => {
  assert.equal(typeOf('a/B.PNG'), 'image/png');
  assert.equal(typeOf('a.b/c'), 'application/octet-stream');
  const webm = (codecs) => Buffer.from(`\x1a\x45\xdf\xa3 ${codecs}`, 'latin1');
  assert.equal(typeOf('a.webm', webm('A_OPUS')), 'audio/webm');
  assert.equal(typeOf('a.webm', webm('V_VP9 A_OPUS')), 'video/webm');
  assert.equal(sizeOf(Buffer.from('nothing')), null);
});

test('says what a file is that is no .ayr file', async () => {
  for (const bytes of ['', 'x', 'x'.repeat(100)]) {
    const { ok, answer, problems, contents } = await check(Buffer.from(bytes));
    assert.deepEqual([ok, answer, contents], [false, 'refuse', null]);
    assert.equal(problems.length, 1);
  }
});

test('reads the media type and the version before everything else', async () => {
  const right = build({ id: 'right', about: 'x', change: {} });
  const change = (...changes) => {
    const bytes = Buffer.from(right);
    for (const [from, to] of changes) {
      let at = -1;
      while ((at = bytes.indexOf(from, at + 1)) >= 0) bytes.write(to, at, 'latin1');
    }
    return bytes;
  };
  const crc = (at) => right.subarray(at, at + 4);
  assert.equal((await check(right)).answer, 'open');
  const other = await check(change(['ayrport.ayr+zip', '\xef\xbb\xbf ayr+zip   ']));
  assert.deepEqual([other.answer, other.problems[0].rule], ['refuse', 'ZIP-1']);
  // The first entry has a CRC-32 that is wrong in both of its headers.
  const damaged = await check(change([crc(14), 'abcd']));
  assert.deepEqual([damaged.answer, damaged.problems[0].rule], ['refuse', 'ZIP-10']);
});
