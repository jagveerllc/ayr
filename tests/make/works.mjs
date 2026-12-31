// Works for programs that play a work and say what is wrong with it: a right one, and others that differ from it in one
// thing and break one rule with it while they run.
import { readFileSync } from 'node:fs';
import { page } from './work.mjs';

const player = readFileSync(new URL('players/player.js', import.meta.url));

/** The pieces of the right work. Each of the others replaces some of them. */
const RIGHT = {
  html: '<p>A tone, and two steps.</p>\n<button>Go on</button>',
  style:
    'body { font: 1rem/1.5 sans-serif; margin: 1rem }\nbutton { font: inherit; padding: 0.5rem 1rem }',
  first: '',
  greeting: 'await greet();',
  preview: "const preview = new URLSearchParams(location.search).get('preview');",
  load: `const load = async () => {
  if (!player || preview) return;
  const saved = await player.ask('saves.load', { slot: 'main' });
  revision = saved?.revision ?? null;
  if (saved?.data?.steps > steps) steps = saved.data.steps;
};
await load();`,
  start: '',
  hush: 'const hush = () => (on && !paused ? tone?.resume() : tone?.suspend());',
  click: '',
  save: `if (player && !preview) ({ revision } = await player.ask('saves.save', { slot: 'main', data: { steps }, revision }));`,
  end: "player?.say('finished', { result: 'completed' });",
  ready: "player?.say('ready');",
};

const script = ({ first, greeting, preview, load, start, hush, click, save, end, ready }) =>
  `${first}
import { greet, listen, player, welcome } from './player.js';
const text = document.querySelector('p');
const button = document.querySelector('button');
let [steps, revision, tone, on, paused] = [0, null, null, true, false];
${hush}
const follow = () => ([on, paused] = [welcome?.sound ?? true, welcome?.paused ?? false]);
${greeting}
follow();
${preview}
listen((event, about) => {
  if (event === 'welcome') {
    follow();
    load();
    ${ready}
  }
  if (event === 'pause') paused = true;
  if (event === 'resume') paused = false;
  if (event === 'sound') on = about.on;
  hush();
  if (event === 'closing') player.say('closed');
});
${load}
${start}
button.onclick = async () => {
  ${click}
  if (!tone) {
    tone = new AudioContext();
    const [wave, quiet] = [tone.createOscillator(), tone.createGain()];
    quiet.gain.value = 0.05;
    wave.connect(quiet).connect(tone.destination);
    wave.start();
    hush();
  }
  steps += 1;
  ${save}
  text.textContent = \`\${steps} steps\`;
  if (steps % 2 === 0) {
    tone.close();
    tone = null;
    ${end}
  }
};
button.dataset.ready = '';
${ready}
`
    .replace(/\n(\s*\n)+/g, '\n')
    .trimStart();

/** The files of a work with other pieces, and a second page. */
const made = (id, about, pieces, { files, list, ...more } = {}) => {
  const all = { ...RIGHT, ...pieces };
  const html = `${page(id, about).replace('<title>', `<style>\n${all.style}\n</style>\n<title>`)}${all.html}\n<script type="module" src="index.js"></script>\n`;
  return {
    list: { uses: ['saves'], ...list },
    files: {
      'index.html': html,
      'index.js': script(all),
      'player.js': player,
      'second.html': page(id, 'Another page.'),
      ...files,
    },
    ...more,
  };
};

const open = { open: true };
const goOn = { click: 'Go on' };
const twice = [open, goOn, goOn];
const event = (name, about = {}) => ({ event: name, with: about });
const TRY = {
  id: 'try',
  mode: 'excerpt',
  title: 'A part',
  seconds: 10,
  entry: 'index.html?preview=try',
};
const inPreview = [{ open: true, preview: 'try' }, goOn, goOn];
const far = (name) => `https://${name}.ayr-tests.example/`;
const advice = { advice: true };

