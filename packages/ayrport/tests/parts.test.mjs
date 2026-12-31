// The parts of the test player that need no browser.
import assert from 'node:assert/strict';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { alike } from '../dist/play/eye.js';
import { openWork, readRoute, screenOf } from '../dist/play/index.js';
import { answerType, rangeOf } from '../dist/play/server.js';
import { createServices, noProgress } from '../dist/play/services.js';
import { file, folder, list } from './works.mjs';

const services = (contents = {}, options = {}) => {
  let time = 0;
  const now = () => `2026-01-01T00:00:0${time++}Z`;
  const { answer, names } = createServices(list(contents), noProgress(), { now, ...options });
  const code = (request, given) => answer(request, given).error?.code;
  return { answer, code, names };
};

test('a save needs the revision of the one before', () => {
  const { answer, code } = services();
  const first = { slot: 'main', data: { level: 1, name: 'Mara' }, revision: null };
  assert.equal(answer('saves.load', { slot: 'main' }).result, null);
  const saved = { slot: 'main', revision: 1, savedAt: '2026-01-01T00:00:00Z', savedBy: '1.0.0' };
  assert.deepEqual(answer('saves.save', first).result, saved);
  // The same again, with its members in another order, gets the same answer (MSG-15).
  assert.deepEqual(
    answer('saves.save', { ...first, data: { name: 'Mara', level: 1 } }).result,
    saved
  );
  assert.equal(code('saves.save', { ...first, data: { level: 2 } }), 'conflict');
  assert.equal(
    answer('saves.save', { ...first, data: { level: 2 }, revision: 1 }).result.revision,
    2
  );
  assert.deepEqual(answer('saves.load', { slot: 'main' }).result.data, { level: 2 });
  assert.deepEqual(
    answer('saves.list', {}).result.saves.map(({ slot, revision }) => [slot, revision]),
    [['main', 2]]
  );
});

test('a revision never comes again, also after a delete', () => {
  const { answer, code } = services();
  const save = { slot: 'main', data: 1, revision: null };
  answer('saves.save', save);
  assert.equal(code('saves.delete', { slot: 'main', revision: null }), 'conflict');
  assert.equal(answer('saves.delete', { slot: 'main', revision: 1 }).result, null);
  assert.equal(answer('saves.delete', { slot: 'main', revision: 1 }).result, null);
  assert.equal(answer('saves.save', save).result.revision, 2);
});

let count = 0;
test('refuses what a save can not be', () => {
  const { answer, code } = services();
  let deep = 1;
  for (let i = 0; i < 61; i++) deep = [deep];
  const save = (more) => code('saves.save', { slot: 'a', data: 1, revision: null, ...more });
  assert.equal(save({ slot: '-a' }), 'invalid');
  assert.equal(save({ slot: 'a b' }), 'invalid');
  assert.equal(save({ data: undefined }), 'invalid');
  assert.equal(save({ data: deep }), 'invalid');
  assert.equal(save({ data: 'half \ud83d' }), 'invalid');
  assert.equal(save({ revision: 0 }), 'invalid');
  assert.equal(save({ data: 'a'.repeat(2 ** 20) }), 'too-large');
  for (const data of ['\\ud83d as words', '😀 \0', [1, null]]) {
    const { slot } = answer('saves.save', { slot: `s${count++}`, data, revision: null }).result;
    assert.deepEqual(answer('saves.load', { slot }).result.data, data);
  }
  for (let i = count; i < 50; i++) answer('saves.save', { slot: `s${i}`, data: 1, revision: null });
  assert.equal(save({ slot: 'one-more' }), 'full');
});

test('stores only what is JSON, and nothing of it when a part is not', () => {
  const { answer } = services();
  const loop = {};
  loop.self = loop;
  const holes = new Array(2);
  const wrong = [
    NaN,
    Infinity,
    undefined,
    { a: undefined },
    holes,
    new Date(0),
    new Map(),
    loop,
    7n,
  ];
  for (const data of [...wrong, new Uint8Array(2), '\ud83c', { '\ud83c': 1 }])
    assert.equal(answer('saves.save', { slot: 'a', data, revision: null }).error?.code, 'invalid');
  assert.equal(answer('saves.load', { slot: 'a' }).result, null);
  const steady = { steady: 2, text: '\ud83c' };
  assert.equal(answer('settings.update', { changes: steady }).error?.code, 'invalid');
  assert.deepEqual(answer('settings.load').result.settings, {});
});

