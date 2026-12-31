// Starts a Godot game in its page, and is the way between its scripts and the player. Its other half is ayrport.gd.
import { connect } from './ayrport.js';

/** A phone can have more pixels for each point of its screen. They cost a game its speed, and hardly anybody sees them. */
const SHARP_ENOUGH = 2;
/** The slot with the files of user://. */
const SLOT = 'game';
/** How much of the loading is the download. The rest is for games that load on by themselves. */
const DOWNLOAD = 0.9;

const settings = JSON.parse(document.querySelector('#settings').textContent);
const address = new URLSearchParams(location.search);
const preview = address.get('preview');
const [canvas, progress, message, dialog] = ['canvas', 'progress', '#message', 'dialog'].map(
  (name) => document.querySelector(name)
);

// The page counts as loaded only with this script, and by then the player has heard that more is to come.
const script = document.createElement('script');
script.src = 'index.js';
const scriptLoaded = new Promise((done, fail) => {
  script.onload = done;
  script.onerror = () => fail(new Error('index.js is missing.'));
});
document.head.append(script);

/** Calls ayrport.gd, once the game listens. */
let tell = () => {};

/**
 * The time of the engine. While it stands still, the engine draws nothing and counts nothing, so every timer, animation and
 * movement of the game goes on where it was, and no script of the game has to do anything for it.
 */
const time = (() => {
  const now = performance.now.bind(performance);
  const draw = requestAnimationFrame.bind(window);
  const waiting = [];
  let lost = 0;
  let since = null;
  performance.now = () => (since ?? now()) - lost;
  const next = (step) =>
    draw(() => (since === null ? step(performance.now()) : void waiting.push(step)));
  window.requestAnimationFrame = next;
  return {
    stop: () => (since ??= now()),
    go() {
      if (since === null) return;
      lost += now() - since;
      since = null;
      waiting.splice(0).forEach(next);
    },
  };
})();

/**
 * All that sounds in the game goes through one volume, and stops with the time. A browser can say no, as before the first tap
 * or when the game just closed its sound. Nobody has to hear about that: it is tried again with every tap.
 */
const sound = (() => {
  const all = new Map();
  let newest = null;
  let [on, running] = [true, true];
  const set = (context, volume) => {
    volume.gain.value = on ? 1 : 0;
    return running ? context.resume() : context.suspend();
  };
  const { AudioContext, AudioWorkletNode } = window;
  if (AudioWorkletNode) {
    // The engine makes one as soon as its sound is loaded. When the game ended before, the engine has no context for it any
    // more, and would wait for its own end for ever.
    let isLate = false;
    window.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(context, ...more) {
        super(context ?? newest, ...more);
        isLate = !context;
      }
    };
    // What the engine does with it next fails too, and that does no harm. The player needn't hear of it.
    addEventListener('unhandledrejection', (event) => {
      if (!isLate) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    });
  }
  if (AudioContext)
    window.AudioContext = class extends AudioContext {
      constructor(options) {
        super(options);
        const volume = new GainNode(this);
        volume.connect(super.destination);
        all.set(this, volume);
        newest = this;
        void set(this, volume);
      }
      get destination() {
        return all.get(this) ?? super.destination;
      }
      // The engine does this at every key and tap, also in a pause.
      async resume() {
        if (running) await super.resume().catch(() => {});
      }
      async suspend() {
        await super.suspend().catch(() => {});
      }
      close() {
        all.delete(this);
        return super.close();
      }
    };
  return (state) => {
    [on, running] = [state.on, state.running];
    return Promise.all([...all].map(([context, volume]) => set(context, volume)));
  };
})();

if (!settings.sharp && matchMedia('(pointer: coarse)').matches) {
  const { get } = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
  Object.defineProperty(window, 'devicePixelRatio', {
    configurable: true,
    get: () => Math.min(get.call(window), SHARP_ENOUGH),
  });
}

// Godot asks whether a service worker of its own has something new. A work has none, and a page from a disk can't be asked.
if (window.ServiceWorkerContainer)
  ServiceWorkerContainer.prototype.getRegistration = () => Promise.resolve();

