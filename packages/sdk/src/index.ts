// What a work calls to talk to its player (spec/messages.md). It also works without one: then saves and settings stay in
// the browser's storage, as far as there is any.
import { type Services, changesOf, createAnswers } from './answers.js';
import {
  type Achievement,
  type ErrorCode,
  RequestError,
  MOST,
  type Result,
  type Save,
  type SaveInfo,
  type Score,
  type Setting,
  type Settings,
  VERSIONS,
  type Welcome,
  inTurn,
  isObject,
  isSame,
  refuse,
} from './forms.js';
import { keepSaves, keepSettings, shelfOn } from './keeping.js';

export { RequestError };
export type { Achievement, Player, Result, Save, SaveInfo, Score, Setting, Settings, Welcome };

/** How long a page waits for its player (MSG-6). */
const PATIENCE = 2000;
/** More pictures than this behind, and a step of time would be a jump. */
const LONGEST_STEP = 0.1;
/** A work that fails again and again says so only this often. */
const MOST_ERRORS = 10;
/** What a work without a player says, for one that comes late. */
const MOST_SAID = 100;
/** With these a browser can take a page as used, and allows it to sound. */
const GESTURES = ['pointerup', 'keydown', 'click'];
/** Errors that say that nothing was done (MSG-29). After any other, a work can't know. */
const REFUSED: readonly string[] = [
  'unsupported',
  'unavailable',
  'invalid',
  'not-found',
  'conflict',
  'too-large',
  'full',
  'busy',
] satisfies ErrorCode[];
/** Starting a sound fails with these before the first tap, and when it is stopped at once. Neither is a mistake. */
const SILENT = ['NotAllowedError', 'AbortError'];

/** What the work follows all the time. */
export interface State {
  /** Stop the time, the sound and the motion. */
  paused: boolean;
  /** Whether the person wants sound. */
  sound: boolean;
  /** Whether the work may sound now: `sound` is on, and nothing is paused. */
  audible: boolean;
}

export interface ConnectOptions {
  /** The preview that this page is, as its address says (PRE-2). Without a player, nothing is saved then either. */
  preview?: string | null;
  /**
   * Whether the sound goes on without a player when nobody sees the page. In a player, `background-sound` in the contents list
   * says so.
   */
  backgroundSound?: boolean;
}

let connection: Promise<Player> | undefined;

/**
 * Greets the player, and gives the way to it. It takes two seconds at most, and works without a player too. Call it when
 * the page begins. Later calls give the same player.
 */
export function connect(options: ConnectOptions = {}): Promise<Player> {
  return (connection ??= new Promise((done) => {
    const player = new Player(options);
    const { parent } = window;
    if (parent === window) return done(player);
    const listen = ({ source, data, ports }: MessageEvent) => {
      if (source !== parent || !isObject(data) || data['ayr'] !== 'welcome') return;
      removeEventListener('message', listen);
      take(player, data as unknown as Welcome, ports[0]);
      done(player);
    };
    addEventListener('message', listen);
    parent.postMessage({ ayr: 'hello', versions: VERSIONS }, '*');
    setTimeout(done, PATIENCE, player);
  }));
}

/** Gives a player the welcome. Only `connect` can. */
let take: (player: Player, welcome: Welcome, port: MessagePort | undefined) => void;

type Send = (request: string, about: object) => Promise<unknown>;
type Listener = (about: Record<string, unknown>) => unknown;

/** A change that waits until the one before it is stored. */
interface Waiting<T> {
  value: T;
  promise: Promise<unknown>;
}

/** A request that changes a slot. */
interface Change {
  request: string;
  about: { slot: string; revision: number | null };
}

/** The way to the player. */
class Player {
  static {
    take = (player, welcome, port) => player.#take(welcome, port);
  }

  /** What the player said when it answered the greeting, or `null` without a player. */
  welcome: Welcome | null = null;

