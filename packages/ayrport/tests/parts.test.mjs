// The parts of the test player that need no browser.
import assert from 'node:assert/strict';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { alike } from '../dist/play/eye.js';
import { openWork, readRoute, screenOf } from '../dist/play/index.js';
import { answerType, rangeOf } from '../dist/play/server.js';
import { file, folder } from './works.mjs';

test('answers ranges and types', () => {
  assert.equal(rangeOf(undefined, 10), null);
  assert.deepEqual(rangeOf('bytes=2-4', 10), [2, 4]);
  assert.deepEqual(rangeOf('bytes=2-', 10), [2, 9]);
  assert.deepEqual(rangeOf('bytes=-3', 10), [7, 9]);
  assert.deepEqual(rangeOf('bytes=5-99', 10), [5, 9]);
  assert.equal(rangeOf('bytes=10-', 10), 'none');
  assert.equal(rangeOf('bytes=-0', 10), 'none');
  assert.equal(rangeOf('bytes=0-1,4-5', 10), null);
  assert.equal(answerType('text/html'), 'text/html; charset=utf-8');
  assert.equal(answerType('application/xml'), 'application/xml; charset=utf-8');
  assert.equal(answerType('image/png'), 'image/png');
  assert.equal(answerType('text/pdf'), 'application/octet-stream');
});

test('opens a folder with what is in it now, and follows no link out of it', async () => {
  const outside = await folder({ 'secret.txt': 'secret' });
  const path = await folder({
    'index.html': 'Hello',
    'media/a b.png': 'x',
    'source/notes.txt': 'x',
  });
  await symlink(join(outside, 'secret.txt'), join(path, 'link.txt'));
  await mkdir(join(path, 'later'));
  await writeFile(join(path, 'later/new.bin'), 'x');
  const work = await openWork(path);
  assert.deepEqual([...work.types].sort(), [
    ['index.html', 'text/html'],
    ['later/new.bin', 'application/octet-stream'],
    ['media/a b.png', 'image/png'],
  ]);
  assert.equal(work.fingerprint, null);
});

test('opens an .ayr file and checks what it reads', async () => {
  const files = { 'index.html': '<p>Hello</p>', 'a.js': 'let a = 1;' };
  const work = await openWork(await file(files));
  assert.equal(new TextDecoder().decode(await work.read('a.js')), 'let a = 1;');
  assert.equal(work.types.get('a.js'), 'text/javascript');
  assert.equal(work.types.has('ayr.json'), false);
  await work.close();

  const changed = await openWork(await file(files, { spoil: ['let a = 1;', 'let a = 2;'] }));
  await assert.rejects(changed.read('a.js'), /a\.js: The entry is damaged/);
  await changed.close();
});

const refused = [
  [
    'is no .ayr file',
    () => folder({ 'a.ayr': 'x'.repeat(100) }).then((path) => join(path, 'a.ayr')),
    /ZIP/,
  ],
  [
    'breaks a rule for readers',
    () => file({ 'index.html': '' }, { spoil: ['mimetype', 'mimetypo'] }),
    /^WorkError: .*\[ZIP-\d+\]$/,
  ],
  ['is a folder without a page to start with', () => folder({}, { entry: undefined }), /no entry/],
  ['is a folder without a list', () => folder({ 'ayr.json': '' }), /isn't JSON/],
  ["isn't there", () => folder({}).then((path) => join(path, '..', 'nothing')), /isn't there/],
];
for (const [name, make, message] of refused)
  test(`refuses what ${name}`, async () => {
    await assert.rejects(openWork(await make()), message);
  });

test('reads a route, and says which step is wrong', () => {
  const route = [
    { tap: 'Start' },
    { on: 'phone', drag: { at: [50, 50] }, by: [10, 0] },
    { repeat: [{ press: 'ArrowUp', times: 2 }], until: { value: { css: '#score' }, atLeast: 10 } },
    { wait: { gone: 'Loading' } },
  ];
  assert.deepEqual(readRoute(route), route);
  for (const [steps, message] of [
    [{}, /step isn't a list/],
    [[{ tap: 'Start' }, { click: 'a' }], /step 2 needs one of/],
    [[{ tap: 'a', press: 'b' }], /step 1 needs one of/],
    [[{ tap: { at: [50, 101] } }], /step 1 has a wrong tap/],
    [
      [{ repeat: [{ wait: -1 }], until: { finished: true } }],
      /step 1, repeated step 1 has a wrong wait/,
    ],
    [[{ repeat: [{ wait: 1 }] }], /step 1 has a wrong repeat/],
    [[{ picture: '../../a' }], /step 1 has a wrong picture/],
    [Array(1001).fill({ wait: 1 }), /at most 1,000/],
  ])
    assert.throws(() => readRoute(steps), message);
});

test('knows screens by name and by size', () => {
  assert.equal(screenOf('phone').touch, true);
  assert.deepEqual(screenOf('1024x768'), {
    name: '1024x768',
    width: 1024,
    height: 768,
    touch: false,
  });
  assert.equal(screenOf('320x640').touch, true);
  assert.throws(() => screenOf('constructor'), /no screen constructor/);
});

test('sees when two pictures are nearly the same', () => {
  const seen = (grey) => ({ empty: false, small: [10, grey] });
  assert.equal(alike(seen(10), seen(12)), true);
  assert.equal(alike(seen(10), seen(20)), false);
});
