// What the SDK does for a maker beyond the conversations of the test collection.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { createAnswers, keepSaves, shelfOn } from '../dist/messages.js';
import { open, rest, storage } from './page.mjs';

/** A page with a player that has answered the greeting. */
async function played(welcome, connect) {
  const page = await open();
  const connecting = page.sdk.connect(connect);
  await page.welcome(welcome);
  return { page, player: await connecting };
}

const alone = async (options, connect) => {
  const page = await open({ alone: true, ...options });
  return { page, player: await page.sdk.connect(connect) };
};

const saved = (id, revision, slot = 'main') => ({
  id,
  result: { slot, revision, savedAt: '2026-12-31T12:00:00Z', savedBy: '1.0.0' },
});
const code = (promise) =>
  promise.then(
    () => 'worked',
    (error) => error.code
  );

test('greets once, however often it is called', async () => {
  const page = await open();
  const one = page.sdk.connect();
  assert.equal(page.sdk.connect(), one);
  await page.welcome();
  await one;
  assert.equal(page.greetings.length, 1);
});

test('sends the newest of several saves, with the revision of the one before', async () => {
  const { page, player } = await played();
  const level = { level: 1 };
  const all = [player.saves.save('main', level)];
  await rest();
  level.level = 2;
  all.push(player.saves.save('main', level));
  level.level = 3;
  all.push(player.saves.save('main', level), player.saves.save('other', 'x'));
  level.level = 4;
  await rest();
  const [first, other] = page.said.splice(0);
  assert.deepEqual(first.with, { slot: 'main', data: { level: 1 }, revision: null });
  assert.equal(other.with.slot, 'other');
  await page.tell(saved(first.id, 5));
  const [last, ...more] = page.said.splice(0);
  assert.deepEqual(last.with, { slot: 'main', data: { level: 3 }, revision: 5 });
  assert.deepEqual(more, []);
  await page.tell(saved(last.id, 6));
  await page.tell(saved(other.id, 7, 'other'));
  assert.deepEqual(
    (await Promise.all(all)).map(({ revision }) => revision),
    [5, 6, 6, 7]
  );
});

test('says when another window has saved, and goes on once that is loaded', async () => {
  const { page, player } = await played();
  const failed = code(player.saves.save('main', 1));
  await rest();
  await page.tell({ id: 1, error: { code: 'conflict', message: 'There is another save.' } });
  assert.equal(await failed, 'conflict');
  const loaded = player.saves.load('main');
  const save = player.saves.save('main', 2);
  await rest();
  // The save waits for the revision that is on its way.
  assert.equal(page.said.length, 2);
  await page.tell({ id: 2, result: { ...saved(2, 9).result, data: 'theirs' } });
  assert.equal((await loaded).data, 'theirs');
  assert.equal(page.said[2].with.revision, 9);
  await page.tell(saved(3, 10));
  assert.equal((await save).revision, 10);
  const gone = player.saves.delete('main');
  await rest();
  assert.deepEqual(page.said[3].with, { slot: 'main', revision: 10 });
  await page.tell({ id: 4, result: null });
  assert.equal(await gone, undefined);
});

/** A page with a player that keeps saves. `serve` answers what is asked, and can lose some of the answers. */
async function kept() {
  const { page, player } = await played();
  const values = new Map();
  const shelf = shelfOn({
    get: (name) => values.get(name),
    names: () => values.keys(),
    write: (changes) => changes.forEach((value, name) => values.set(name, value)),
  });
  const { answer } = createAnswers({ saves: keepSaves(shelf, '1.0.0') });
  /**
   * Gives the data of what is asked, or `null` for a request without any. The first answers are errors with these codes:
   * after `failed` it is done all the same.
   */
  const serve = async (...codes) => {
    const asked = [];
    for (await rest(); page.said.length;) {
      const { id, request, with: about } = page.said.shift();
      asked.push(about.data ?? null);
      const code = codes.shift();
      const answered = !code || code === 'failed' ? await answer(request, about) : null;
      await page.tell({ id, ...(code ? { error: { code, message: 'No.' } } : answered) });
    }
    return asked;
  };
  return { player, serve, answer, stored: () => values.get('data/main') };
}

