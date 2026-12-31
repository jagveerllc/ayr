// `part`, for films that are too large to be in memory as a whole (ZIP-20).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COVER } from '../../../tests/make/picture.mjs';
import { build } from '../../../tests/make/work.mjs';
import { Refused, open, pack } from '../dist/index.js';
import { small } from './cases.mjs';

const SIZE = 20 * 2 ** 20;
const FILM = Buffer.alloc(SIZE, 'the moon moves over the sea, ');
const LIST = {
  id: '3b1f8a52-7c4e-4d0a-9f26-5e8c1a7d4b90',
  version: '1.0.0',
  title: 'A film',
  description: 'What it is.',
  language: 'en',
  creators: [{ name: 'Mara Example' }],
  cover: { file: 'cover.png', alt: 'A white circle on black' },
  entry: 'index.html',
};
// The first bytes of a WebM, so that the type is right.
FILM.write('\x1a\x45\xdf\xa3', 0, 'latin1');

/** The work with the film, as something that says how much was read of it. */
async function film() {
  const files = {
    'ayr.json': JSON.stringify(LIST),
    'index.html': '<!doctype html><title>A film</title>',
    'cover.png': COVER,
    'film.webm': FILM,
  };
  const { parts, problems } = await pack(
    Object.entries(files).map(([name, content]) => ({ name, read: () => Buffer.from(content) }))
  );
  assert.ok(parts, JSON.stringify(problems));
  const bytes = Buffer.concat(parts);
  const reads = [];
  const source = {
    size: bytes.length,
    async read(from, to) {
      reads.push(to - from);
      return bytes.subarray(from, to);
    },
  };
  const work = await open(source);
  reads.length = 0;
  return { bytes, reads, source, work, at: work.entries.get('film.webm').at };
}
const isDamaged = (rule) => (error) =>
  error instanceof Refused && error.answer === 'damaged' && error.problems[0].rule === rule;

test('compares a large entry once and in pieces, and then reads only what is asked for', async () => {
  const { reads, work } = await film();
  const parts = [
    [0, 10],
    [SIZE - 5, SIZE],
    [SIZE, SIZE],
    [7_000_000, 9_000_001],
  ];
  const found = await Promise.all(parts.map(([from, to]) => work.part('film.webm', from, to)));
  found.forEach((part, i) => assert.ok(FILM.subarray(...parts[i]).equals(part), String(parts[i])));
  assert.equal(
    reads.reduce((all, size) => all + size),
    SIZE + 10 + 5 + 2_000_001
  );
  assert.equal(Math.max(...reads.slice(0, 20)), 2 ** 20);
  reads.length = 0;
  await work.part('film.webm', 5, 6);
  assert.deepEqual(reads, [1]);
  for (const [from, to] of [
    [-1, 5],
    [5, 4],
    [0, SIZE + 1],
    [NaN, 5],
  ])
    await assert.rejects(work.part('film.webm', from, to), RangeError);
  await assert.rejects(work.part('other.webm', 0, 1), /There is no "other\.webm"/);
});

test('gives nothing of an entry that has another byte somewhere else', async () => {
  const { bytes, at, work } = await film();
  bytes[at + SIZE - 1] ^= 1;
  await assert.rejects(work.part('film.webm', 0, 10), isDamaged('ZIP-10'));
  await assert.rejects(work.part('film.webm', 0, 10), isDamaged('ZIP-10'));
  bytes[at + SIZE - 1] ^= 1;
  // The CRC-32 can be made to fit again: with these four bytes behind it, a one more or less changes nothing.
  for (const [i, byte] of [0x01, 0x96, 0x30, 0x07, 0x77].entries()) bytes[at + 100 + i] ^= byte;
  await assert.rejects(work.part('film.webm', 0, 10), isDamaged('ZIP-20'));
});

test('tries again when the file could not be read', async () => {
  const { work, source } = await film();
  const { read } = source;
  source.read = async () => {
    throw new Error('The disk is asleep.');
  };
  await assert.rejects(work.part('film.webm', 0, 1), /asleep/);
  source.read = read;
  assert.equal((await work.part('film.webm', 0, 1))[0], 0x1a);
});

test('gives the same as `read` for every entry of the collection', async () => {
  for (const one of small.filter(({ id }) => id.startsWith('right-'))) {
    const work = await open(build(one));
    for (const [name, { size }] of work.entries) {
      const [from, to] = [Math.floor(size / 3), Math.ceil(size / 2)];
      const answer = (reading) => reading.then(Buffer.from, ({ answer }) => answer);
      const whole = await answer(work.read(name));
      const expected = typeof whole === 'string' ? whole : whole.subarray(from, to);
      assert.deepEqual(await answer(work.part(name, from, to)), expected, `${one.id} ${name}`);
    }
  }
});
