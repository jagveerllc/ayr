// The collection itself: every rule has a test, every test names rules that there are, and nothing in it contradicts itself.
import Ajv from 'ajv/dist/2020.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { frontMatter, rules } from '../tools/spec.mjs';
import { BASE } from './make.mjs';
import { sha256 } from './make/work.mjs';

const at = (path) => new URL(path, import.meta.url);
const text = (path) => readFileSync(at(path), 'utf8');
const LISTS = ['files', 'names', 'lists', 'messages', 'players', 'works', 'steps'];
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
  for (const name of ['players', 'works', 'steps'])
    for (const { id, rules: named, advice = false } of all[name].tests)
      if (named.length && !named.some((rule) => must.has(rule)))
        assert.ok(advice, `${id} in ${name}.json asks for what is only advice`);
});

test('every test has a name of its own', () => {
  for (const name of LISTS) {
    const ids = all[name].tests.map(({ id }) => id);
    assert.deepEqual(
      ids.filter((id, index) => ids.indexOf(id) !== index),
      [],
      `${name}.json`
    );
  }
});

test('the files are those that the cases make', () => {
  execFileSync(process.execPath, [new URL('make.mjs', import.meta.url).pathname, '--check']);
});

test('the lists agree with the schema', () => {
  const schema = JSON.parse(text('../spec/ayr.schema.json'));
  const fits = new Ajv({ strictTypes: false }).compile(schema);
  const { base, tests } = all.lists;
  for (const { id, with: other, without = [], valid, rules: named } of tests) {
    const list = Object.fromEntries(
      Object.entries({ ...base, ...other }).filter(([name]) => !without.includes(name))
    );
    // LIST-2 is the rule that a list fits the schema. What breaks another one looks right to it.
    const breaks = !valid && named.includes('LIST-2');
    assert.equal(fits(list), !breaks, `${id}: ${JSON.stringify(fits.errors)}`);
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
