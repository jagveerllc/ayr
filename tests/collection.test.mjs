// The collection itself: every rule has a test, every test names rules that there are, and nothing in it contradicts itself.
import Ajv from 'ajv/dist/2020.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { frontMatter, rules } from '../tools/spec.mjs';
import { BASE } from './make.mjs';
import { edges } from './make/edges.mjs';
import { sha256 } from './make/work.mjs';

const at = (path) => new URL(path, import.meta.url);
const text = (path) => readFileSync(at(path), 'utf8');
const LISTS = ['files', 'names', 'lists', 'messages', 'players', 'works', 'tools', 'steps'];
const all = Object.fromEntries(LISTS.map((name) => [name, JSON.parse(text(`${name}.json`))]));
const pages = readdirSync(at('../spec/')).filter((name) => name.endsWith('.md'));
const spec = pages.flatMap((page) => rules(page, frontMatter(text(`../spec/${page}`)).body));

test('every rule has a test, and every test names rules', () => {
  const known = new Set(spec.map(({ id }) => id));
  const tested = new Set(['right']);
  for (const name of LISTS)
    for (const { id, rules: named } of all[name].tests) {
      if (id !== 'right') assert.ok(named.length, `${id} in ${name}.json names no rule`);
      for (const rule of named) {
        assert.ok(known.has(rule), `${id} in ${name}.json names ${rule}, which isn't a rule`);
        tested.add(rule);
      }
    }
  assert.deepEqual(
    [...known].filter((rule) => !tested.has(rule)),
    []
  );
});

test('what is only advice says so', () => {
  const must = new Set(spec.filter(({ text: rule }) => /\bMUST\b/.test(rule)).map(({ id }) => id));
  for (const name of ['players', 'works', 'tools', 'steps'])
    for (const { id, rules: named, advice = false } of all[name].tests)
      if (named.length && !named.some((rule) => must.has(rule)))
        assert.ok(advice, `${id} in ${name}.json asks for what is only advice`);
});

test('every test has a name of its own', () => {
  for (const [name, tests] of [...LISTS.map((name) => [name, all[name].tests]), ['edges', edges]]) {
    const ids = tests.map(({ id }) => id);
    assert.deepEqual(
      ids.filter((id, index) => ids.indexOf(id) !== index),
      [],
      name
    );
  }
});

test('the files are those that the cases make', () => {
  execFileSync(process.execPath, [new URL('make.mjs', import.meta.url).pathname, '--check']);
});

test('the lists agree with the schema', () => {
  const schema = JSON.parse(text('../spec/ayr.schema.json'));
  const ajv = new Ajv({ strictTypes: false });
  const fits = ajv.compile(schema);
  const { base, tests } = all.lists;
  for (const { id, with: other, without = [], valid, rules: named } of tests) {
    const list = Object.fromEntries(
      Object.entries({ ...base, ...other }).filter(([name]) => !without.includes(name))
    );
    // LIST-2 is the rule that a list fits the schema. What breaks another one looks right to it.
    const breaks = !valid && named.includes('LIST-2');
    assert.equal(fits(list), !breaks, `${id}: ${JSON.stringify(fits.errors)}`);
  }
  const fitsSource = ajv.compile({ $ref: `${schema.$id}#/$defs/sourceList` });
  for (const { id, valid, rules: named, change } of edges) {
    const right = named.includes('SRC-1')
      ? fitsSource(JSON.parse(change.files['source/source.json']))
      : fits(JSON.parse(change.text()));
    assert.equal(right, valid, id);
  }
  assert.deepEqual(
    base.files.map(({ path, size, sha256: hash }) => [path, size, hash]),
    Object.entries(BASE).map(([path, data]) => [path, Buffer.byteLength(data), sha256(data)])
  );
});

test('the sizes are those of ZIP-16', () => {
  const { text: rule } = spec.find(({ id }) => id === 'ZIP-16');
  const [file, entries, entry, unpacked] = rule
    .match(/[\d,]+(?= (?:MiB|entries))/g)
    .map((number) => Number(number.replace(',', '')));
  const MIB = 2 ** 20;
  assert.deepEqual(JSON.parse(text('limits.json')), {
    file: file * MIB,
    entries,
    entry: entry * MIB,
    unpacked: unpacked * MIB,
  });
});

test('the steps open files that are there', () => {
  const works = new Map(all.players.works.map((work) => [work.id, work]));
  for (const { id, steps } of all.players.tests)
    for (const { open } of steps) if (open) assert.ok(works.has(open), `${id} opens ${open}`);
  const there = [
    ...LISTS.map((name) => `${name}.json`),
    ...['files', 'players', 'works'].flatMap((folder) =>
      readdirSync(at(`${folder}/`)).map((name) => `${folder}/${name}`)
    ),
  ];
  for (const [, name] of text('steps.json').matchAll(/`((?:files|players|works)\/[^`]+)`/g))
    assert.ok(there.includes(name), `steps.json names ${name}`);
});

test('the tools get files that have what the answer names', () => {
  /** The names in the central directory of a ZIP file. */
  const names = (path) => {
    const zip = readFileSync(at(path));
    const found = [];
    for (let at = zip.indexOf('PK\x01\x02'); at >= 0; at = zip.indexOf('PK\x01\x02', at + 46))
      found.push(zip.toString('utf8', at + 46, at + 46 + zip.readUInt16LE(at + 28)));
    return found;
  };
  for (const { id, open, do: what, entries = [], same = [] } of all.tools.tests) {
    const there = names(open);
    if (what === 'pack twice') assert.deepEqual(entries, there, id);
    else if (what === 'leave out the source')
      assert.deepEqual(
        entries,
        there.filter((name) => !name.startsWith('source/')),
        id
      );
    assert.ok(
      same.every((name) => entries.includes(name)),
      id
    );
  }
});