test('goes on saving when the answer to a save or a delete got lost', async () => {
  const { player, serve, stored } = await kept();
  const save = (data) => code(player.saves.save('main', data));
  const lost = save('one');
  assert.deepEqual(await serve('failed'), ['one']);
  assert.equal(await lost, 'failed');

  // The same again is the request that got lost, and nothing newer goes before it.
  const all = [save('one')];
  assert.deepEqual(await serve('failed'), ['one']);
  all.push(save('two'));
  assert.deepEqual(await serve('failed'), ['one']);
  all.push(save('three'));
  assert.deepEqual(await serve(undefined, 'failed'), ['one', 'three']);
  all.push(save('four'));
  assert.deepEqual(await serve(), ['three', 'four']);
  assert.deepEqual(await Promise.all(all), ['failed', 'failed', 'failed', 'worked']);
  all.push(save('five'));
  assert.deepEqual(await serve(), ['five']);

  const gone = code(player.saves.delete('main'));
  assert.deepEqual(await serve('failed'), [null]);
  assert.equal(await gone, 'failed');
  const next = save('six');
  assert.deepEqual(await serve(), [null, 'six']);
  assert.equal(await next, 'worked');
  const last = [save('seven')];
  await serve('failed');
  last.push(code(player.saves.delete('main')));
  assert.deepEqual(await serve(), ['seven', null]);
  assert.deepEqual(await Promise.all(last), ['failed', 'worked']);
  assert.equal(stored(), undefined);
});

test('sends what is newer when what got lost is refused, but not when the player is busy', async () => {
  const { player, serve } = await kept();
  const save = (data) => code(player.saves.save('main', data));
  // A clear answer leaves nothing open.
  const all = [save('busy')];
  await serve('busy');
  all.push(save('large'));
  assert.deepEqual(await serve('something-new'), ['large']);
  all.push(save('small'));
  assert.deepEqual(await serve('busy'), ['large']);
  all.push(save('small'));
  assert.deepEqual(await serve('full'), ['large', 'small']);
  assert.deepEqual(await Promise.all(all), ['busy', 'something-new', 'busy', 'worked']);
});

test('still says when another window has saved after an answer got lost', async () => {
  const { player, serve, answer } = await kept();
  const save = (data) => code(player.saves.save('main', data));
  const all = [save('mine')];
  await serve('failed');
  await answer('saves.save', { slot: 'main', data: 'theirs', revision: 1 });
  all.push(save('newer'));
  assert.deepEqual(await serve(), ['mine', 'newer']);
  assert.deepEqual(await Promise.all(all), ['failed', 'conflict']);
  const loaded = player.saves.load('main');
  all.push(save('newest'));
  assert.deepEqual(await serve(), [null, 'newest']);
  assert.equal((await loaded).data, 'theirs');
  assert.equal(await all[2], 'worked');
});

test('joins changes of the settings that wait', async () => {
  const { page, player } = await played();
  const all = [player.settings.update({ speed: 1 })];
  await rest();
  all.push(
    player.settings.update({ speed: 2, music: true }),
    player.settings.update({ speed: 3 }),
    player.settings.load()
  );
  await rest();
  await page.tell({ id: 1, result: { settings: { speed: 1 } } });
  assert.deepEqual(page.said[1].with, { changes: { speed: 3, music: true } });
  assert.equal(page.said.length, 2);
  await page.tell({ id: 2, result: { settings: { speed: 3, music: true } } });
  await page.tell({ id: 3, result: { settings: { speed: 3, music: true } } });
  assert.deepEqual(
    (await Promise.all(all)).map(({ speed }) => speed),
    [1, 3, 3, 3]
  );
});

