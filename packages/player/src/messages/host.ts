// The player's side of the messages (spec/messages.md): greets the pages of one work, answers what they ask, one after
// the other, and tells the page around the frame what they say. A work is a stranger's code and can send anything.
import {
  type Additions,
  type Lists,
  MOST,
  RESULTS,
  type Result,
  type Services,
  VERSIONS,
  type Values,
  type Welcome,
  bytesOf,
  createAnswers,
  failed,
  inTurn,
  isJson,
  isObject,
  toJson,
} from '@jagveerllc/ayrport-sdk/messages';

/** How long a work has to say that everything is saved (MSG-22). */
const PATIENCE = 2000;
/** How long a page that has greeted has for its first word after it has loaded (RUN-20). */
const FIRST_WORD = 1000;

/** A script of the work failed. */
export interface WorkError {
  kind: string;
  file: string;
  line: number;
  column: number;
}

export interface Finished {
  result: Result;
  details?: unknown;
}

/** What the page around the work hears. */
export interface Heard {
  /** The work loads: this much, from 0 to 1. The person sees that it does until `ready`. */
  loading?(progress: number): void;
  /**
   * The person can begin. `said` is `false` when the work said nothing about it and its first page is there (RUN-20). It
   * can still say `loading` after that, and then `ready`.
   */
  ready?(said: boolean): void;
  /** Everything is saved, and the work can go. */
  closed?(): void;
  finished?(end: Finished): void;
  error?(error: WorkError): void;
  /** An achievement was unlocked, for the first time (MSG-20). */
  unlocked?(id: string): void;
  /** An event of an addition, such as `example.com:rooms.leave`. */
  event?(name: string, about: unknown): void;
  /** A page of the work has greeted the player, also one that knows no version in common. */
  greeted?(): void;
  /** A request was answered, with an error or without. */
  answered?(request: string, error?: string): void;
  /** The work does something that the specification forbids. For tests and editors. */
  wrong?(rule: string, text: string): void;
}

export interface HostOptions {
  /** The frame of the work. The host has to be there before the frame gets its address (MSG-2). */
  frame: HTMLIFrameElement;
  /** The origin of the work. */
  origin: string;
  /** The name and version of the player. */
  player: { name: string; version: string };
  /** What the person reads, by BCP 47. */
  language: string;
  preview?: string | null;
  /** The chapter to start at. Only the first page hears of it. */
  chapter?: string | null;
  sound?: boolean;
  /** Whether something covers the work at the start. */
  paused?: boolean;
  reducedMotion?: boolean;
  services?: Services;
  additions?: Additions;
  /** The contents list. The host needs its boards, its achievements, and whether it has `background-sound`. */
  lists?: Lists & {
    uses?: readonly string[] | undefined;
    requires?: readonly string[] | undefined;
  };
  on?: Heard;
}

/** One way to a page of the work. */
interface Channel {
  port: MessagePort;
  /** The requests without an answer. */
  open: Set<number>;
  /** All ids there were, only for somebody who wants to hear what is wrong: a work can use any number of them. */
  used: Set<number> | null;
}

export class Host {
  readonly #options: HostOptions;
  readonly #on: Heard;
  readonly #answers: ReturnType<typeof createAnswers>;
  readonly #document: Document;
  readonly #window: Window;
  readonly #ended = new AbortController();
  /** Whether the work goes on while the browser hides the page (MSG-30). */
  readonly #hasBackgroundSound: boolean;
  /** One line for each service: they have nothing to do with each other (MSG-26). */
  readonly #lines = new Map<string, ReturnType<typeof inTurn>>();
  readonly #running = new Set<Promise<void>>();
  #channel: Channel | null = null;
  #chapter: string | null;
  #sound: boolean;
  #covered: boolean;
  #paused: boolean;
  /** Whether the first page is there or has said something. */
  #loaded = false;
  #silent: ReturnType<typeof setTimeout> | undefined;
  #closing: Promise<void> | null = null;
  #closed: (() => void) | null = null;

