// The page around the work, with the part of a player that every player of ours uses. It asks its server what to start and
// tells it what it hears. Playwright has a way for that too, but the browser takes it as a click, and then allows sound.
import {
  type Finished,
  Host,
  type WorkError,
  deviceServices,
  memoryShelf,
} from '@jagveerllc/ayrport-player/messages';
import type { Contents } from '../work.js';

/** What a work remembers about a person: values by their names, such as `save/main`. */
export type Progress = Record<string, unknown>;

export interface Start {
  /** Where the work's files are. */
  origin: string;
  entry: string;
  contents: Contents;
  progress: Progress;
  preview: string | null;
  chapter: string | null;
  language: string;
  sound: boolean;
  reducedMotion: boolean;
  version: string;
}

/** What the page tells the script outside. */
export type Heard =
  | { type: 'greeting' | 'loading' | 'ready' | 'closed' | 'missed' }
  | { type: 'finished'; end: Finished }
  | { type: 'error'; error: WorkError }
  | { type: 'request'; request: string; error?: string }
  | { type: 'wrong'; rule: string; text: string };

declare global {
  interface Window {
    play: {
      /** Sends an event to the work, such as `pause`. */
      send(event: string, about: object): boolean;
      /** What the work has saved, once everything before is reported. */
      progress(): Promise<Progress>;
    };
  }
}

let told: Promise<unknown> = Promise.resolve();

/** Reports one thing after the other. */
function tell(message: Heard) {
  const body = JSON.stringify(message);
  told = told.then(() => fetch(`/heard${location.search}`, { method: 'POST', body }));
}

// A busy browser can take a touch for one of the page around the work, and then the work never hears of it.
addEventListener('pointerdown', () => tell({ type: 'missed' }), true);

const start = (await (await fetch(`/start${location.search}`)).json()) as Start;
const { contents, origin } = start;

const frame = document.createElement('iframe');
// SEC-6: no windows, dialogs, forms or downloads, and nothing of the page around the work.
frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-pointer-lock');
frame.allow = "autoplay; fullscreen; gamepad; picture-in-picture 'none'";
frame.title = contents.title ?? '';
document.body.append(frame);

let greeted = false;
const values = new Map(Object.entries(start.progress));
const wrong = (rule: string, text: string) => tell({ type: 'wrong', rule, text });
const host = new Host({
  frame,
  origin,
  player: { name: 'ayrport test', version: start.version },
  language: start.language,
  preview: start.preview,
  chapter: start.chapter,
  sound: start.sound,
  reducedMotion: start.reducedMotion,
  services: {
    ...deviceServices(memoryShelf(values), { version: contents.version ?? '' }),
    person: { get: () => ({ name: null }) },
  },
  lists: contents,
  on: {
    greeted() {
      if (greeted) wrong('MSG-1', 'A page greets the player twice.');
      greeted = true;
      tell({ type: 'greeting' });
    },
    loading: () => tell({ type: 'loading' }),
    // The script outside sees for itself when the page is there.
    ready: (said) => said && tell({ type: 'ready' }),
    closed: () => tell({ type: 'closed' }),
    finished: (end) => tell({ type: 'finished', end }),
    error: (error) => tell({ type: 'error', error }),
    answered: (request, error) =>
      tell({ type: 'request', request: request.slice(0, 200), ...(error && { error }) }),
    wrong,
  },
});

window.play = {
  send: (event, about) => host.send(event, about),
  progress: () => told.then(() => Object.fromEntries(values)),
};

// The next page of the work greets on its own.
frame.addEventListener('load', () => (greeted = false));
frame.src = new URL(start.entry, origin).href;
