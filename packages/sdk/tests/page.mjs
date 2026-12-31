// A page of a work without a browser: what the SDK uses of one, and a player that says only what a test wants.
import { after } from 'node:test';
import { setImmediate as turn } from 'node:timers/promises';

export const WELCOME = {
  ayr: 'welcome',
  version: 1,
  player: { name: 'Example Player', version: '1.0.0' },
  language: 'en',
  preview: null,
  chapter: null,
  sound: true,
  paused: false,
  reducedMotion: false,
  services: ['saves', 'settings', 'scores', 'achievements'],
};

/** What the browser keeps for a page. Every value has a property of its own there. */
export function storage(room = Infinity) {
  const kept = {};
  const hidden = (name, value) => Object.defineProperty(kept, name, { value });
  hidden('getItem', (name) => (Object.hasOwn(kept, name) ? kept[name] : null));
  hidden('removeItem', (name) => void delete kept[name]);
  hidden('setItem', (name, text) => {
    const size = Object.entries({ ...kept, [name]: text }).join('').length;
    if (size > room) throw new DOMException('full', 'QuotaExceededError');
    kept[name] = text;
  });
  return kept;
}

const ports = [];
after(() => ports.forEach((port) => port.close()));

let count = 0;

/** Opens a page, in a frame unless it is `alone`. Tests that open one can't run side by side. */
export async function open({ alone = false, hidden = false, local = storage() } = {}) {
  const page = new EventTarget();
  const document = Object.assign(new EventTarget(), { hidden });
  const greetings = [];
  const parent = { postMessage: (data, target) => greetings.push({ data, target }) };
  const reported = [];
  const userActivation = { hasBeenActive: false };
  let pictures = [];
  let now = 0;
  const values = {
    window: page,
    document,
    location: new URL('https://work.ayr-tests.example/'),
    navigator: { language: 'nl', userActivation },
    matchMedia: () => ({ matches: false }),
    addEventListener: page.addEventListener.bind(page),
    removeEventListener: page.removeEventListener.bind(page),
    reportError: (error) => reported.push(error),
    requestAnimationFrame: (draw) => pictures.push(draw),
    cancelAnimationFrame: (id) => delete pictures[id - 1],
  };
  page.parent = alone ? page : parent;
  for (const [name, value] of Object.entries(values))
    Object.defineProperty(globalThis, name, { value, configurable: true });
  Object.defineProperty(globalThis, 'localStorage', {
    get() {
      if (local) return local;
      throw new DOMException('no', 'SecurityError');
    },
    configurable: true,
  });

  const event = (name, more) => Object.assign(new Event(name), more);
  let port = null;
  const said = [];
  return {
    // Every page has its own copy of the SDK.
    sdk: await import(`../dist/ayrport.js?${++count}`),
    greetings,
    reported,
    said,
    fire: (name, more) => page.dispatchEvent(event(name, more)),
    tap() {
      page.dispatchEvent(event('pointerdown'));
      userActivation.hasBeenActive = true;
      page.dispatchEvent(event('pointerup'));
      page.dispatchEvent(event('click'));
    },
    hide(now) {
      document.hidden = now;
      document.dispatchEvent(event('visibilitychange'));
    },
    /** Answers the greeting. */
    async welcome(more = {}, { from = parent, withPort = true } = {}) {
      const channel = new MessageChannel();
      ports.push(channel.port1, channel.port2);
      channel.port1.onmessage = ({ data }) => said.push(data);
      if (from === parent) port ??= channel.port1;
      const data = { ...WELCOME, ...more };
      page.dispatchEvent(
        event('message', { source: from, data, ports: withPort ? [channel.port2] : [] })
      );
      await rest();
    },
    async tell(message) {
      port.postMessage(message);
      await rest();
    },
    /** Draws a picture, some milliseconds after the last one. */
    draw(milliseconds) {
      now += milliseconds;
      const all = pictures;
      pictures = [];
      all.forEach((draw) => draw(now));
    },
  };
}

/** Waits until every message has arrived. */
export async function rest() {
  for (let i = 0; i < 5; i++) await turn();
}
