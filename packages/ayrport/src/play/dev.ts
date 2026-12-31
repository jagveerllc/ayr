// The page of `ayrport dev`: a work with what a player has around it, for the person who makes the work.
import {
  Host,
  type Shelf,
  deviceServices,
  memoryShelf,
  openShelves,
} from '@jagveerllc/ayrport-player/messages';
import { ALLOW, SANDBOX } from '@jagveerllc/ayrport-player/serving';
import type { Contents } from '../work.js';

/** One way into the work: all of it, a chapter or a preview. */
export interface Way {
  name: string;
  origin: string;
  entry: string;
  preview: string | null;
  chapter: string | null;
}

export interface Draft {
  /** What the progress of this work is kept under. */
  key: string;
  contents: Contents;
  ways: Way[];
  problems: string[];
}

/** What the command says: the folder has changed, or something for the person to read. */
type Told = { changed: true } | { says: string };

const SCREENS: [string, number?, number?][] = [
  ['This window'],
  ['Phone, 390 × 780', 390, 780],
  ['Small phone, 320 × 568', 320, 568],
  ['Phone sideways, 780 × 360', 780, 360],
  ['Computer, 1280 × 720', 1280, 720],
];

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const way = find<HTMLSelectElement>('way');
const screen = find<HTMLSelectElement>('screen');
const stage = document.querySelector('main')!;
const isPressed = (id: string) => find(id).ariaPressed === 'true';

const shelves = await openShelves('ayrport-dev').catch(() => null);
const memory = memoryShelf();
let draft: Draft;
let host: Host | null = null;
let starts = 0;

const shelf = (): Shelf => shelves?.shelf(draft.key) ?? memory;

function write(text: string) {
  const entry = document.createElement('li');
  entry.textContent = `${new Date().toLocaleTimeString()} ${text}`;
  find('log').prepend(entry);
  while (find('log').children.length > 200) find('log').lastChild!.remove();
}

/** Reads what the folder has now. */
async function read() {
  draft = (await (await fetch(`/start${location.search}`)).json()) as Draft;
  const { contents, ways, problems } = draft;
  document.querySelector('h1')!.textContent = contents.title ?? 'A work without a title';
  document.title = `${contents.title ?? ''} (ayrport dev)`;
  const chosen = way.selectedOptions[0]?.text;
  way.replaceChildren(...ways.map(({ name }) => new Option(name, '', false, name === chosen)));
  find('problems').replaceChildren(
    ...(problems.length ? problems : ['Nothing. It can be packed.']).map((text) => {
      const entry = document.createElement('li');
      entry.textContent = text;
      return entry;
    })
  );
}

/** Starts the work from the beginning, with what it has saved. */
async function start() {
  const turn = ++starts;
  await host?.close();
  if (turn !== starts) return;
  const { origin, entry, preview, chapter, name } = draft.ways[way.selectedIndex]!;
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', SANDBOX);
  frame.allow = ALLOW;
  frame.title = draft.contents.title ?? 'The work';
  stage.replaceChildren(frame);
  host = new Host({
    frame,
    origin,
    player: { name: 'ayrport dev', version: '1' },
    language: navigator.language,
    preview,
    chapter,
    sound: !isPressed('silent'),
    paused: isPressed('pause'),
    reducedMotion: isPressed('still') || matchMedia('(prefers-reduced-motion: reduce)').matches,
    services: {
      ...deviceServices(shelf(), { version: draft.contents.version ?? '' }),
      person: { get: () => ({ name: null }) },
    },
    lists: draft.contents,
    on: {
      loading: (progress) => write(`The work loads: ${Math.round(progress * 100)} %.`),
      // A page that never greets, or greets late, is there all the same.
      ready: (said) => write(said ? `${name} is ready.` : `${name} has loaded.`),
      finished: ({ result }) => write(`The work is finished: ${result}.`),
      unlocked: (id) => write(`The achievement ${id} is unlocked.`),
      answered: (request, error) => write(error ? `${request}: ${error}` : request),
      error: ({ kind, file, line }) =>
        write(`A script failed: ${kind} in ${file}:${line}. The browser’s console says more.`),
      wrong: (rule, text) => write(`${text} [${rule}]`),
    },
  });
  frame.addEventListener('load', () => document.hasFocus() && frame.focus());
  frame.src = new URL(entry, origin).href;
}

function press(id: string, act: () => unknown) {
  find(id).addEventListener('click', act);
}

function toggle(id: string, act: (on: boolean) => unknown) {
  press(id, () => {
    const on = !isPressed(id);
    find(id).ariaPressed = String(on);
    act(on);
  });
}

press('again', start);
press('forget', async () => {
  await shelf().use(async (values) => {
    for (const name of await values.names('')) values.delete(name);
  });
  write('Everything that the work had saved is gone.');
  await start();
});
toggle('pause', (on) => (on ? host?.pause() : host?.resume()));
toggle('silent', (on) => host && (host.sound = !on));
toggle('still', start);
way.addEventListener('change', start);
screen.append(...SCREENS.map(([name]) => new Option(name)));
screen.addEventListener('change', () => {
  const [, width, height] = SCREENS[screen.selectedIndex]!;
  stage.style.setProperty('--width', width ? `${width}px` : '100%');
  stage.style.setProperty('--height', height ? `${height}px` : '100%');
});

await read();
await start();

const events = new EventSource(`/events${location.search}`);
events.onmessage = async ({ data }) => {
  const told = JSON.parse(data) as Told;
  if ('says' in told) return write(told.says);
  await read();
  await start();
};
events.onerror = () => write('ayrport dev has ended, or can’t be reached.');