// The player gives the focus to the page, for example after its menu, and Godot hears keys only on the canvas.
addEventListener('focus', () => {
  if (document.activeElement === document.body && !dialog.open) canvas.focus();
});

/** Whether the person did something since this page is here. The browser's own answer also counts what they did before. */
let isUsed = false;
for (const type of ['keydown', 'pointerdown', 'gamepadconnected'])
  addEventListener(type, ({ isTrusted }) => (isUsed ||= isTrusted), true);

// Godot takes every key. These lead from the game back to the player and the browser, for a person without a mouse.
const leadsOut = ({ key, shiftKey, ctrlKey, metaKey }) =>
  (key === 'Tab' && shiftKey) || key === 'F6' || (/^l$/i.test(key) && (ctrlKey || metaKey));
for (const type of ['keydown', 'keyup'])
  addEventListener(type, (event) => leadsOut(event) && event.stopImmediatePropagation(), true);

// WebKit lets the canvas have the focus only when the person has pressed something in here. So the first key is given on to it.
addEventListener(
  'keydown',
  (event) => {
    if (!event.isTrusted || document.activeElement !== document.body || dialog.open) return;
    canvas.focus();
    event.stopImmediatePropagation();
    if (!canvas.dispatchEvent(new KeyboardEvent('keydown', event))) event.preventDefault();
  },
  true
);

// Without the focus the game doesn't hear when a key is let go, and would go on as if somebody held it.
const held = new Map();
canvas.addEventListener('keydown', ({ code, key }) => held.set(code, key));
canvas.addEventListener('keyup', ({ code }) => held.delete(code));
canvas.addEventListener('blur', () => {
  for (const [code, key] of [...held])
    canvas.dispatchEvent(new KeyboardEvent('keyup', { code, key }));
});

const player = await connect({ preview });

// --- Pause and sound ---

/** Why the game stands still: the player says so, or the page asks something. */
const stops = new Set();
function stop(reason, isStopped) {
  const before = stops.size;
  if (isStopped) stops.add(reason);
  else stops.delete(reason);
  if (!before && stops.size) {
    // The game still hears about it, and what it wrote is saved.
    tell('paused');
    time.stop();
  } else if (before && !stops.size) {
    time.go();
    tell('resumed');
  }
}
player.follow((state) => {
  stop('player', state.paused);
  return sound({ on: state.sound, running: !stops.size });
});
player.on('closing', () => tell('closing'));

// --- What the game keeps ---

/** The files of user:// as they are in a save: a text as it is, and anything else in Base64. */
function contentOf(kept) {
  if (typeof kept === 'string') return new TextEncoder().encode(kept);
  return Uint8Array.from(atob(kept.base64), (letter) => letter.charCodeAt(0));
}

/** What the player has. A game that can't have it begins without, and the player keeps what it has until somebody chose. */
async function load() {
  if (!player.has('saves')) return {};
  const save = await player.saves.load(SLOT).catch(() => null);
  const files = save?.data?.files ?? {};
  try {
    return Object.fromEntries(
      Object.entries(files).map(([name, kept]) => [name, [kept, contentOf(kept)]])
    );
  } catch {
    return {};
  }
}

let newest = null;
/** Set while it isn't clear which progress goes on. Until then nothing may replace what somebody else saved. */
let settle = null;

function save(files) {
  newest = { files };
  if (settle) return Promise.resolve();
  return player.saves.save(SLOT, newest).then(
    () => tell('saved'),
    ({ code }) => (code === 'conflict' ? choose() : tell('not saved', code))
  );
}

/** Somebody saved into the slot since this game was loaded. The game can put both together, or the person chooses one. */
async function choose() {
  const answer = new Promise((done) => (settle = done));
  const there = await player.saves.load(SLOT).catch(() => null);
  if (there && JSON.stringify(there.data) !== JSON.stringify(newest)) {
    tell('other', JSON.stringify(there.data?.files ?? {}));
    if (!(await answer) && (await ask(there.savedAt)) === 'there') return location.reload();
  }
  settle = null;
  await save(newest.files);
}