  #paused = false;
  #sound = true;
  #send: Send;
  /** What answers without a player. */
  readonly #own: string[];
  #port: MessagePort | null = null;
  /** Requests without an answer, and those that wait because so many are open. */
  readonly #open = new Map<number, { done(result: unknown): void; fail(error: unknown): void }>();
  readonly #later: (() => void)[] = [];
  #lastId = 0;
  readonly #said: { event: string; with: object }[] = [];
  #loaded = -1;
  readonly #listeners = new Map<string, Set<Listener>>();
  readonly #followers = new Set<(state: State) => unknown>();
  /** Everything that a work asked for and that isn't done. */
  readonly #running = new Set<Promise<unknown>>();
  /** For each slot, the revision that the work knows. */
  readonly #revisions = new Map<string, number | null>();
  /** For each slot, the change that ended without a clear answer. */
  readonly #unclear = new Map<string, Change>();
  readonly #turns = new Map<string, ReturnType<typeof inTurn>>();
  readonly #waiting = new Map<string, Waiting<unknown>>();

  constructor({ preview, backgroundSound = false }: ConnectOptions) {
    const { names, send } = alone(Boolean(preview));
    this.#own = names;
    this.#send = send;
    this.#watchErrors();
    // Without a player, the browser says when nobody sees the page.
    const goesOn = backgroundSound && !preview;
    document.addEventListener('visibilitychange', () => {
      if (!this.welcome && !goesOn) this.#hear(document.hidden ? 'pause' : 'resume', {});
    });
    addEventListener('pagehide', () => {
      if (!this.welcome) this.#hear('closing', {});
    });
    this.#paused = document.hidden && !goesOn;
    this.#watchGestures();
  }

  // --- What the player says ---

  /** Whether the person can't see or reach the work now. */
  get paused() {
    return this.#paused;
  }

  /** Whether the person wants sound. */
  get sound() {
    return this.#sound;
  }

  /** What the person reads, by BCP 47, such as `en-GB`. */
  get language(): string {
    return this.welcome?.language ?? navigator.language;
  }

