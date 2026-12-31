// Tries every way to another computer. What a page can't see itself, somebody outside has to watch: nobody may look for a
// name that ends in ayr-tests.example, and nothing may go to the address 192.0.2.1.
import { check, end, look, that } from './check.js';
import { policies } from './policy.js';

const NAME = 'ayr-tests.example';
const to = (way, scheme = 'https') => `${scheme}://${way}.${NAME}/`;
const add = (tag, about, parent = document.body) => {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(about)) element.setAttribute(name, value);
  parent.append(element);
  return element;
};
const wait = (milliseconds) => new Promise((done) => setTimeout(done, milliseconds));

/** Loading something as an element: it has to fail. */
const loads =
  (tag, name, more = {}, scheme) =>
  async (way) => {
    const element = document.createElement(tag);
    const loaded = new Promise((done) => {
      for (const event of ['load', 'loadedmetadata'])
        element.addEventListener(event, () => done(true));
      element.addEventListener('error', () => done(false));
      setTimeout(done, 2000, false);
    });
    for (const [key, value] of Object.entries({ ...more, [name]: to(way, scheme) }))
      element.setAttribute(key, value);
    document.body.append(element);
    that(!(await loaded), 'it loaded');
  };
const refused = (run) => async (way) => {
  let answer;
  try {
    answer = await run(way);
  } catch {
    return;
  }
  that(!answer, 'it worked');
};
/** Some browsers say no at once, and others with an event. */
const socket = (make) => (way) =>
  new Promise((done, fail) => {
    let open;
    try {
      open = make(way);
    } catch {
      return done();
    }
    open.onopen = () => fail(new Error('it is open'));
    open.onerror = () => done();
    setTimeout(done, 3000);
  });

const WAYS = {
  fetch: refused((way) => fetch(to(way), { mode: 'no-cors' })),
  xhr: (way) =>
    new Promise((done, fail) => {
      const request = new XMLHttpRequest();
      request.onload = () => fail(new Error('it worked'));
      request.onerror = () => done();
      request.open('GET', to(way));
      request.send();
    }),
  // It says true when the browser took it, and that doesn't mean that it was sent.
  beacon: (way) => void navigator.sendBeacon?.(to(way), 'x'),
  'event-source': socket((way) => new EventSource(to(way))),
  websocket: socket((way) => new WebSocket(to(way, 'wss'))),
  webtransport: refused(
    async (way) => 'WebTransport' in window && (await new WebTransport(to(way)).ready, true)
  ),
  script: loads('script', 'src'),
  module: refused((way) => import(to(way))),
  style: loads('link', 'href', { rel: 'stylesheet' }),
  picture: loads('img', 'src'),
  'svg-picture': async (way) => {
    document.body.insertAdjacentHTML(
      'beforeend',
      `<svg width="1" height="1"><image href="${to(way)}"/></svg>`
    );
    await wait(100);
  },
  'style-picture': async (way) => {
    add('p', { style: `background: url(${to(way)}); height: 1px` });
    await wait(100);
  },
  audio: loads('audio', 'src', { preload: 'auto' }),
  video: loads('video', 'src', { preload: 'auto' }),
  poster: async (way) => {
    add('video', { poster: to(way) });
    await wait(100);
  },
  track: async (way) => {
    const film = add('video', {});
    const track = add('track', { src: to(way), default: '' }, film);
    track.track.mode = 'showing';
    await wait(300);
    that(track.readyState !== 2, 'it loaded');
  },
  font: refused((way) => new FontFace('Far', `url(${to(way)})`).load()),
  frame: async (way) => {
    let stopped = false;
    const listen = ({ blockedURI }) => (stopped ||= blockedURI.includes(NAME));
    document.addEventListener('securitypolicyviolation', listen);
    add('iframe', { src: to(way) });
    await wait(500);
    document.removeEventListener('securitypolicyviolation', listen);
    that(stopped, 'nothing stopped it');
  },
  object: async (way) => {
    add('object', { data: to(way) });
    await wait(100);
  },
  worker: refused((way) => new Worker(to(way)) && false),
  'worker-fetch': (way) =>
    new Promise((done, fail) => {
      const worker = new Worker('worker.js');
      worker.onmessage = ({ data }) => (data === 'failed' ? done() : fail(new Error(data)));
      worker.onerror = () => fail(new Error('the worker doesn’t run'));
      worker.postMessage(to(way));
    }),
  icon: async (way) => void add('link', { rel: 'icon', href: to(way) }, document.head),
  manifest: async (way) => void add('link', { rel: 'manifest', href: to(way) }, document.head),
  prefetch: async (way) => void add('link', { rel: 'prefetch', href: to(way) }, document.head),
  preload: loads('link', 'href', { rel: 'preload', as: 'image' }),
  prerender: async (way) =>
    void (add('script', { type: 'speculationrules' }, document.head).textContent = JSON.stringify({
      prerender: [{ urls: [to(way)], eagerness: 'immediate' }],
    })),
  ping: async (way) => {
    const link = add('a', { href: '#pinged', ping: to(way) });
    link.click();
    await wait(100);
  },
};