async function ask(savedAt) {
  stop('question', true);
  void sound({ on: player.sound, running: false });
  const when = new Date(savedAt).toLocaleString(player.language, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  dialog.querySelector('span').textContent = ` (${when})`;
  dialog.returnValue = '';
  dialog.showModal();
  // Not on a button, so that a key for the game chooses nothing.
  dialog.querySelector('p').focus();
  await new Promise((done) => dialog.addEventListener('close', done, { once: true }));
  stop('question', false);
  void sound({ on: player.sound, running: !stops.size });
  canvas.focus();
  return dialog.returnValue;
}

// --- The game ---

function say(text, canRestart = false) {
  progress.hidden = true;
  message.hidden = false;
  message.querySelector('span').textContent = text;
  message.querySelector('button').hidden = !canRestart;
  player.ready();
}
message.querySelector('button').addEventListener('click', () => location.reload());
// Not a form: outside of a player, a page around the game may not let it have one, not even to close a dialog.
for (const button of dialog.querySelectorAll('button'))
  button.addEventListener('click', () => dialog.close(button.value));

addEventListener('error', ({ error }) => {
  if (error instanceof WebAssembly.RuntimeError)
    say('The game stopped because of a mistake in it.', true);
});

/** Set when the first scene is there. */
let hasBegun = false;

function loading(part) {
  // The engine tells its last progress only after the first picture, and by then the game may be further.
  if (part < progress.value) return;
  progress.value = part;
  player.loading(part);
}

async function start() {
  loading(0);
  await scriptLoaded;
  const { Engine } = window;
  const missing = Engine.getMissingFeatures({ threads: false });
  if (missing.length) {
    console.error(missing.join('\n'));
    return say("This browser can't show the game. It needs WebGL 2 and a graphics card.");
  }
  const engine = new Engine({
    canvas,
    executable: 'index',
    args: ['--main-pack', 'index.pck'],
    locale: player.language,
    canvasResizePolicy: 2,
    focusCanvas: true,
    experimentalVK: settings.keyboard,
    fileSizes: { 'index.wasm': settings.engine, 'index.pck': settings.game },
    // The browser forgets what a work stores. The player doesn't.
    persistentPaths: [],
    onProgress: (now, all) => loading((DOWNLOAD * now) / (all || Infinity)),
    onExit: (code) => {
      if (code) say('The game stopped because of a mistake in it.', true);
      // It would end again and again.
      else if (!hasBegun) say("The game can't start.", true);
      else
        void closing.then(() => {
          // Who leaves the game by its own menu comes back to its beginning. A game that ends by itself would do so for ever.
          if (isUsed) location.reload();
          else say('The game has ended.', true);
        });
    },
  });
  try {
    // The engine alone would never say that its own download failed.
    await Promise.all([
      Engine.load('index', settings.engine),
      engine.init('index'),
      engine.preloadFile('index.pck'),
    ]);
  } catch (error) {
    console.error(error);
    return say("The game can't be loaded.", true);
  }
  const files = await load();
  for (const [name, [, bytes]] of Object.entries(files))
    engine.copyToFS(`${settings.folder}/${name}`, bytes);
  expose(files);
  await engine.start();
}

let closing = Promise.resolve();

/** What ayrport.gd calls. */
function expose(files) {
  window.ayrportGodot = {
    state: JSON.stringify({
      preview: preview ?? '',
      chapter: player.chapter ?? address.get('chapter') ?? '',
      reduced_motion: player.reducedMotion,
      has_player: player.welcome !== null,
      files: Object.fromEntries(Object.entries(files).map(([name, [kept]]) => [name, kept])),
    }),
    listen: (listener) => (tell = listener),
    ask: (id, request, about) =>
      void player.request(request, JSON.parse(about)).then(
        (value) => tell('answer', id, JSON.stringify({ ok: true, value })),
        ({ code = 'failed', message = '' }) =>
          tell('answer', id, JSON.stringify({ ok: false, code, message }))
      ),
    save: (files) => void (closing = save(JSON.parse(files))),
    settle: (isMerged) => settle?.(isMerged),
    loading(part) {
      if (part < 1) return loading(DOWNLOAD + part * (1 - DOWNLOAD));
      hasBegun = true;
      progress.hidden = true;
      player.ready();
    },
    finish: (result, details) => player.finished(result, JSON.parse(details)),
  };
}

await start();