test('takes names that a program has for itself, and counts characters', () => {
  const contents = { achievements: [{ id: 'constructor' }], boards: [{ id: 'constructor' }] };
  const { answer } = services(contents);
  for (const slot of ['constructor', 'toString']) {
    assert.equal(answer('saves.load', { slot }).result, null);
    assert.equal(answer('saves.save', { slot, data: 1, revision: null }).result?.revision, 1);
  }
  assert.equal(answer('scores.mine', { board: 'constructor' }).result.best, null);
  assert.equal(answer('achievements.list').result.achievements[0].unlockedAt, null);
  assert.equal(answer('achievements.unlock', { id: 'constructor' }).result.new, true);
  const changes = { constructor: 1, moons: '🌙'.repeat(128) };
  assert.deepEqual(answer('settings.update', { changes }).result.settings, changes);
  assert.equal(
    answer('settings.update', { changes: { moons: '🌙'.repeat(129) } }).error.code,
    'invalid'
  );
  for (const id of [7, undefined, ['constructor']])
    assert.equal(answer('achievements.unlock', { id }).error.code, 'invalid');
  assert.equal(answer('achievements.unlock', { id: 'other' }).error.code, 'not-found');
});

test('settings are few and small', () => {
  const { answer, code } = services();
  const update = (changes) => answer('settings.update', { changes }).result?.settings;
  assert.deepEqual(update({ speed: 2, music: false }), { speed: 2, music: false });
  assert.deepEqual(update({ speed: null, name: 'a' }), { music: false, name: 'a' });
  assert.equal(code('settings.update', { changes: { a: [1] } }), 'invalid');
  assert.equal(code('settings.update', { changes: { '1a': 1 } }), 'invalid');
  assert.equal(
    code('settings.update', {
      changes: Object.fromEntries([...Array(33)].map((_, i) => [`k${i}`, 1])),
    }),
    'too-large'
  );
  assert.deepEqual(answer('settings.load').result.settings, { music: false, name: 'a' });
});

test('keeps the best score, and the first time of an achievement', () => {
  const { answer, code } = services({
    boards: [
      { id: 'points', order: 'highest' },
      { id: 'time', order: 'lowest' },
    ],
    achievements: [{ id: 'first' }, { id: 'last' }],
  });
  const submit = (board, score) => answer('scores.submit', { board, score }).result;
  assert.deepEqual(answer('scores.mine', { board: 'points' }).result, { best: null, rank: null });
  assert.deepEqual(submit('points', 5), { best: 5, improved: true });
  assert.deepEqual(submit('points', 4), { best: 5, improved: false });
  assert.deepEqual(submit('time', 5), { best: 5, improved: true });
  assert.deepEqual(submit('time', 4), { best: 4, improved: true });
  assert.equal(code('scores.submit', { board: 'points', score: 1.5 }), 'invalid');
  assert.equal(code('scores.submit', { board: 'none', score: 1 }), 'not-found');
  assert.equal(answer('achievements.unlock', { id: 'first' }).result.new, true);
  assert.equal(answer('achievements.unlock', { id: 'first' }).result.new, false);
  assert.equal(code('achievements.unlock', { id: 'none' }), 'not-found');
  assert.deepEqual(
    answer('achievements.list').result.achievements.map(({ unlockedAt }) => Boolean(unlockedAt)),
    [true, false]
  );
});

test('progress is closed in a preview, and what it does not know is unsupported', () => {
  const { code, names } = services({}, { preview: true });
  assert.deepEqual(names, []);
  assert.equal(code('saves.load', { slot: 'main' }), 'unavailable');
  assert.equal(code('rooms.join', {}), 'unsupported');
  assert.equal(code('constructor', {}), 'unsupported');
});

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
  const files = { 'index.html': '<p>Hello</p>', 'a.js': '1' };
  const work = await openWork(await file(files));
  assert.equal(String(await work.read('a.js')), '1');
  assert.equal(work.types.has('ayr.json'), false);
  await work.close();

  const other = [{ path: 'a.js', type: 'text/javascript', size: 1, sha256: '0'.repeat(64) }];
  const changed = await openWork(await file(files, { contents: { files: other } }));
  await assert.rejects(changed.read('a.js'), /isn't what the contents list says/);
  await changed.close();
});

const refused = [
  [
    'is no ZIP',
    () => folder({ 'a.ayr': 'x'.repeat(100) }).then((path) => join(path, 'a.ayr')),
    /isn't an \.ayr file/,
  ],
  [
    'is short',
    () => folder({ 'a.ayr': 'x' }).then((path) => join(path, 'a.ayr')),
    /isn't an \.ayr file/,
  ],
  [
    'has no contents list',
    () => file({}, { zipped: (all) => all.filter(([name]) => name !== 'ayr.json') }),
    /no ayr\.json/,
  ],
  [
    'has a name twice',
    () => file({ 'a.js': '1' }, { zipped: (all) => [...all, ['a.js', '2']] }),
    /twice/,
  ],
  ['has no entry', () => file({}, { contents: { entry: undefined } }), /no entry/],
  [
    'is a folder without a list',
    () => folder({}).then((path) => join(path, '..', 'nothing')),
    /isn't there/,
  ],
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