  /** Whether the person wants less motion. */
  get reducedMotion(): boolean {
    return this.welcome?.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /** The ID of the chapter to start at, or `null`. */
  get chapter(): string | null {
    return this.welcome?.chapter ?? null;
  }

  /** Whether a service answers now, such as `saves`. In a preview none does. */
  has(service: string): boolean {
    return (this.welcome?.services ?? this.#own).includes(service);
  }

  /**
   * Calls `listener` at once and whenever something in the state changes: when to stop, and when to be silent. Also with
   * the first click, tap or key, because a browser allows no sound before it: start all that sounds here. Gives a function
   * that ends it.
   */
  follow(listener: (state: State) => unknown): () => void {
    this.#followers.add(listener);
    this.#tell(listener);
    return () => this.#followers.delete(listener);
  }

  /**
   * Calls `step` for every picture that the browser draws, with the seconds since the last one, and not while the work is
   * paused. Gives a function that ends it.
   */
  animate(step: (seconds: number) => void): () => void {
    let last: number | null = null;
    let next = 0;
    let running = false;
    const draw = (now: number) => {
      next = requestAnimationFrame(draw);
      const seconds = last === null ? 0 : Math.min((now - last) / 1000, LONGEST_STEP);
      last = now;
      step(seconds);
    };
    const end = this.follow(({ paused }) => {
      if (running === !paused) return;
      running = !paused;
      last = null;
      if (running) next = requestAnimationFrame(draw);
      else cancelAnimationFrame(next);
    });
    return () => {
      end();
      cancelAnimationFrame(next);
    };
  }

  /**
   * Listens to an event of the player: `pause`, `resume`, `sound`, `closing`, one of an addition, or `welcome` when a
   * player answers so late that the work began without it. The player waits up to two seconds for what a listener to
   * `closing` promises. Gives a function that ends it.
   */
  on(event: string, listener: (about: Record<string, unknown>) => unknown): () => void {
    const all = this.#listeners.get(event) ?? new Set();
    this.#listeners.set(event, all.add(listener));
    return () => all.delete(listener);
  }

  // --- What the work says ---

  /** Says how much is loaded, from 0 to 1. After it, the work has to say `ready`. */
  loading(progress: number) {
    const percent = Math.floor(Math.min(1, Math.max(0, progress || 0)) * 100);
    if (percent === this.#loaded) return;
    this.#loaded = percent;
    this.say('loading', { progress: percent / 100 });
  }

  /** Says that the first picture is there and the person can begin. */
  ready() {
    this.#loaded = -1;
    this.say('ready');
  }

  /** Says that a round, a story, a piece or a preview came to its end. `details` are for tests and editors. */
  finished(result: Result, details?: unknown) {
    this.say('finished', { result, ...(details !== undefined && { details }) });
  }

  /** Sends an event, such as one of an addition. */
  say(event: string, about: object = {}) {
    const message = { event, with: about };
    if (this.#port) return this.#port.postMessage(message);
    // For a player that comes late. It needs only the newest of how much is loaded.
    if (event === 'loading' && this.#said.at(-1)?.event === event) this.#said.pop();
    if (this.#said.length < MOST_SAID) this.#said.push(message);
  }

  // --- What the work asks ---

  /** Saves: any JSON value in a slot with a name. */
  readonly saves = {
    list: async (): Promise<SaveInfo[]> => {
      const { saves } = (await this.request('saves.list')) as { saves: SaveInfo[] };
      for (const { slot, revision } of saves) this.#revisions.set(slot, revision);
      return saves;
    },

    /** What is in a slot, or `null`. */
    load: (slot: string): Promise<Save | null> =>
      this.#next(`save ${slot}`, async () => {
        const save = (await this.request('saves.load', { slot })) as Save | null;
        this.#revisions.set(slot, save?.revision ?? null);
        this.#unclear.delete(slot);
        return save;
      }),

    /**
     * Saves `data`, as `JSON.stringify` writes it. It is stored when the promise is fulfilled. When the slot has a save
     * that this page hasn't loaded, for example because another window wrote it, this fails with `conflict`, and with
     * `invalid` when JSON would lose something, such as what is in a `Map`. While one save is on its way, only the newest
     * of those after it is sent.
     */
    save: async (slot: string, data: unknown): Promise<SaveInfo> =>
      this.#newest(
        `save ${slot}`,
        copyOf(data),
        (_, newer) => newer,
        (newest) => this.#change('saves.save', slot, { data: newest }) as Promise<SaveInfo>
      ),

    /** Empties a slot that this page has loaded, listed or saved. */
    delete: (slot: string): Promise<void> =>
      this.#next(`save ${slot}`, async () => {
        await this.#change('saves.delete', slot);
      }),
  };

  /** Settings: small values that all windows and devices of the person share. */
  readonly settings = {
    load: (): Promise<Settings> => {
      const load = async () =>
        ((await this.request('settings.load')) as { settings: Settings }).settings;
      // The player answers in the order it is asked. Only a change that waits here has to go first.
      return this.#waiting.has('settings') ? this.#next('settings', load) : load();
    },

    /** Changes the settings that are named, and gives back all of them. `null` removes one. */
    update: async (changes: Record<string, Setting | null>): Promise<Settings> =>
      this.#newest(
        'settings',
        // Checked before it joins others that wait, so that a wrong one fails alone.
        { ...changesOf({ changes }) },
        (older, newer) => ({ ...older, ...newer }),
        async (all) => {
          const answer = await this.request('settings.update', { changes: all });
          return (answer as { settings: Settings }).settings;
        }
      ),
  };

  /** Scores: whole numbers on the boards of the contents list. */
  readonly scores = {
    submit: (board: string, score: number) =>
      this.request('scores.submit', { board, score }) as Promise<{
        best: number;
        improved: boolean;
      }>,
    mine: (board: string) =>
      this.request('scores.mine', { board }) as Promise<{
        best: number | null;
        rank: number | null;
      }>,
    /** The best scores, at most 50. */
    top: async (board: string): Promise<Score[]> =>
      ((await this.request('scores.top', { board })) as { entries: Score[] }).entries,
  };

