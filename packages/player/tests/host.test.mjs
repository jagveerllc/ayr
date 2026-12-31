// The player's side of the messages without a browser: a frame that isn't one, and a work that says what a test wants.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { setImmediate as turn } from 'node:timers/promises';
import { Host, RequestError, deviceServices, memoryShelf } from '../dist/messages/index.js';

const ORIGIN = 'https://work.ayr-tests.example';
const HELLO = { ayr: 'hello', versions: [1] };
const event = (name, more) => Object.assign(new Event(name), more);
const ports = [];
after(() => ports.forEach((port) => port.close()));

async function rest() {
  for (let i = 0; i < 5; i++) await turn();
}

function open(options = {}) {
  const page = new EventTarget();
  const document = Object.assign(new EventTarget(), { hidden: false, defaultView: page });
  const welcomes = [];
  const contentWindow = {
    postMessage: (data, { targetOrigin, transfer: [port] = [] }) => {
      if (port) ports.push(port);
      welcomes.push({ data, targetOrigin, port });
    },
  };
  const frame = Object.assign(new EventTarget(), {
    ownerDocument: document,
    contentWindow,
    contentDocument: null,
  });
  const heard = [];
  const on = Object.fromEntries(
    ['loading', 'ready', 'finished', 'error', 'unlocked', 'event', 'greeted', 'wrong'].map(
      (name) => [name, (...about) => heard.push([name, ...about])]
    )
  );
  const player = { name: 'Example Player', version: '1.0.0' };
  const host = new Host({ frame, origin: ORIGIN, player, language: 'en', on, ...options });
  const say = (data = HELLO, { source = contentWindow, origin = ORIGIN } = {}) =>
    void page.dispatchEvent(event('message', { source, origin, data }));
  return {
    host,
    frame,
    say,
    heard,
    welcomes,
    hide(now) {
      document.hidden = now;
      document.dispatchEvent(event('visibilitychange'));
    },
    /** Greets, and gives what a page has after it. */
    async greet() {
      say();
      const { data: welcome, port } = welcomes.at(-1);
      const got = [];
      port.onmessage = ({ data }) => got.push(data);
      heard.length = 0;
      return {
        welcome,
        got,
        async send(...messages) {
          for (const message of messages) port.postMessage(message);
          await rest();
        },
      };
    },
  };
}

test('answers only the page in its frame', () => {
  const { say, welcomes } = open();
  say(HELLO, { source: {} });
  say(HELLO, { source: null });
  say(HELLO, { origin: 'https://other.ayr-tests.example' });
  for (const other of [null, 'hello', { ayr: 'hello' }, { ayr: 'welcome', versions: [1] }])
    say(other);
  assert.equal(welcomes.length, 0);
  say();
  const [{ data, targetOrigin, port }] = welcomes;
  assert.equal(targetOrigin, ORIGIN);
  assert.ok(port);
  assert.deepEqual(data, {
    ayr: 'welcome',
    version: 1,
    player: { name: 'Example Player', version: '1.0.0' },
    language: 'en',
    preview: null,
    chapter: null,
    sound: true,
    paused: false,
    reducedMotion: false,
    services: [],
  });
});

test('gives the chapter to the first page only, and the state to every page', async () => {
  const opened = open({ chapter: 'two', paused: true });
  const first = await opened.greet();
  assert.equal(first.welcome.chapter, 'two');
  assert.equal(first.welcome.paused, true);
  opened.host.resume();
  opened.host.sound = false;
  await rest();
  assert.deepEqual(first.got, [
    { event: 'resume', with: {} },
    { event: 'sound', with: { on: false } },
  ]);
  const second = await opened.greet();
  assert.deepEqual(
    [second.welcome.chapter, second.welcome.paused, second.welcome.sound],
    [null, false, false]
  );
  opened.host.pause();
  await rest();
  assert.equal(first.got.length, 2);
  assert.equal(second.got.length, 1);
});

test('lets the sound of a work go on while the browser hides the page', async () => {
  const { host, hide, greet } = open({ lists: { uses: ['saves', 'background-sound'] } });
  const { got } = await greet();
  hide(true);
  assert.equal(host.paused, false);
  host.pause();
  hide(false);
  host.resume();
  await rest();
  assert.deepEqual(
    got.map(({ event }) => event),
    ['pause', 'resume']
  );
  const preview = open({ lists: { uses: ['background-sound'] }, preview: 'try' });
  preview.hide(true);
  assert.equal(preview.host.paused, true);
});

