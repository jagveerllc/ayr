// The addresses where works run. There is a fixed number of them, because each has to be there already when the player starts
// without a network. A slot belongs to one work at a time, and is empty before the next one gets it (SEC-2).
import {
  type FromKeeper,
  type Job,
  KEEPER,
  PROTOCOL,
  SLOTS,
  type ToKeeper,
  slotOrigin,
} from '../works/protocol.js';
import type { Records } from './kept.js';

const wait = (milliseconds: number) => new Promise<void>((done) => setTimeout(done, milliseconds));

/** This browser has no service workers here, as in some private windows. No other slot would be better. */
export class NoWorkers extends Error {}

/** The first page at a slot's address, in a frame that nobody sees. */
class Keeper {
  readonly #place = document.createElement('div');
  readonly #frame = document.createElement('iframe');
  readonly #jobs = new Map<number, (left: string[]) => void>();
  readonly #end = new AbortController();
  #hear: (message: FromKeeper, port: MessagePort | undefined) => void = () => {};
  #last = 0;

  constructor(
    readonly origin: string,
    onLine: (port: MessagePort) => void
  ) {
    this.#place.hidden = true;
    this.#frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    this.#frame.title = '';
    // A page of a work finds the frames beside it, but not those in here.
    this.#place.attachShadow({ mode: 'closed' }).append(this.#frame);
    addEventListener(
      'message',
      ({ source, origin, data, ports }) => {
        if (origin !== this.origin || source !== this.#frame.contentWindow) return;
        const message = data as FromKeeper;
        if (message?.ayr !== 'keeper') return;
        if (message.is === 'line') {
          if (ports[0]) onLine(ports[0]);
        } else if (message.is === 'done') {
          this.#jobs.get(message.id)?.(message.left);
          this.#jobs.delete(message.id);
        } else this.#hear(message, ports[0]);
      },
      { signal: this.#end.signal }
    );
  }

  /** Is done when the worker there is one that this page understands. */
  async open(): Promise<void> {
    for (let round = 0; ; round++) {
      this.#end.signal.throwIfAborted();
      // An older worker, or a server in between, can give another page the first time.
      const heard = new Promise<FromKeeper>((done) => (this.#hear = done));
      const loaded = new Promise<void>((done) =>
        this.#frame.addEventListener('load', () => done(), { once: true })
      );
      this.#frame.src = `${this.origin}${KEEPER}`;
      if (!this.#place.isConnected) document.body.append(this.#place);
      const late = loaded.then(() => wait(round ? 15_000 : 5000));
      const message = await Promise.race([heard, late, wait(30_000)]);
      if (message?.is === 'ready' && message.protocol === PROTOCOL) return;
      if (message?.is === 'failed' && message.why === 'no-worker') throw new NoWorkers();
      if (round === 3) throw new Error(message?.is === 'failed' ? message.why : 'no-keeper');
      await wait(300 * (round + 1));
    }
  }

  do(job: Job): Promise<string[]> {
    const id = ++this.#last;
    return new Promise((done) => {
      this.#jobs.set(id, done);
      const message: ToKeeper = { ayr: 'keeper', id, do: job };
      this.#frame.contentWindow!.postMessage(message, this.origin);
    });
  }

  remove() {
    this.#end.abort();
    this.#place.remove();
  }
}

/** Holds a slot against all other windows of the player, or gives `null` when one of them has it. */
const hold = (n: number): Promise<(() => void) | null> =>
  new Promise((result) => {
    navigator.locks
      .request(
        `slot/${n}`,
        { ifAvailable: true },
        (lock) => lock && new Promise<void>((release) => result(release))
      )
      .then(() => result(null));
  });

export interface Slot {
  origin: string;
  release(): Promise<void>;
}

/** Finds a slot for a work, or for a preview of one: `key` says which. It is empty, or has what the same work left there. */
export async function takeSlot(
  key: string,
  records: Records | null,
  onLine: (port: MessagePort) => void
): Promise<Slot> {
  const known = new Map((await records?.slots().catch(() => []))?.map((slot) => [slot.n, slot]));
  const last = (n: number) => known.get(n);
  // First its own, then those that also start without a network, and of these the one that wasn't used for the longest time.
  const order = Array.from({ length: SLOTS }, (_, n) => n).sort(
    (a, b) =>
      Number(last(b)?.key === key) - Number(last(a)?.key === key) ||
      Number(last(b)?.protocol === PROTOCOL) - Number(last(a)?.protocol === PROTOCOL) ||
      ((last(a)?.usedAt ?? '') < (last(b)?.usedAt ?? '') ? -1 : 1)
  );
  let why: unknown = new Error('all-taken');
  let failed = 0;
  for (const n of order) {
    const release = await hold(n);
    if (!release) continue;
    const keeper = new Keeper(slotOrigin(location.origin, n), onLine);
    try {
      await keeper.open();
      // The last work's workers can take a moment to go.
      for (let round = 0; (await keeper.do('alone')).length; round++) {
        if (round === 20) throw new Error('not-alone');
        await wait(150);
      }
      if (last(n)?.key !== key) {
        const left = (await keeper.do('clear')).length && (await keeper.do('clear'));
        if (left && left.length) throw new Error(`left: ${left.join(', ')}`);
      } else await keeper.do('cookies');
      await records?.putSlot({ n, key, usedAt: new Date().toISOString(), protocol: PROTOCOL });
      return {
        origin: keeper.origin,
        async release() {
          // Too many cookies for the domain would keep the next page of the player from loading. This takes long only with many.
          await Promise.race([keeper.do('cookies'), wait(5000)]);
          keeper.remove();
          release();
        },
      };
    } catch (error) {
      keeper.remove();
      release();
      why = error;
      if (error instanceof NoWorkers || ++failed === 4) break;
    }
  }
  throw why;
}

/** Brings the worker to every slot, one after the other, so that works start without a network later. */
export async function prepareSlots(records: Records, signal: AbortSignal): Promise<void> {
  const known = await records.slots();
  const ready = new Set(known.filter(({ protocol }) => protocol === PROTOCOL).map(({ n }) => n));
  for (let n = 0; n < SLOTS; n++) {
    if (ready.has(n)) continue;
    if (signal.aborted) return;
    const release = await hold(n);
    if (!release) continue;
    const keeper = new Keeper(slotOrigin(location.origin, n), () => {});
    signal.addEventListener('abort', () => keeper.remove(), { once: true });
    try {
      await keeper.open();
      const before = known.find((slot) => slot.n === n);
      if (!signal.aborted)
        await records.putSlot({ key: null, usedAt: '', ...before, n, protocol: PROTOCOL });
    } catch {
      // It is tried again with the next visit, or when a work needs it.
    } finally {
      keeper.remove();
      release();
    }
  }
}