  constructor(options: HostOptions) {
    const { frame, services = {}, additions = {}, lists = {}, preview } = options;
    this.#options = options;
    this.#on = options.on ?? {};
    this.#answers = createAnswers(services, { additions, lists, preview: Boolean(preview) });
    this.#document = frame.ownerDocument;
    this.#window = this.#document.defaultView!;
    this.#hasBackgroundSound =
      !preview && [lists.uses, lists.requires].some((all) => all?.includes('background-sound'));
    this.#chapter = options.chapter ?? null;
    this.#sound = options.sound ?? true;
    this.#covered = options.paused ?? false;
    this.#paused = this.#isPaused();
    const { signal } = this.#ended;
    this.#window.addEventListener('message', (event) => this.#greet(event), { signal });
    this.#document.addEventListener('visibilitychange', () => this.#update(), { signal });
    frame.addEventListener('load', () => this.#arrived(), { signal });
  }

  /** Something covers the work, or it is out of sight. A page that the browser hides counts by itself (MSG-27, MSG-30). */
  pause() {
    this.#covered = true;
    this.#update();
  }

  resume() {
    this.#covered = false;
    this.#update();
  }

  get paused() {
    return this.#paused;
  }

  get sound() {
    return this.#sound;
  }

  /** The person turned the sound on or off. */
  set sound(on: boolean) {
    if (this.#sound === on) return;
    this.#sound = on;
    this.send('sound', { on });
  }

  /** Sends an event to the page of the work, such as one of an addition. Says whether there is a page that listens. */
  send(event: string, about: object = {}): boolean {
    this.#channel?.port.postMessage({ event, with: about });
    return this.#channel !== null;
  }

  /**
   * Lets the work save before it goes away, and waits until everything that it asked for is done: two seconds at most
   * (MSG-22). After that, take its frame away. What isn't stored by then still goes on.
   */
  close(): Promise<void> {
    return (this.#closing ??= this.#close());
  }

  async #close() {
    clearTimeout(this.#silent);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<void>((done) => (timer = setTimeout(done, PATIENCE)));
    if (this.#channel) {
      const closed = new Promise<void>((done) => (this.#closed = done));
      this.send('closing');
      await Promise.race([closed, late]);
    }
    this.#ended.abort();
    this.#channel?.port.close();
    this.#channel = null;
    await Promise.race([Promise.all(this.#running), late]);
    clearTimeout(timer);
  }

  #isPaused(): boolean {
    return this.#covered || (this.#document.hidden && !this.#hasBackgroundSound);
  }

  #update() {
    const paused = this.#isPaused();
    if (paused === this.#paused) return;
    this.#paused = paused;
    this.send(paused ? 'pause' : 'resume');
  }

  /** A page of the work is there. The empty page that a frame begins with is one of the player's own. */
  #arrived() {
    if (this.#loaded || this.#options.frame.contentDocument) return;
    this.#loaded = true;
    const ready = () => this.#on.ready?.(false);
    // It can say that it loads only after the welcome, which can come after this.
    if (this.#channel) this.#silent = setTimeout(ready, FIRST_WORD);
    else ready();
  }

  #spoke() {
    this.#loaded = true;
    clearTimeout(this.#silent);
  }

  #greet({ source, origin, data }: MessageEvent) {
    const { frame, player } = this.#options;
    // Anybody can send something to this window, also a frame inside the work.
    if (!source || source !== frame.contentWindow || origin !== this.#options.origin) return;
    if (!isObject(data) || data['ayr'] !== 'hello' || !Array.isArray(data['versions'])) return;
    if (Object.keys(data).length !== 2) this.#wrong('MSG-1', `The greeting is ${short(data)}.`);
    this.#on.greeted?.();
    const versions = data['versions'] as unknown[];
    const to = { targetOrigin: this.#options.origin };
    this.#channel?.port.close();
    this.#channel = null;
    const version = VERSIONS.findLast((known) => versions.includes(known));
    if (version === undefined) {
      this.#wrong('MSG-1', 'The work and this player have no version of the messages in common.');
      return frame.contentWindow!.postMessage({ ayr: 'welcome', version: null, player }, to);
    }
    const { port1: port, port2 } = new MessageChannel();
    const channel: Channel = { port, open: new Set(), used: this.#on.wrong ? new Set() : null };
    this.#channel = channel;
    port.onmessage = (event) => this.#received(channel, event.data);
    const welcome: Welcome & { ayr: 'welcome' } = {
      ayr: 'welcome',
      version,
      player: { name: player.name, version: player.version },
      language: this.#options.language,
      preview: this.#options.preview ?? null,
      chapter: this.#chapter,
      sound: this.#sound,
      paused: this.#paused,
      reducedMotion: this.#options.reducedMotion ?? false,
      services: this.#answers.names,
    };
    this.#chapter = null;
    frame.contentWindow!.postMessage(welcome, { ...to, transfer: [port2] });
  }

  #wrong(rule: string, text: string) {
    this.#on.wrong?.(rule, text);
  }

  #received(channel: Channel, message: unknown) {
    if (!isObject(message)) return this.#wrong('MSG-9', `A message is ${short(message)}.`);
    const { event } = message;
    if (typeof event !== 'string') return this.#asked(channel, message);
    if (toJson(message) === null)
      return this.#wrong('MSG-9', `${event.slice(0, 80)} has something that isn’t JSON.`);
    this.#happened(event, message['with']);
  }

  #asked({ port, open, used }: Channel, message: Values) {
    const { request } = message;
    const id = message['id'] as number;
    if (!Number.isSafeInteger(id) || id < 0)
      return this.#wrong('MSG-7', `A request has the id ${short(message['id'])}.`);
    if (open.has(id) || used?.has(id)) this.#wrong('MSG-7', `The id ${id} is used twice.`);
    if (open.has(id)) return;
    used?.add(id);

    const refuse = (code: string, text: string) => {
      port.postMessage({ id, error: { code, message: text } });
      this.#on.answered?.(typeof request === 'string' ? request : '', code);
    };
    // A page that greets again and again has each time a new channel, and the same player behind it.
    if (open.size >= MOST.open || this.#running.size >= 4 * MOST.open)
      return refuse('busy', 'Too many requests are open.');
    const text = toJson(message);
    if (text === null) return refuse('invalid', 'The request has something that isn’t JSON.');
    if (bytesOf(text) > MOST.message) return refuse('too-large', 'The request is too long.');
    if (typeof request !== 'string') return refuse('invalid', 'The request has no name.');

    open.add(id);
    const service = request.slice(0, Math.max(0, request.lastIndexOf('.')));
    let line = this.#lines.get(service);
    // A work can invent names without end. Those have no line, because they are refused at once.
    if (!line)
      if (this.#answers.names.includes(service)) this.#lines.set(service, (line = inTurn()));
      else line = (job) => Promise.resolve(job());
    const running = line(async () => {
      let answer = await this.#answers.answer(request, message['with']);
      open.delete(id);
      try {
        port.postMessage({ id, ...answer });
      } catch (error) {
        // An addition answered with something that the browser can't send, such as a function.
        answer = failed(error);
        port.postMessage({ id, ...answer });
      }
      if ('error' in answer) return this.#on.answered?.(request, answer.error.code);
      this.#on.answered?.(request);
      const unlocked = answer.result as { id: string; new: boolean };
      if (request === 'achievements.unlock' && unlocked.new) this.#on.unlocked?.(unlocked.id);
    }).finally(() => this.#running.delete(running));
    this.#running.add(running);
  }

  #happened(event: string, given: unknown) {
    const about = isObject(given) ? given : {};
    if (event === 'loading') {
      const progress = about['progress'];
      if (typeof progress !== 'number' || !(progress >= 0 && progress <= 1))
        return this.#wrong('MSG-9', `loading has the progress ${short(progress)}.`);
      // A first page that says so is there, and isn't ready yet.
      this.#spoke();
      this.#on.loading?.(progress);
    } else if (event === 'ready') {
      this.#spoke();
      this.#on.ready?.(true);
    } else if (event === 'closed') {
      this.#closed?.();
      this.#on.closed?.();
    } else if (event === 'finished') {
      const { result, details } = about;
      if (!RESULTS.includes(result as string))
        return this.#wrong('MSG-25', `finished has the result ${short(result)}.`);
      if (details !== undefined) {
        if (!isJson(details) || bytesOf(JSON.stringify(details)) > MOST.details)
          return this.#wrong('MSG-25', 'The details of finished aren’t JSON of up to 4 KiB.');
      }
      this.#on.finished?.({ result: result as Result, ...(details !== undefined && { details }) });
    } else if (event === 'error') {
      const { kind, file, line, column, ...more } = about;
      // More could be the text of the error, which nobody wants to keep (MSG-24).
      if (Object.keys(more).length)
        this.#wrong(
          'MSG-24',
          `An error is sent with ${Object.keys(more).join(', ').slice(0, 200)}.`
        );
      this.#on.error?.({
        kind: textOf(kind, 40) || 'Error',
        file: textOf(file, 512),
        line: numberOf(line),
        column: numberOf(column),
      });
    } else if (event.includes(':')) {
      this.#on.event?.(event, given);
    } else {
      this.#wrong('VER-7', `There is no event ${event.slice(0, 80)}.`);
    }
  }
}

/** What a work sent, for a sentence about it. */
const short = (value: unknown) => (toJson(value) ?? typeof value).slice(0, 200);
const textOf = (value: unknown, most: number) =>
  typeof value === 'string' ? value.slice(0, most) : '';
const numberOf = (value: unknown) => (Number.isSafeInteger(value) ? (value as number) : 0);