test('pauses while it is covered or nobody sees the page, and says so once', async () => {
  const { host, hide, greet } = open();
  const { got } = await greet();
  hide(true);
  host.pause();
  hide(false);
  assert.equal(host.paused, true);
  host.resume();
  host.resume();
  host.sound = true;
  await rest();
  assert.deepEqual(
    got.map((message) => message.event),
    ['pause', 'resume']
  );
});

test('is ready when the first page is there, unless the work says that it loads', async () => {
  const blank = open();
  blank.frame.contentDocument = {};
  blank.frame.dispatchEvent(new Event('load'));
  assert.deepEqual(blank.heard, []);
  blank.frame.contentDocument = null;
  blank.frame.dispatchEvent(new Event('load'));
  blank.frame.dispatchEvent(new Event('load'));
  assert.deepEqual(blank.heard, [['ready', false]]);

  const busy = open();
  const { send } = await busy.greet();
  await send({ event: 'loading', with: { progress: 0.5 } });
  busy.frame.dispatchEvent(new Event('load'));
  await send({ event: 'ready' });
  assert.deepEqual(busy.heard, [
    ['loading', 0.5],
    ['ready', true],
  ]);
});

test('gives a page that has greeted a second for its first word', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const [late, silent, gone] = [open(), open(), open()];
  const { send } = await late.greet();
  for (const work of [silent, gone]) await work.greet();
  for (const { frame } of [late, silent, gone]) frame.dispatchEvent(new Event('load'));
  void gone.host.close();
  t.mock.timers.tick(999);
  await send({ event: 'loading', with: { progress: 0 } });
  await rest();
  assert.deepEqual([late.heard, silent.heard], [[['loading', 0]], []]);
  t.mock.timers.tick(2001);
  await rest();
  assert.deepEqual(silent.heard, [['ready', false]]);
  assert.deepEqual([late.heard, gone.heard], [[['loading', 0]], []]);
});

test('answers a service in order, and doesn’t let one wait for another', async () => {
  let slow;
  const asked = [];
  const { greet, heard } = open({
    additions: {
      'example.com:rooms': {
        join: ({ name }) => {
          asked.push(name);
          if (name === 'one') return new Promise((done) => (slow = done));
          if (name === 'two') throw new RequestError('full', 'No room.');
          return { name };
        },
      },
    },
    services: { person: { get: () => ({ name: 'A name' }) } },
  });
  const { got, send, welcome } = await greet();
  assert.deepEqual(welcome.services, ['person', 'example.com:rooms']);
  const join = (id, name) => ({ id, request: 'example.com:rooms.join', with: { name } });
  await send(join(1, 'one'), join(2, 'two'), join(3, 'three'), { id: 4, request: 'person.get' });
  await send(join(1, 'four'));
  assert.deepEqual(asked, ['one']);
  assert.deepEqual(got, [{ id: 4, result: { name: 'A name' } }]);
  slow('here');
  await rest();
  assert.deepEqual(got.slice(1), [
    { id: 1, result: 'here' },
    { id: 2, error: { code: 'full', message: 'No room.' } },
    { id: 3, result: { name: 'three' } },
  ]);
  assert.deepEqual(heard, [['wrong', 'MSG-7', 'The id 1 is used twice.']]);
});

test('has 32 requests open for a work, and says when there are more', async () => {
  const { greet } = open({ services: { person: { get: () => new Promise(() => {}) } } });
  const { got, send } = await greet();
  await send(...Array.from({ length: 34 }, (_, id) => ({ id, request: 'person.get' })));
  assert.deepEqual(
    got.map(({ id, error }) => [id, error.code]),
    [
      [32, 'busy'],
      [33, 'busy'],
    ]
  );
});

test('has an end for a page that asks and greets without one', async () => {
  let asked = 0;
  const get = () => new Promise(() => asked++);
  const { greet } = open({ additions: { 'example.com:rooms': { get } }, services: {} });
  let last;
  for (let i = 0; i < 6; i++) {
    last = await greet();
    const request = 'example.com:rooms.get';
    await last.send(...Array.from({ length: 32 }, (_, id) => ({ id, request })));
  }
  assert.equal(asked, 1);
  assert.equal(last.got.filter(({ error }) => error?.code === 'busy').length, 32);
});

test('says failed when a service has a mistake, and nothing about it', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const { greet } = open({
    services: {
      person: {
        get() {
          throw new Error('a path on this computer');
        },
      },
    },
  });
  const { got, send } = await greet();
  await send({ id: 1, request: 'person.get' });
  assert.equal(got[0].error.code, 'failed');
  assert.doesNotMatch(got[0].error.message, /path/);
  assert.equal(errors.mock.callCount(), 1);
});