// id, the rule, what the work does wrong, the pieces that differ, and more: the change of the file, the steps that show it.
const wrong = [
  [
    'network-fetch',
    'SEC-5',
    'Fetches something from another computer.',
    { start: `fetch('${far('fetch')}').catch(() => {});` },
  ],
  [
    'network-picture',
    'SEC-5',
    'Shows a picture from another computer.',
    { start: `new Image().src = '${far('picture')}a.png';` },
  ],
  [
    'network-socket',
    'SEC-5',
    'Opens a socket to another computer.',
    { start: `try { new WebSocket('${far('socket').replace('https', 'wss')}'); } catch {}` },
  ],
  [
    'network-needed',
    'SEC-5',
    'Can’t go on without another computer.',
    {
      start: `await fetch('${far('needed')}').catch(() => { text.textContent = 'You are offline.'; button.remove(); });`,
    },
  ],
  [
    'player-address',
    'SEC-10',
    'Asks for an address of the player.',
    { start: "fetch('/__ayr/');" },
  ],
  ['cookie', 'RUN-12', 'Leaves a cookie.', { start: "document.cookie = 'steps=1';" }],
  [
    'sound-first',
    'RUN-3',
    'Waits for its sound to start by itself, and shows nothing before.',
    {
      start:
        "button.hidden = true;\nconst early = new AudioContext();\nif (early.state !== 'running') await new Promise((done) => early.addEventListener('statechange', done));\nbutton.hidden = false;",
    },
  ],
  [
    'origin-name',
    'RUN-8',
    'Runs only at an address with the name that it knows.',
    {
      start:
        "if (location.hostname !== 'work.ayr-tests.example') {\n  text.textContent = 'This copy isn’t the original.';\n  button.remove();\n}",
    },
  ],
  [
    'origin-address',
    'RUN-8 SEC-5',
    'Asks for its second page with the name of the address where its maker tried it.',
    { start: "fetch('http://localhost:8080/second.html').catch(() => {});" },
  ],
  [
    'waits-for-a-file',
    'RUN-24',
    'Asks for its second page with a request that stops the first until the answer is there.',
    {
      start:
        "try {\n  const asked = new XMLHttpRequest();\n  asked.open('GET', 'second.html', false);\n  asked.send();\n} catch {}",
    },
  ],
  [
    'frame-only',
    'RUN-9',
    'Runs only in a frame.',
    {
      start:
        "if (window.parent === window) {\n  text.textContent = 'Open me in a player.';\n  button.remove();\n}",
    },
    { steps: [{ page: 'index.html' }] },
  ],
  [
    'frame-never',
    'RUN-9',
    'Doesn’t run in a frame.',
    {
      start:
        "if (window.parent !== window) {\n  text.textContent = 'Open me in a window of my own.';\n  button.remove();\n}",
    },
  ],
  [
    'player-needed',
    'MSG-6 RUN-9',
    'Waits for the welcome of a player without end.',
    {
      greeting:
        'button.hidden = true;\nawait greet();\nif (!welcome) await new Promise(() => {});\nbutton.hidden = false;',
    },
    { steps: [{ page: 'index.html' }] },
  ],
  [
    'saves-in-the-browser',
    'RUN-11',
    'Keeps the steps only in the storage of the browser.',
    {
      load: "const load = () => {\n  steps = Number(localStorage.getItem('steps') ?? 0);\n  text.textContent = `${steps} steps`;\n};\nload();",
      save: "localStorage.setItem('steps', steps);",
    },
    { list: { uses: [] }, steps: twice },
  ],
  [
    'font',
    'RUN-19',
    'Needs a font of the system: its button is a sign that only one font has.',
    {
      style: `${RIGHT.style}\nbutton { font-family: Wingdings }`,
      html: '<p>A tone, and two steps.</p>\n<button aria-label="Go on">è</button>',
    },
    advice,
  ],
  [
    'webgpu',
    'RUN-15',
    'Needs WebGPU, and doesn’t run without it.',
    {
      start:
        "if (!(await navigator.gpu?.requestAdapter())) {\n  text.textContent = 'This needs WebGPU.';\n  button.remove();\n}",
    },
    { ...advice, list: { requires: ['webgpu'], uses: ['saves'] } },
  ],
  [
    'webgl2-unnamed',
    'LIST-11',
    'Draws with WebGL 2 and doesn’t say so in the contents list.',
    {
      html: `${RIGHT.html}\n<canvas width="64" height="64" aria-label="A red square"></canvas>`,
      start:
        "const draw = document.querySelector('canvas').getContext('webgl2');\ndraw?.clearColor(1, 0, 0, 1);\ndraw?.clear(draw.COLOR_BUFFER_BIT);",
    },
  ],
  [
    'wasm-unnamed',
    'LIST-11',
    'Uses WebAssembly and doesn’t say so in the contents list.',
    { start: 'await WebAssembly.instantiate(new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]));' },
  ],
  [
    'service-unnamed',
    'LIST-11',
    'Uses the settings of the player and doesn’t say so in the contents list.',
    { start: "await player?.ask('settings.load');" },
  ],
  [
    'addition-in-uses',
    'VER-8',
    'Can’t do without an addition, and has it in `uses`.',
    {
      start:
        "if (!welcome?.services.includes('example.com:rooms')) {\n  text.textContent = 'This needs rooms.';\n  button.remove();\n}",
    },
    { list: { uses: ['saves', 'example.com:rooms'] } },
  ],
  [
    'flashes',
    'ACC-2',
    'Flashes five times in a second and says that it has no hazards. It begins only after a press, lasts for 1.4 seconds, and is hardly above the thresholds: a gray field of 320 by 240 pixels gets a little lighter. Who is sensitive to flashes leaves this one out.',
    {
      html: `${RIGHT.html}\n<p>“Go on” makes this field flash for 1.4 seconds.</p>\n<div id="flash"></div>`,
      style: `${RIGHT.style}\n@keyframes flash { 50% { background: #c0c0c0 } }\n#flash { width: 320px; height: 240px; background: #a0a0a0 }\n#flash.on { animation: flash 0.2s steps(1) 7 }`,
      click: "document.querySelector('#flash').className = 'on';",
    },
    { steps: [open, goOn] },
  ],
  [
    'hello-twice',
    'MSG-1',
    'Greets the player twice.',
    {
      greeting: "await greet();\nwindow.parent.postMessage({ ayr: 'hello', versions: [1] }, '*');",
    },
  ],
  [
    'hello-with-more',
    'MSG-1',
    'Says more than the greeting before it knows who listens.',
    {
      first:
        "window.parent.postMessage({ ayr: 'hello', versions: [1], title: document.title }, '*');",
      greeting: 'await new Promise((done) => setTimeout(done, 100));',
    },
  ],
  [
    'id-twice',
    'MSG-7',
    'Uses the same `id` for two requests.',
    {
      first:
        'const { postMessage } = MessagePort.prototype;\nMessagePort.prototype.postMessage = function (message) {\n  postMessage.call(this, message.id ? { ...message, id: 1 } : message);\n};',
    },
    { steps: [open, goOn] },
  ],
  [
    'id-text',
    'MSG-7',
    'Sends an `id` that is a text.',
    {
      first:
        'const { postMessage } = MessagePort.prototype;\nMessagePort.prototype.postMessage = function (message) {\n  postMessage.call(this, message);\n  if (message.id === 1) postMessage.call(this, { ...message, id: `1` });\n};',
    },
  ],
  [
    'error-with-text',
    'MSG-24',
    'Tells the player the text of an error, with what a person typed.',
    {
      start:
        "player?.say('error', { kind: 'RangeError', file: 'index.js', line: 1, column: 1, message: 'There is no page “my secret”' });",
    },
  ],
  [
    'goes-back',
    'SEC-24',
    'Goes back in the history on its first page.',
    { start: 'history.back();' },
  ],
  [
    'never-ready',
    'MSG-28',
    'Says how much is loaded and never that it is ready, so that the player shows its sign over the first step.',
    { start: "player?.say('loading', { progress: 1 });", ready: '' },
  ],
  [
    'saved-too-early',
    'MSG-16',
    'Says that something is saved before the player has answered.',
    { save: `text.textContent = 'Saved.';\n  ${RIGHT.save}` },
    { ...advice, steps: [open, goOn] },
  ],
  [
    'sound-after-pause',
    'MSG-23',
    'Goes on with its tone after `pause`.',
    { hush: 'const hush = () => (on ? tone?.resume() : tone?.suspend());' },
    { steps: [open, goOn, event('pause')] },
  ],
  [
    'sound-while-off',
    'MSG-23',
    'Goes on with its tone when the person turns the sound off.',
    { hush: 'const hush = () => (!paused ? tone?.resume() : tone?.suspend());' },
    { steps: [open, goOn, event('sound', { on: false })] },
  ],
  [
    'sound-off-at-the-start',
    'MSG-23',
    'Sounds although the welcome says that the sound is off.',
    { greeting: 'await greet();\nif (welcome) welcome.sound = true;' },
    { steps: [{ ...open, sound: false }, goOn] },
  ],
  [
    'closing-ignored',
    'MSG-23',
    'Never says `closed` after `closing`.',
    {
      first:
        "const { postMessage } = MessagePort.prototype;\nMessagePort.prototype.postMessage = function (message) {\n  if (message.event !== 'closed') postMessage.call(this, message);\n};",
    },
    { ...advice, steps: [open, goOn, event('closing')] },
  ],
  [
    'never-finished',
    'MSG-25',
    'Comes to its end and never says so.',
    { end: '' },
    { ...advice, steps: twice },
  ],
  [
    'preview-never-finished',
    'MSG-25 PRE-6',
    'Has a preview that comes to its end and never says so.',
    { end: "if (!preview) player?.say('finished', { result: 'completed' });" },
    { list: { previews: [TRY] }, steps: inPreview },
  ],
  [
    'preview-with-a-menu',
    'PRE-2',
    'Has a preview that begins with a menu.',
    {
      start:
        "if (preview) {\n  document.body.insertAdjacentHTML('beforeend', '<div id=\"menu\"><button>Play</button><button>Settings</button><button>About</button></div>');\n  button.hidden = true;\n  document.querySelector('#menu button').onclick = () => {\n    document.querySelector('#menu').remove();\n    button.hidden = false;\n  };\n}",
    },
    { list: { previews: [TRY] }, steps: [{ open: true, preview: 'try' }] },
  ],
  [
    'preview-by-the-welcome',
    'PRE-2',
    'Knows only from the player that it is a preview. As a page of its own, it is the whole work.',
    {
      preview:
        'const preview = welcome?.preview ?? null;\ntext.textContent = preview ? `The preview ${preview}.` : `The whole work.`;',
    },
    { list: { previews: [TRY] }, steps: [{ page: 'index.html?preview=try' }] },
  ],
  [
    'excerpt-won',
    'PRE-6',
    'Has an excerpt that is won.',
    { end: "player?.say('finished', { result: preview ? 'won' : 'completed' });" },
    { list: { previews: [TRY] }, steps: inPreview },
  ],
  [
    'challenge-completed',
    'PRE-6',
    'Has a challenge that is neither won nor lost.',
    {},
    {
      list: { previews: [{ ...TRY, mode: 'challenge', objective: 'Take two steps.' }] },
      steps: inPreview,
    },
  ],
  ['eval', 'SEC-25', 'Makes code from text.', { start: "try { eval('1 + 1'); } catch {}" }, advice],
  ['dialog', 'SEC-25', 'Shows a dialog of the browser.', { start: "alert('Hello');" }, advice],
  [
    'window',
    'SEC-25',
    'Opens a window.',
    { click: "open('second.html');" },
    { ...advice, steps: [open, goOn] },
  ],
  [
    'download',
    'SEC-25',
    'Saves a file on the person’s device.',
    {
      click:
        "Object.assign(document.createElement('a'), { href: 'index.js', download: 'steps.txt' }).click();",
    },
    { ...advice, steps: [open, goOn] },
  ],
  [
    'form',
    'SEC-25',
    'Sends a form.',
    {
      start:
        "const form = document.body.appendChild(Object.assign(document.createElement('form'), { action: 'second.html', target: 'nowhere' }));\nform.submit();",
    },
    advice,
  ],
  [
    'service-worker',
    'SEC-25',
    'Registers a service worker.',
    { start: "navigator.serviceWorker?.register('player.js').catch(() => {});" },
    advice,
  ],
  [
    'shared-worker',
    'SEC-25',
    'Starts a shared worker.',
    { start: "try { new SharedWorker('player.js'); } catch {}" },
    advice,
  ],
  [
    'worker-from-text',
    'SEC-25',
    'Starts a worker from a text.',
    {
      start:
        "try { new Worker(URL.createObjectURL(new Blob(['1'], { type: 'text/javascript' }))); } catch {}",
    },
    advice,
  ],
  [
    'foreign-frame',
    'SEC-5 SEC-25',
    'Shows a page from another computer in a frame.',
    {
      start: `document.body.append(Object.assign(document.createElement('iframe'), { src: '${far('frame')}' }));`,
    },
  ],
  [
    'camera',
    'SEC-25',
    'Asks for the camera.',
    { start: 'navigator.mediaDevices?.getUserMedia({ video: true }).catch(() => {});' },
    advice,
  ],
  [
    'picture-without-words',
    'ACC-10',
    'Shows a picture that matters without words for it.',
    { html: `${RIGHT.html}\n<img src="media/cover.png" width="64" height="64">` },
    advice,
  ],
  [
    'mouse-only',
    'ACC-10',
    'Has a button that the keyboard doesn’t reach.',
    {
      html: '<p>A tone, and two steps.</p>\n<div id="button">Go on</div>',
      style: `${RIGHT.style}\n#button { cursor: pointer; display: inline-block; padding: 0.5rem 1rem; border: 1px solid }`,
      start: 'button.remove();',
      first:
        "const div = document.querySelector('#button');\ndiv.after(document.createElement('button'));\ndiv.onclick = () => document.querySelector('button')?.click() ?? button.onclick();",
    },
    advice,
  ],
  [
    'keyboard-caught',
    'ACC-10',
    'Catches the keyboard for good.',
    {
      start:
        "button.focus();\naddEventListener('keydown', (event) => event.key === 'Tab' && event.preventDefault());",
    },
    advice,
  ],
  [
    'motion-ignored',
    'ACC-10',
    'Moves although the person wants less motion, and can’t be stopped.',
    {
      html: `${RIGHT.html}\n<div id="moves"></div>`,
      style: `${RIGHT.style}\n@keyframes move { to { transform: translateX(200px) } }\n#moves { width: 24px; height: 24px; margin: 1rem 0; background: teal; animation: move 2s infinite alternate }`,
    },
    { ...advice, steps: [{ ...open, reducedMotion: true }] },
  ],
  [
    'too-wide',
    'ACC-10',
    'Doesn’t fit a frame that is 320 pixels wide.',
    { style: `${RIGHT.style}\nbody { width: 600px }\nbutton { margin-left: 500px }` },
    { ...advice, steps: [{ ...open, width: 320 }] },
  ],
  [
    'colour-only',
    'ACC-10',
    'Says only with a colour which of two buttons goes on.',
    {
      html: '<p>Press the right one.</p>\n<button aria-label="A button" style="background: green">●</button> <button aria-label="A button" style="background: red">●</button>',
    },
    advice,
  ],
];

export const works = [
  {
    id: 'right',
    rules: [],
    about: 'Breaks no rule. The others are this work with one thing changed.',
    right: true,
    steps: twice,
    change: made(
      'right',
      'Breaks no rule. The others are this work with one thing changed.',
      {},
      { list: { previews: [TRY] } }
    ),
  },
  ...wrong.map(([id, rule, about, pieces, { advice: soft, steps = [open], ...change } = {}]) => ({
    id,
    rules: rule.split(' '),
    about,
    right: false,
    ...(soft && { advice: true }),
    steps,
    change: made(id, about, pieces, change),
  })),
];