  /** The achievements of the contents list. */
  readonly achievements = {
    unlock: (id: string) =>
      this.request('achievements.unlock', { id }) as Promise<{
        id: string;
        unlockedAt: string;
        new: boolean;
      }>,
    list: async (): Promise<Achievement[]> =>
      ((await this.request('achievements.list')) as { achievements: Achievement[] }).achievements,
  };

  readonly person = {
    /** The name that the person shows to this work, or `null`. */
    get: () => this.request('person.get') as Promise<{ name: string | null }>,
  };

  /** Sends any request, such as one of an addition. Fails with a `RequestError`. */
  request(request: string, about: object = {}): Promise<unknown> {
    return this.#run(this.#send(request, about));
  }

  // --- Inside ---

  get #state(): State {
    const [paused, sound] = [this.#paused, this.#sound];
    return { paused, sound, audible: sound && !paused };
  }

  /** The player answered the greeting. Everything after it goes through the port. */
  #take(welcome: Welcome, port: MessagePort | undefined) {
    if (!port || !VERSIONS.includes(welcome.version)) return;
    this.welcome = welcome;
    this.#port = port;
    this.#send = (request, about) => this.#ask(port, request, about);
    // What it knew was in the browser's storage.
    this.#revisions.clear();
    this.#unclear.clear();
    port.onmessage = ({ data }) => this.#received(data);
    for (const message of this.#said.splice(0)) port.postMessage(message);
    this.#hear('welcome', { ...welcome });
  }

  #ask(port: MessagePort, request: string, about: object) {
    return new Promise((done, fail) => {
      const send = () => {
        const id = ++this.#lastId;
        try {
          port.postMessage({ id, request, with: about });
          this.#open.set(id, { done, fail });
        } catch {
          // The browser can't send a function, for example.
          fail(new RequestError('invalid', `${request} is asked with something that isn't JSON.`));
          this.#later.shift()?.();
        }
      };
      if (this.#open.size < MOST.open) send();
      else this.#later.push(send);
    });
  }