test('says failed when an addition answers with something that can’t be sent', async (t) => {
  t.mock.method(console, 'error', () => {});
  const leave = (given) => (given.now ? 'gone' : { leave() {} });
  const { greet } = open({ additions: { 'example.com:rooms': { leave } } });
  const { got, send } = await greet();
  const request = 'example.com:rooms.leave';
  await send({ id: 1, request }, { id: 2, request, with: { now: true } });
  assert.deepEqual(
    got.map(({ id, result, error }) => [id, result ?? error.code]),
    [
      [1, 'failed'],
      [2, 'gone'],
    ]
  );
});

test('hears only events that have the right form', async () => {
  const { greet, heard } = open();
  const { send } = await greet();
  const loop = {};
  loop.loop = loop;
  await send(
    'finished',
    { event: 'finished' },
    { event: 'finished', with: { result: 'over' } },
    { event: 'finished', with: { result: 'won', details: 'a'.repeat(4095) } },
    { event: 'finished', with: { result: 'won', details: loop } },
    { event: 'loading', with: { progress: 2 } },
    { event: 'loading', with: { progress: NaN } },
    { event: 'nothing' }
  );
  assert.deepEqual(
    heard.map(([name, rule]) => `${name} ${rule}`),
    [
      'wrong MSG-9',
      'wrong MSG-25',
      'wrong MSG-25',
      'wrong MSG-25',
      'wrong MSG-9',
      'wrong MSG-9',
      'wrong MSG-9',
      'wrong VER-7',
    ]
  );
  heard.length = 0;
  await send(
    { event: 'finished', with: { result: 'won', details: { points: 3 }, more: 1 } },
    { event: 'error', with: { kind: 'E'.repeat(99), file: 7, line: -1.5, message: 'Mara' } },
    { event: 'example.com:rooms.leave', with: 'now' }
  );
  assert.deepEqual(heard, [
    ['finished', { result: 'won', details: { points: 3 } }],
    ['wrong', 'MSG-24', 'An error is sent with message.'],
    ['error', { kind: 'E'.repeat(40), file: '', line: 0, column: 0 }],
    ['event', 'example.com:rooms.leave', 'now'],
  ]);
});

test('says an achievement that is new, once', async () => {
  const services = deviceServices(memoryShelf(), { version: '1.0.0' });
  const { greet, heard } = open({ services, lists: { achievements: [{ id: 'first' }] } });
  const { send, got } = await greet();
  const unlock = (id) => ({ id, request: 'achievements.unlock', with: { id: 'first' } });
  await send(unlock(1), unlock(2));
  assert.deepEqual(
    got.map(({ result }) => result.new),
    [true, false]
  );
  assert.deepEqual(heard, [['unlocked', 'first']]);
});

test('keeps nothing in a preview', async () => {
  const services = deviceServices(memoryShelf(), { version: '1.0.0' });
  const additions = { 'example.com:rooms': { join: () => null } };
  const { greet } = open({ services, additions, preview: 'try' });
  const { welcome, got, send } = await greet();
  assert.deepEqual([welcome.preview, welcome.services], ['try', []]);
  await send({ id: 1, request: 'saves.list' }, { id: 2, request: 'example.com:rooms.join' });
  assert.deepEqual(
    got.map(({ error }) => error.code),
    ['unavailable', 'unavailable']
  );
});

test('closes a work once it has saved', async () => {
  let store;
  const services = deviceServices(memoryShelf(), { version: '1.0.0' });
  const { save } = services.saves;
  services.saves.save = async (...given) => {
    await new Promise((done) => (store = done));
    return save(...given);
  };
  const { host, greet, say, welcomes } = open({ services });
  const { got, send } = await greet();
  let closed = false;
  const closing = host.close().then(() => (closed = true));
  assert.equal(host.close(), host.close());
  await rest();
  assert.deepEqual(got, [{ event: 'closing', with: {} }]);
  await send(
    { id: 1, request: 'saves.save', with: { slot: 'main', data: 1, revision: null } },
    { event: 'closed' }
  );
  assert.equal(closed, false);
  store();
  await closing;
  assert.equal((await services.saves.load('main')).data, 1);
  say();
  assert.equal(welcomes.length, 1);
});

test('waits two seconds at most, and not at all for a work that never greeted', async (t) => {
  await open().host.close();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  // Not for a service that never answers either.
  const { host, greet } = open({ services: { person: { get: () => new Promise(() => {}) } } });
  const { send } = await greet();
  await send({ id: 1, request: 'person.get' }, { event: 'closed' });
  let closed = false;
  void host.close().then(() => (closed = true));
  await send({ event: 'closed' });
  t.mock.timers.tick(1999);
  await rest();
  assert.equal(closed, false);
  t.mock.timers.tick(1);
  await rest();
  assert.equal(closed, true);
});
