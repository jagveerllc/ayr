// The addresses where works run. There is a fixed number of them, because each has to be there already when the player starts
// without a network. A slot belongs to one work at a time, and is empty before the next one gets it (SEC-2).
import { askServer } from '../works/clear.js';
import {
  CLEAR,
  type FromKeeper,
  type Job,
  KEEPER,
  PROTOCOL,
  SLOTS,
  type ToKeeper,
  slotOrigin,
} from '../works/protocol.js';
import { GONE, type Records, type SlotRecord } from './kept.js';

const wait = (milliseconds: number) => new Promise<void>((done) => setTimeout(done, milliseconds));

/** So long a start may take until an address has said something. A filter in a network can keep all of them away. */
const PATIENCE = 25_000;

/** This browser has no service workers here, as in some private windows. No other slot would be better. */
export class NoWorkers extends Error {}

/** Something of the last work is still at this address. */
export class NotEmpty extends Error {}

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

  /** Is done when the worker there is one that this page understands. After the time `until` it begins nothing new. */
  async open(until: number): Promise<void> {
    const next = () => new Promise<FromKeeper>((done) => (this.#hear = done));
    for (let round = 0; ; round++) {
      this.#end.signal.throwIfAborted();
      const first = next();
      const loaded = new Promise<void>((done) =>
        this.#frame.addEventListener('load', () => done(), { once: true })
      );
      this.#frame.src = `${this.origin}${KEEPER}`;
      if (!this.#place.isConnected) document.body.append(this.#place);
      // An older worker, or a server in between, can give another page the first time, which says nothing.
      let message = await Promise.race([
        first,
        loaded.then(() => wait(2000)),
        wait(Math.max(until - performance.now(), 5000)),
      ]);
      // It is the right one. On a busy computer, the worker takes long.
      if (message?.is === 'here') message = await Promise.race([next(), wait(30_000)]);
      if (message?.is === 'ready' && message.protocol === PROTOCOL) return;
      if (message?.is === 'failed' && message.why === 'no-worker') throw new NoWorkers();
      if (round === 3 || performance.now() > until)
        throw new Error(message?.is === 'failed' ? message.why : 'no-keeper');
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

/** Holds a slot against all other windows of the player, or gives `null` when one of them has it, for longer than `patience`. */
const hold = (n: number, patience = 0): Promise<(() => void) | null> =>
  new Promise((result) => {
    navigator.locks
      .request(
        `slot/${n}`,
        patience ? { signal: AbortSignal.timeout(patience) } : { ifAvailable: true },
        (lock) => lock && new Promise<void>((release) => result(release))
      )
      .then(
        () => result(null),
        () => result(null)
      );
  });

/** Takes away what the job names, at the address of a work and at the player's own. Gives what is left. */
async function take(keeper: Keeper, job: 'cookies' | 'clear'): Promise<string[]> {
  const left = await keeper.do(job);
  await askServer(CLEAR);
  return left;
}

/** Is done when no page and no worker of the last work runs there. They can take a moment to go. */
async function alone(keeper: Keeper): Promise<void> {
  for (let round = 0; (await keeper.do('alone')).length; round++) {
    if (round === 20) throw new NotEmpty('It still runs.');
    await wait(150);
  }
}

/** Removes everything that was left there. */
async function empty(keeper: Keeper): Promise<void> {
  const left = (await take(keeper, 'clear')).length && (await take(keeper, 'clear'));
  if (left && left.length) throw new NotEmpty(left.join(', '));
}

export interface Slot {
  origin: string;
  release(): Promise<void>;
}

/**
 * Finds a slot for the work with this fingerprint, or with `null` for a preview, of which nothing stays. The slot is empty, or
 * has what the same work left there.
 */
export async function takeSlot(
  fingerprint: string | null,
  records: Records | null,
  onLine: (port: MessagePort) => void
): Promise<Slot> {
  const list = async () => (await records?.slots().catch(() => [])) ?? [];
  const known = new Map((await list()).map((slot) => [slot.n, slot]));
  const last = (n: number) => known.get(n);
  const key = fingerprint ?? GONE;
  // First its own, then those that also start without a network, and of these the one that wasn't used for the longest time.
  const order = Array.from({ length: SLOTS }, (_, n) => n).sort(
    (a, b) =>
      Number(last(b)?.key === key) - Number(last(a)?.key === key) ||
      Number(last(b)?.protocol === PROTOCOL) - Number(last(a)?.protocol === PROTOCOL) ||
      ((last(a)?.usedAt ?? '') < (last(b)?.usedAt ?? '') ? -1 : 1)
  );
  let why: unknown = new Error('all-taken');
  let unheard = 0;
  const until = performance.now() + PATIENCE;
  for (const n of order) {
    const release = await hold(n);
    if (!release) continue;
    const keeper = new Keeper(slotOrigin(location.origin, n), onLine);
    try {
      await keeper.open(until);
      await alone(keeper);
      // Another window can have had it since the list was read.
      const before = (await list()).find((slot) => slot.n === n);
      if (fingerprint && before?.key === fingerprint) await take(keeper, 'cookies');
      else
        await empty(keeper).catch(async (error) => {
          // Another one is better the next time too.
          const usedAt = new Date().toISOString();
          await records?.putSlot({ key: null, protocol: PROTOCOL, ...before, n, usedAt });
          throw error;
        });
      await records?.putSlot({ n, key, usedAt: new Date().toISOString(), protocol: PROTOCOL });
      return {
        origin: keeper.origin,
        async release() {
          // Too many cookies for the domain would keep the next page of the player from loading. This takes long only with many.
          await Promise.race([take(keeper, 'cookies'), wait(5000)]);
          keeper.remove();
          release();
        },
      };
    } catch (error) {
      keeper.remove();
      release();
      why = error;
      if (error instanceof NoWorkers || performance.now() > until) break;
      if (!(error instanceof NotEmpty) && ++unheard === 4) break;
    }
  }
  throw why;
}

/** Does something at the address of a slot when no window has it. Says whether that went well. */
async function visit(
  n: number,
  records: Records,
  job: (keeper: Keeper, before: SlotRecord | undefined) => Promise<void>
): Promise<boolean> {
  const release = await hold(n, 5000);
  if (!release) return false;
  const keeper = new Keeper(slotOrigin(location.origin, n), () => {});
  try {
    // The list can be older than what another window did here.
    await job(
      keeper,
      (await records.slots()).find((slot) => slot.n === n)
    );
    return true;
  } catch {
    // It is tried again with the next visit, or when a work needs it.
    return false;
  } finally {
    keeper.remove();
    release();
  }
}

/**
 * Empties the slots of works that are gone, one after the other. Says whether nothing of them is left. What another window has,
 * or what can't be reached, stays for the next visit.
 */
export async function emptySlots(records: Records, signal: AbortSignal): Promise<boolean> {
  let all = true;
  for (const { n, key } of await records.slots()) {
    if (key !== GONE) continue;
    if (signal.aborted) return false;
    // This one goes on when a work starts meanwhile: a late answer of the server would hit the next work here.
    const done = await visit(n, records, async (keeper, before) => {
      if (before?.key !== GONE) return;
      await keeper.open(performance.now() + PATIENCE);
      await alone(keeper);
      await empty(keeper);
      await records.putSlot({ n, key: null, usedAt: '', protocol: PROTOCOL });
    });
    all &&= done;
  }
  return all;
}

/** Brings the worker to every slot, one after the other, so that works start without a network later. */
export async function prepareSlots(records: Records, signal: AbortSignal): Promise<void> {
  const known = await records.slots();
  const ready = new Set(known.filter(({ protocol }) => protocol === PROTOCOL).map(({ n }) => n));
  for (let n = 0; n < SLOTS; n++) {
    if (ready.has(n)) continue;
    if (signal.aborted) return;
    await visit(n, records, async (keeper, before) => {
      signal.addEventListener('abort', () => keeper.remove(), { once: true });
      await keeper.open(performance.now() + PATIENCE);
      if (!signal.aborted)
        await records.putSlot({ key: null, usedAt: '', ...before, n, protocol: PROTOCOL });
    });
  }
}