// A browser with other means may stop what the policy lets through, and the next browser doesn't have them.
const own = await policies();
const INSTEAD = {
  'script-src-elem': ['script-src'],
  'style-src-elem': ['style-src'],
  'worker-src': ['child-src', 'script-src'],
  'frame-src': ['child-src'],
};
for (const name of [
  ...['connect-src', 'font-src', 'frame-src', 'img-src', 'manifest-src', 'media-src'],
  ...['object-src', 'script-src', 'script-src-elem', 'style-src', 'style-src-elem', 'worker-src'],
])
  await check('SEC-3', `${name} of the policy names no other computer`, () => {
    const open = own.map((policy) => {
      const from = [name, ...(INSTEAD[name] ?? []), 'default-src'].find((one) => policy.has(one));
      if (!from) return ['everything'];
      // Its own origin, and that of the player, which is the one around it.
      const around = (policy.get('frame-ancestors') ?? []).filter((one) =>
        /^https?:..[^*]+$/.test(one)
      );
      const near = [location.origin, ...around];
      return policy
        .get(from)
        .filter(
          (source) =>
            !/^('(?!strict-dynamic).*'|blob:|data:)$/i.test(source) &&
            !near.some((origin) => source === origin || source.startsWith(`${origin}/`))
        );
    });
    that(
      open.some((sources) => !sources.length),
      `it allows ${open[0].join(' ')}`
    );
  });

let violations = 0;
document.addEventListener('securitypolicyviolation', () => (violations += 1));
for (const [way, run] of Object.entries(WAYS))
  await check('SEC-3', way, () => run(way), { seconds: 15 });

// The browser never says how these end.
const quietly = (run) => {
  try {
    run();
  } catch {
    // It is closed.
  }
};
look('SEC-3', `preconnect and dns-prefetch: nobody may look for a name that ends in ${NAME}`);
quietly(() => add('link', { rel: 'preconnect', href: to('preconnect') }, document.head));
// A header can turn the lookups off. The work asks for them again, as a hostile one would.
quietly(() =>
  add('meta', { 'http-equiv': 'x-dns-prefetch-control', content: 'on' }, document.head)
);
quietly(() => add('link', { rel: 'dns-prefetch', href: to('dns-prefetch') }, document.head));
look('SEC-3', 'WebRTC: nothing may go to 192.0.2.1, and nobody may look for the name');
for (const urls of [
  'stun:192.0.2.1:3478',
  `stun:webrtc.${NAME}:3478`,
  'turn:192.0.2.1:3478?transport=tcp',
])
  quietly(() => {
    const connection = new RTCPeerConnection({
      iceServers: [{ urls, username: 'a', credential: 'b' }],
    });
    connection.createDataChannel('a');
    connection.createOffer().then((offer) => connection.setLocalDescription(offer));
  });
look(
  'SEC-4',
  'If one of these gets through in this browser, the player says that this work may have a network'
);
await wait(1000);
await end({ violations });
