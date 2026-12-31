// The page around the work: the part of a player that runs in the browser. It asks its server what to start and tells it
// what it hears. Playwright has a way for that too, but the browser takes it as a click, and then allows sound.
import type { Contents } from '../work.js';
import { type Progress, createServices, isObject } from './services.js';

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
  | { type: 'greeting' }
  | { type: 'event'; event: string; with: unknown }
  | { type: 'request'; request: string; error?: string }
  | { type: 'missed' }
  | { type: 'wrong'; rule: string; text: string };

export interface Host {
  /** Sends an event to the work, such as `pause`. */
  send(event: string, given: object): boolean;
  /** What the work has saved, once everything before is reported. */
  progress(): Promise<Progress>;
}

declare global {
  interface Window {
    host: Host;
  }
}

/** The versions of the messages that this player knows. */
const VERSIONS = [1];
const MOST_MESSAGE = 1_200_000;
const MOST_DETAILS = 4096;
const RESULTS = ['won', 'lost', 'completed'];
const ERROR_MEMBERS = ['kind', 'file', 'line', 'column'];

let port: MessagePort | null = null;
let progress: Progress;

let told: Promise<unknown> = Promise.resolve();

/** Reports one thing after the other. */
function tell(message: Heard) {
  const body = JSON.stringify(message);
  told = told.then(() => fetch(`/heard${location.search}`, { method: 'POST', body }));
}

const wrong = (rule: string, text: string) => tell({ type: 'wrong', rule, text });

// A busy browser can take a touch for one of the page around the work, and then the work never hears of it.
addEventListener('pointerdown', () => tell({ type: 'missed' }), true);

/** A value as JSON, or `null` when it has something that JSON hasn't. A work can send anything. */
function json(value: unknown): string | null {
  try {
    return JSON.stringify(value) ?? null;
  } catch {
    return null;
  }
}

const short = (value: unknown) => (json(value) ?? String(value)).slice(0, 200);

function start(given: Start) {
  progress = given.progress;
  const services = createServices(given.contents, progress, { preview: given.preview !== null });
  let { chapter } = given;
  let greeted = false;
  const frame = document.createElement('iframe');
  // SEC-6: no windows, dialogs, forms or downloads, and nothing of the page around the work.
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-pointer-lock');
  frame.allow = "autoplay; fullscreen; gamepad; picture-in-picture 'none'";
  frame.title = given.contents.title ?? '';

  addEventListener('message', ({ source, origin, data }) => {
    if (source !== frame.contentWindow || origin !== given.origin) return;
    if (!isObject(data) || data['ayr'] !== 'hello') return;
    const { versions } = data;
    if (!Array.isArray(versions) || Object.keys(data).length !== 2)
      wrong('MSG-1', `The greeting is ${short(data)}.`);
    if (!Array.isArray(versions)) return;
    if (greeted) wrong('MSG-1', 'A page greets the player twice.');
    greeted = true;
    tell({ type: 'greeting' });
    const player = { name: 'ayrport test', version: given.version };
    port?.close();
    port = null;
    const version = VERSIONS.findLast((known) => versions.includes(known));
    if (!version) {
      wrong('MSG-1', `The work and this player have no version of the messages in common.`);
      return frame.contentWindow!.postMessage(
        { ayr: 'welcome', version: null, player },
        given.origin
      );
    }
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = (event) => received(channel.port1, event.data);
    const welcome = {
      ayr: 'welcome',
      version,
      player,
      language: given.language,
      preview: given.preview,
      chapter,
      paused: false,
      sound: given.sound,
      reducedMotion: given.reducedMotion,
      services: services.names,
    };
    // Only the first page starts at the chapter.
    chapter = null;
    frame.contentWindow!.postMessage(welcome, given.origin, [channel.port2]);
  });

  const used = new WeakMap<MessagePort, Set<number>>();

  function received(from: MessagePort, message: unknown) {
    const text = json(message);
    if (!isObject(message)) return wrong('MSG-9', `A message is ${short(message)}.`);
    if (typeof message['event'] === 'string')
      return text === null
        ? wrong('MSG-9', `${short(message['event'])} has something that isn't JSON.`)
        : happened(message['event'], message['with']);
    const { id, request } = message;
    if (!Number.isSafeInteger(id) || (id as number) < 0)
      return wrong('MSG-7', `A request has the id ${short(id)}.`);
    if (new Blob([text ?? '']).size > MOST_MESSAGE)
      return from.postMessage({ id, error: { code: 'too-large', message: 'That is too long.' } });
    const ids = used.get(from) ?? new Set();
    used.set(from, ids);
    if (ids.has(id as number)) wrong('MSG-7', `The id ${short(id)} is used twice.`);
    ids.add(id as number);
    if (typeof request !== 'string') {
      wrong('MSG-9', `A message is ${short(message)}.`);
      return from.postMessage({ id, error: { code: 'invalid', message: 'request is missing.' } });
    }
    // Without JSON there is a loop in it, or a number that is too large.
    const answer = services.answer(request, text === null ? null : message['with']);
    from.postMessage({ id, ...answer });
    const error = 'error' in answer ? (answer.error as { code: string }).code : undefined;
    tell({ type: 'request', request: request.slice(0, 200), ...(error && { error }) });
  }

  document.body.append(frame);
  frame.src = new URL(given.entry, given.origin).href;
  frame.addEventListener('load', () => frame.focus(), { once: true });
  // The next page of the work greets on its own.
  frame.addEventListener('load', () => (greeted = false));
}

function happened(event: string, given: unknown) {
  const values = isObject(given) ? given : {};
  if (event === 'finished') {
    // Nobody knows what an unknown result means, so it isn't an end.
    if (!RESULTS.includes(values['result'] as string))
      return wrong('MSG-25', `finished has the result ${short(values['result'])}.`);
    if (new Blob([json(values['details']) ?? '']).size > MOST_DETAILS)
      wrong('MSG-25', 'The details of finished have more than 4 KiB.');
  }
  if (event === 'error') {
    const more = Object.keys(values).filter((name) => !ERROR_MEMBERS.includes(name));
    if (more.length) wrong('MSG-24', `An error is sent with ${more.join(', ').slice(0, 200)}.`);
  }
  tell({ type: 'event', event: event.slice(0, 200), with: values });
}

window.host = {
  send(event, given) {
    port?.postMessage({ event, with: given });
    return port !== null;
  },
  progress: () => told.then(() => progress),
};

start(await (await fetch(`/start${location.search}`)).json());