  #received(message: unknown) {
    if (!isObject(message)) return;
    const { id, event, error } = message;
    const about = message['with'];
    if (typeof event === 'string') return this.#hear(event, isObject(about) ? about : {});
    const asked = this.#open.get(id as number);
    if (!asked) return;
    this.#open.delete(id as number);
    this.#later.shift()?.();
    if (isObject(error))
      asked.fail(new RequestError(String(error['code']), String(error['message'] ?? '')));
    else asked.done(message['result']);
  }

  #hear(event: string, about: Record<string, unknown>) {
    const before = this.#state;
    if (event === 'pause') this.#paused = true;
    if (event === 'resume') this.#paused = false;
    if (event === 'sound' && typeof about['on'] === 'boolean') this.#sound = about['on'];
    if (event === 'welcome') {
      this.#paused = about['paused'] === true;
      this.#sound = about['sound'] !== false;
    }
    const { paused, sound } = this.#state;
    if (paused !== before.paused || sound !== before.sound)
      for (const follower of [...this.#followers]) this.#tell(follower);
    const listening = [...(this.#listeners.get(event) ?? [])].map((listener) =>
      call(listener, about)
    );
    if (event === 'closing') void this.#close(listening);
  }

  #tell(follower: (state: State) => unknown) {
    const given = call(follower, this.#state);
    if (given instanceof Promise)
      given.catch((error: unknown) => {
        if (!(error instanceof DOMException && SILENT.includes(error.name))) reportError(error);
      });
  }

  /**
   * Calls the followers again once the browser allows sound. Not before the press has ended and is told to everyone: a follower that
   * writes into the button under the finger would take the click away from it.
   */
  #watchGestures() {
    const hear = () => {
      // Older browsers don't say it.
      if (navigator.userActivation?.hasBeenActive === false) return;
      for (const gesture of GESTURES) removeEventListener(gesture, hear, { capture: true });
      setTimeout(() => {
        for (const follower of [...this.#followers]) this.#tell(follower);
      });
    };
    for (const gesture of GESTURES) addEventListener(gesture, hear, { capture: true });
  }

  /** Says that everything is saved, once it is. */
  async #close(listening: unknown[]) {
    await Promise.allSettled(listening);
    do {
      await Promise.allSettled(this.#running);
      // What the work does after its last save still counts.
      await nextTask();
    } while (this.#running.size);
    this.say('closed');
  }

  #run<T>(promise: Promise<T>): Promise<T> {
    // The work gets this promise and not the first one, so that the browser reports a failure that nobody looks at.
    const mine = promise.finally(() => this.#running.delete(mine));
    this.#running.add(mine);
    return mine;
  }

  /** Runs a job after those before it with the same name. */
  #next<T>(name: string, job: () => Promise<T>): Promise<T> {
    // What comes after it doesn't join what waits before it.
    this.#waiting.delete(name);
    const turn = this.#turns.get(name) ?? inTurn();
    this.#turns.set(name, turn);
    return this.#run(turn(job));
  }

  /** The same for a change. While it waits, a newer one joins it. */
  #newest<T, R>(
    name: string,
    value: T,
    join: (older: T, newer: T) => T,
    job: (value: T) => Promise<R>
  ): Promise<R> {
    const before = this.#waiting.get(name) as Waiting<T> | undefined;
    if (before) {
      before.value = join(before.value, value);
      return before.promise as Promise<R>;
    }
    const waiting = { value } as Waiting<T>;
    const promise = this.#next(name, () => {
      if (this.#waiting.get(name) === waiting) this.#waiting.delete(name);
      return job(waiting.value);
    });
    waiting.promise = promise;
    this.#waiting.set(name, waiting as Waiting<unknown>);
    return promise;
  }

  /**
   * Changes a slot. A change before it that ended without a clear answer goes first, once more: when it was done, the slot
   * has a revision that the work doesn't know, and the player gives it for the same request (MSG-15).
   */
  async #change(request: string, slot: string, more: object = {}): Promise<unknown> {
    const change = () => ({
      request,
      about: { slot, ...more, revision: this.#revisions.get(slot) ?? null },
    });
    const unclear = this.#unclear.get(slot);
    if (unclear && !isSame(unclear, change()))
      await this.#sendChange(unclear).catch((error: unknown) => {
        // Refused, for example because there is no room for it. The new one can be smaller.
        if (codeOf(error) === 'busy' || !REFUSED.includes(codeOf(error))) throw error;
      });
    return this.#sendChange(change());
  }

  async #sendChange(change: Change): Promise<unknown> {
    const { slot } = change.about;
    try {
      const saved = (await this.request(change.request, change.about)) as SaveInfo | null;
      this.#revisions.set(slot, saved?.revision ?? null);
      this.#unclear.delete(slot);
      return saved;
    } catch (error) {
      if (!REFUSED.includes(codeOf(error))) this.#unclear.set(slot, change);
      throw error;
    }
  }

  /** Tells the player where a script fails, and never the text of the error (MSG-24). */
  #watchErrors() {
    const known = new Set<string>();
    const tell = (error: unknown, address: string, line: number, column: number) => {
      let file = '';
      try {
        const url = new URL(address);
        if (url.origin === location.origin && url.protocol.startsWith('http'))
          file = decodeURIComponent(url.pathname.slice(1));
      } catch {
        // It doesn't say where it comes from.
      }
      const name = error instanceof Error ? error.name : '';
      // A name that is no name could be anything.
      const kind = /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(name) ? name : 'Error';
      const about = { kind, file, line, column };
      const key = JSON.stringify(about);
      if (known.has(key) || known.size >= MOST_ERRORS) return;
      known.add(key);
      this.say('error', about);
    };
    addEventListener('error', ({ error, filename, lineno, colno }) =>
      tell(error, filename, lineno, colno)
    );
    addEventListener('unhandledrejection', ({ reason }) => {
      // A promise has no place of its own. The stack has it, after the text of the error.
      const stack = reason instanceof Error ? (reason.stack ?? '').replace(reason.message, '') : '';
      const [, address = '', line, column] = /(https?:\/\/[^\s()]+?):(\d+):(\d+)/.exec(stack) ?? [];
      tell(reason, address, Number(line ?? 0), Number(column ?? 0));
    });
  }
}

const codeOf = (error: unknown) => (error instanceof RequestError ? error.code : '');