test('refuses a wrong setting alone, and not what waits with it', async () => {
  const { page, player } = await played();
  const update = (changes) => code(player.settings.update(changes));
  const first = update({ speed: 1 });
  await rest();
  const all = [{ speed: 2 }, { volume: NaN }, { '1st': true }, null, { muted: true }].map(update);
  await rest();
  await page.tell({ id: 1, result: { settings: { speed: 1 } } });
  assert.deepEqual(page.said[1].with, { changes: { speed: 2, muted: true } });
  await page.tell({ id: 2, result: { settings: { speed: 2, muted: true } } });
  assert.equal(await first, 'worked');
  assert.deepEqual(await Promise.all(all), ['worked', 'invalid', 'invalid', 'invalid', 'worked']);
});

test('refuses to save what JSON would lose, says where it is, and saves the rest', async () => {
  const { page, player } = await played();
  const items = [1, { when: new Date(0), 'a name': [0, 2, NaN] }];
  const loop = {};
  loop.loop = loop;
  const wrong = [
    [new Map([[1, 2]]), /this kind of object \(Map\), which is in data\./],
    [{ level: { seen: new Set() } }, /\(Set\), which is in data\.level\.seen\./],
    [{ items }, /NaN, which is in data\.items\[1\]\["a name"\]\[2\]\./],
    [[-Infinity], /-Infinity, which is in data\[0\]\./],
    [{ map: new Uint8Array(3) }, /\(Uint8Array\), which is in data\.map\./],
    [{ big: 1n }, /a BigInt, which is in data\.big\./],
    [{ error: new Error('no') }, /\(Error\), which is in data\.error\./],
  ];
  const right = player.saves.save('other', 1);
  for (const [data, message] of wrong)
    await assert.rejects(player.saves.save('main', data), { code: 'invalid', message });
  await rest();
  assert.equal(page.said.length, 1);
  await page.tell(saved(1, 1, 'other'));
  await right;

  class Hero {
    lives = 3;
    jump = () => {};
    get [Symbol.toStringTag]() {
      return 'Hero';
    }
  }
  const none = Object.create(null);
  const one = { x: 1 };
  void player.saves.save('main', [new Date(0), new Hero(), none, {}, [], undefined, one, one]);
  // The player says what is wrong with this one.
  void player.saves.save('loop', loop).catch(() => {});
  await rest();
  assert.deepEqual(page.said[1].with.data, [
    '1970-01-01T00:00:00.000Z',
    { lives: 3 },
    {},
    {},
    [],
    null,
    { x: 1 },
    { x: 1 },
  ]);
  assert.equal(page.said.length, 3);
});

test('has 32 requests open at most, and sends the others later', async () => {
  const { page, player } = await played();
  const all = Array.from({ length: 40 }, () => player.scores.mine('points'));
  await rest();
  assert.equal(page.said.length, 32);
  for (let id = 1; id <= 40; id++) await page.tell({ id, result: { best: id, rank: null } });
  assert.deepEqual((await Promise.all(all)).at(-1), { best: 40, rank: null });
});

test('refuses what a browser can’t send', async () => {
  const { page, player } = await played();
  assert.equal(await code(player.request('example.com:rooms.join', { run() {} })), 'invalid');
  // JSON has no functions either, so this is what is saved.
  void player.saves.save('main', { a: 1, run() {} }).catch(() => {});
  await rest();
  assert.deepEqual(page.said[0].with.data, { a: 1 });
});

test('says closed when everything is saved, and a mistake doesn’t keep it from that', async () => {
  const { page, player } = await played();
  let done;
  player.on('closing', () => {
    throw new Error('a mistake');
  });
  player.on('closing', () => new Promise((resolve) => (done = resolve)));
  const save = player.saves.save('main', 1);
  await page.tell({ event: 'closing', with: {} });
  assert.equal(page.reported.length, 1);
  assert.equal(page.said.length, 1);
  await page.tell(saved(1, 1));
  await save;
  assert.equal(page.said.length, 1);
  done();
  await rest();
  assert.deepEqual(page.said.at(-1), { event: 'closed', with: {} });
});

test('says where a script fails, ten times at most, and never what the error says', async () => {
  const { page } = await played();
  const secret = 'Mara (https://work.ayr-tests.example/mara.js:1:1)';
  const fail = (more) =>
    page.fire('error', { error: null, filename: '', lineno: 0, colno: 0, ...more });
  fail({ filename: 'https://elsewhere.ayr-tests.example/a.js' });
  fail({ filename: 'blob:https://work.ayr-tests.example/5e3c' });
  fail({ error: Object.assign(new Error(), { name: secret }), filename: 'no address' });
  const reason = new RangeError(secret);
  reason.stack = `RangeError: ${secret}\n    at go (https://work.ayr-tests.example/a%20b.js:3:9)`;
  page.fire('unhandledrejection', { reason });
  page.fire('unhandledrejection', { reason: secret });
  await rest();
  assert.deepEqual(
    page.said.map((message) => message.with),
    [
      { kind: 'Error', file: '', line: 0, column: 0 },
      { kind: 'RangeError', file: 'a b.js', line: 3, column: 9 },
    ]
  );
  for (let line = 0; line < 50; line++)
    fail({ filename: 'https://work.ayr-tests.example/a.js', lineno: line });
  await rest();
  assert.equal(page.said.length, 10);
});

test('tells a late player what it missed, and the work about that player', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = await open();
  const connecting = page.sdk.connect();
  t.mock.timers.tick(2000);
  const player = await connecting;
  let late;
  player.on('welcome', (welcome) => (late = welcome));
  for (const progress of [0, 0.1, 0.105, 0.5, 2, NaN]) player.loading(progress);
  player.loading(1);
  player.ready();
  assert.equal(player.language, 'nl');
  await page.welcome({ paused: true, sound: false, chapter: 'two', reducedMotion: true });
  assert.deepEqual(page.said, [
    { event: 'loading', with: { progress: 1 } },
    { event: 'ready', with: {} },
  ]);
  const { paused, sound, chapter, reducedMotion, language } = player;
  assert.deepEqual(
    { paused, sound, chapter, reducedMotion, language },
    { paused: true, sound: false, chapter: 'two', reducedMotion: true, language: 'en' }
  );
  assert.equal(late.chapter, 'two');
});

test('moves by the time that passed, without jumps', async () => {
  const { page, player } = await played();
  const steps = [];
  const end = player.animate((seconds) => steps.push(seconds));
  for (const milliseconds of [16, 16, 33, 4000]) page.draw(milliseconds);
  await page.tell({ event: 'pause', with: {} });
  page.draw(16);
  await page.tell({ event: 'resume', with: {} });
  page.draw(16);
  page.draw(50);
  end();
  page.draw(16);
  await page.tell({ event: 'pause', with: {} });
  await page.tell({ event: 'resume', with: {} });
  page.draw(16);
  assert.deepEqual(steps, [0, 0.016, 0.033, 0.1, 0, 0.05]);
});

test('calls who follows only when something changes, and nobody who stopped', async () => {
  const { page, player } = await played();
  const seen = [];
  const end = player.follow(({ audible }) => seen.push(audible));
  await page.tell({ event: 'sound', with: { on: true } });
  await page.tell({ event: 'sound', with: { on: false } });
  await page.tell({ event: 'pause' });
  await page.tell({ event: 'pause' });
  end();
  await page.tell({ event: 'resume' });
  assert.deepEqual(seen, [true, false, false]);
});