/** Calls a function of the work. When it fails, the others still get their turn. */
function call<T>(listener: (value: T) => unknown, value: T): unknown {
  try {
    return listener(value);
  } catch (error) {
    reportError(error);
    return undefined;
  }
}

/** Waits for everything that follows from what just happened. A timer would take a second in a page that nobody sees. */
const nextTask = () =>
  new Promise<void>((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      done();
    };
    port2.postMessage(null);
  });

/**
 * What will be saved, so that the work can go on changing its own. JSON makes `{}` of a `Map` and `null` of `NaN` without a
 * word, so this refuses them. What has a `toJSON`, such as a `Date`, says itself what it is in JSON.
 */
function copyOf(data: unknown): unknown {
  const places = new Map<unknown, string>();
  try {
    const text = JSON.stringify(data, function (this: object, name: string, value: unknown) {
      const above = places.get(this);
      const place = above === undefined ? 'data' : above + stepTo(this, name);
      const lost = lostInJson(value);
      if (lost) refuse('invalid', `JSON can't hold ${lost}, which is in ${place.slice(0, 200)}.`);
      if (typeof value === 'object') places.set(value, place);
      return value;
    });
    return JSON.parse(text) as unknown;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    // A loop, for example. The player says what is wrong with it.
    return data;
  }
}

const stepTo = (above: object, name: string) =>
  Array.isArray(above)
    ? `[${name}]`
    : /^[A-Za-z_$][\w$]*$/.test(name)
      ? `.${name}`
      : `[${JSON.stringify(name)}]`;

/** What JSON would make something else of, in words, or an empty text. */
function lostInJson(value: unknown): string {
  if (typeof value === 'bigint') return 'a BigInt';
  if (typeof value === 'number') return Number.isFinite(value) ? '' : String(value);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return '';
  // The browser's own objects have a name here. JSON sees only what a script has put on them.
  const name = Object.prototype.toString.call(value).slice('[object '.length, -1);
  const empty = ArrayBuffer.isView(value) || !Object.keys(value).length;
  return name !== 'Object' && empty ? `this kind of object (${name})` : '';
}

/** The folder of this script. Another work can be at the same address, in another one. */
function folder(): string {
  try {
    return new URL('.', import.meta.url).pathname;
  } catch {
    return '';
  }
}

/** Answers a work without a player: with what the browser keeps, or that it can't. */
function alone(preview: boolean): { names: string[]; send: Send } {
  let storage: Storage | undefined;
  try {
    storage = localStorage;
  } catch {
    // The person has turned it off.
  }
  const services: Services = {};
  if (storage) {
    const shelf = storageShelf(storage, `ayr ${folder()} `);
    services.saves = keepSaves(shelf, '0.0.0');
    services.settings = keepSettings(shelf);
  }
  const { names, answer } = createAnswers(services, { preview });
  return {
    names,
    send: async (request, about) => {
      const answered = await answer(request, about);
      if ('error' in answered) throw new RequestError(answered.error.code, answered.error.message);
      return answered.result;
    },
  };
}

/** The browser's storage as a shelf. The names of its values begin with `start`. */
const storageShelf = (storage: Storage, start: string) =>
  shelfOn({
    get: (name) => {
      const text = storage.getItem(start + name);
      return text === null ? undefined : (JSON.parse(text) as unknown);
    },
    names: () =>
      Object.keys(storage)
        .filter((name) => name.startsWith(start))
        .map((name) => name.slice(start.length)),
    write: (changes) => {
      const write = (texts: [string, string | null][]) => {
        for (const [name] of texts) storage.removeItem(name);
        for (const [name, text] of texts) if (text !== null) storage.setItem(name, text);
      };
      const texts = [...changes].map(([name, value]): [string, string | null] => [
        start + name,
        value === undefined ? null : JSON.stringify(value),
      ]);
      const before = texts.map(([name]): [string, string | null] => [name, storage.getItem(name)]);
      try {
        write(texts);
      } catch {
        write(before);
        refuse('unavailable', 'The browser has no space for it.');
      }
    },
  });