test('starts the sound again with the first tap, and takes no silence for a mistake', async () => {
  const { page, player } = await played();
  let mistake = new DOMException('no tap yet', 'NotAllowedError');
  let calls = 0;
  player.follow(async ({ audible }) => {
    calls++;
    if (audible) throw mistake;
  });
  page.tap();
  page.tap();
  // Not while the press goes on.
  assert.equal(calls, 1);
  await setTimeout(2);
  await rest();
  assert.equal(calls, 2);
  assert.deepEqual(page.reported, []);
  mistake = new TypeError('a mistake');
  await page.tell({ event: 'pause' });
  await page.tell({ event: 'resume' });
  assert.deepEqual(page.reported, [mistake]);
});

test('hears and says what belongs to an addition', async () => {
  const { page, player } = await played({ services: ['example.com:rooms'] });
  assert.equal(player.has('example.com:rooms'), true);
  assert.equal(player.has('saves'), false);
  const heard = [];
  const end = player.on('example.com:rooms.joined', ({ name }) => heard.push(name));
  await page.tell({ event: 'example.com:rooms.joined', with: { name: 'A friend' } });
  end();
  await page.tell({ event: 'example.com:rooms.joined', with: { name: 'Another' } });
  assert.deepEqual(heard, ['A friend']);
  player.say('example.com:rooms.leave');
  await rest();
  assert.deepEqual(page.said, [{ event: 'example.com:rooms.leave', with: {} }]);
});

test('keeps saves without a player, for this work and its next page', async () => {
  const local = storage();
  const one = await alone({ local });
  assert.equal(one.player.welcome, null);
  assert.deepEqual(
    ['saves', 'settings', 'scores', 'achievements', 'person'].map((name) => one.player.has(name)),
    [true, true, false, false, false]
  );
  assert.equal(await code(one.player.scores.mine('points')), 'unavailable');
  await one.player.saves.save('main', { level: 2 });
  await one.player.settings.update({ speed: 2 });
  assert.ok(Object.keys(local).every((name) => name.startsWith('ayr /')));

  const two = await alone({ local });
  assert.equal(await code(two.player.saves.save('main', 'older')), 'conflict');
  assert.deepEqual((await two.player.saves.load('main')).data, { level: 2 });
  await two.player.saves.save('main', { level: 3 });
  assert.deepEqual(await two.player.settings.load(), { speed: 2 });
  assert.equal(await code(one.player.saves.save('main', 'late')), 'conflict');
});

test('says when the browser has no room, and loses nothing', async () => {
  const { player } = await alone({ local: storage(2000) });
  await player.saves.save('main', 'a'.repeat(1000));
  assert.equal(await code(player.saves.save('main', 'b'.repeat(3000))), 'unavailable');
  assert.equal((await player.saves.load('main')).data, 'a'.repeat(1000));
  await player.saves.save('main', 'c');
});

test('keeps nothing in a preview, and where the browser keeps nothing', async () => {
  for (const [options, connect] of [
    [{}, { preview: 'try' }],
    [{ local: null }, {}],
  ]) {
    const { player } = await alone(options, connect);
    assert.equal(player.has('saves'), false);
    assert.equal(await code(player.saves.save('main', 1)), 'unavailable');
    assert.equal(await code(player.request('nothing.here')), 'unsupported');
  }
});

test('lets the sound go on without a player when the work wants that', async () => {
  const { page, player } = await alone({ hidden: true }, { backgroundSound: true });
  assert.equal(player.paused, false);
  page.hide(false);
  page.hide(true);
  assert.equal(player.paused, false);
  const preview = await alone({ hidden: true }, { backgroundSound: true, preview: 'try' });
  assert.equal(preview.player.paused, true);
});

test('stops without a player while nobody sees the page', async () => {
  const { page, player } = await alone({ hidden: true });
  assert.equal(player.paused, true);
  const seen = [];
  player.follow(({ paused }) => seen.push(paused));
  page.hide(false);
  page.hide(true);
  let closing = false;
  player.on('closing', () => (closing = true));
  page.fire('pagehide');
  assert.equal(closing, true);
  assert.deepEqual(seen, [true, false, true]);
});
