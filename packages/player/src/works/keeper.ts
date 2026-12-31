// The first page at a work's address, in a frame that nobody sees. It brings the worker there, removes what the last work
// left, and stays: when the browser stops the worker and starts it again, this page connects it with the player anew. A work
// can reach nothing with it that it can't have anyway.
import {
  CLEAR,
  type FromKeeper,
  type Job,
  KEEPER,
  PROTOCOL,
  type ToKeeper,
  WORKER,
  playerOrigin,
} from './protocol.js';

type Told = FromKeeper extends infer One ? (One extends unknown ? Omit<One, 'ayr'> : never) : never;

const player = playerOrigin(location.origin);
const say = (message: Told, transfer: Transferable[] = []) =>
  parent.postMessage({ ayr: 'keeper', ...message }, player, transfer);
const wait = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

/** The newest worker that can be had. Without a network it is the one that is there. */
async function worker(): Promise<ServiceWorker> {
  const container = navigator.serviceWorker;
  let registration: ServiceWorkerRegistration | undefined;
  try {
    registration = await container.register(WORKER, { scope: '/', updateViaCache: 'none' });
  } catch (error) {
    registration = await container.getRegistration('/');
    if (!registration?.active) throw error;
  }
  const next = registration.installing ?? registration.waiting;
  if (next) {
    const settled = new Promise<void>((done) => {
      const look = () => /^(activated|redundant)$/.test(next.state) && done();
      next.addEventListener('statechange', look);
      look();
    });
    await Promise.race([settled, wait(10_000)]);
  }
  // Firefox has no controller for a page that came from the network, so the registration says who it is.
  return (await container.ready).active!;
}

const ask = <T>(active: ServiceWorker, question: string): Promise<T> =>
  new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }) => done(data as T);
    active.postMessage(question, [port2]);
  });

/** Every kind of thing that a work can leave: what is there, and how to take it away. */
interface Place {
  names(): Promise<string[]> | string[];
  remove(name: string): unknown;
}

const root = () => navigator.storage.getDirectory();
const buckets = (
  navigator as { storageBuckets?: { keys(): Promise<string[]>; delete(name: string): unknown } }
).storageBuckets;

const PLACES: Record<string, Place> = {
  localStorage: {
    names: () => Object.keys(localStorage),
    remove: (name) => localStorage.removeItem(name),
  },
  sessionStorage: {
    names: () => Object.keys(sessionStorage),
    remove: (name) => sessionStorage.removeItem(name),
  },
  database: {
    names: async () => (await indexedDB.databases()).map(({ name }) => name!),
    remove: (name) =>
      new Promise((done) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = request.onerror = done;
        // Something still has it open. The browser goes on when that is gone, and here it counts as left.
        setTimeout(done, 3000);
      }),
  },
  cache: { names: () => caches.keys(), remove: (name) => caches.delete(name) },
  file: {
    names: async () => {
      const names: string[] = [];
      for await (const name of (
        (await root()) as unknown as { keys(): AsyncIterable<string> }
      ).keys())
        names.push(name);
      return names;
    },
    remove: async (name) => (await root()).removeEntry(name, { recursive: true }),
  },
  bucket: { names: () => buckets?.keys() ?? [], remove: (name) => buckets!.delete(name) },
  worker: {
    names: async () =>
      (await navigator.serviceWorker.getRegistrations())
        .map(({ scope }) => scope)
        .filter((scope) => scope !== `${location.origin}/`),
    remove: async (scope) => (await navigator.serviceWorker.getRegistration(scope))?.unregister(),
  },
};

/** The names of the cookies that this page can see. */
const cookies = () =>
  document.cookie
    .split('; ')
    .filter(Boolean)
    .map((text) => (text.includes('=') ? text.slice(0, text.indexOf('=')) : ''));

/** Takes away those that this page can see. A cookie goes only when all that it was made with is named again. */
function takeCookies() {
  const labels = location.hostname.split('.');
  const domains = [...labels.map((_, at) => `; domain=${labels.slice(at).join('.')}`), ''];
  for (const path of ['/', '/__ayr', '/__ayr/', KEEPER])
    for (const more of ['; secure; samesite=none', '; secure; samesite=none; partitioned', ''])
      for (const domain of domains) {
        const names = cookies();
        if (!names.length) return;
        for (const name of names)
          document.cookie = `${name}=x; max-age=0; path=${path}${domain}${more}`;
      }
}

/** Removes everything that is in a place, and gives the names of what is still there. */
async function empty({ names, remove }: Place): Promise<string[]> {
  // A place that the browser closes to this page is closed to works too.
  const there = async () => {
    try {
      return await names();
    } catch {
      return [];
    }
  };
  for (const name of await there())
    try {
      await remove(name);
    } catch {
      // It is still there then.
    }
  return there();
}

async function noCookies(): Promise<string[]> {
  // The server's answer takes all, also those of other paths. Without a network, the ones that are seen have to do.
  const ask = () =>
    Promise.race([
      fetch(CLEAR + crypto.randomUUID(), { cache: 'no-store' }).catch(() => null),
      wait(navigator.onLine ? 3000 : 0),
    ]);
  await ask();
  if (cookies().length) {
    // It refuses a request with too many of them.
    takeCookies();
    await ask();
  }
  return cookies();
}

const JOBS: Record<Job, (active: ServiceWorker) => Promise<string[]>> = {
  alone: (active) => ask(active, 'others'),
  cookies: noCookies,
  async clear() {
    const left = (await noCookies()).map((name) => `cookie ${name}`);
    for (const [kind, place] of Object.entries(PLACES))
      for (const name of await empty(place)) left.push(`${kind} ${name}`);
    return left;
  },
};

async function begin() {
  if (!navigator.serviceWorker) throw new Error('no-worker');
  navigator.serviceWorker.addEventListener('message', ({ data, ports }) => {
    if (data === 'line' && ports[0]) say({ is: 'line' }, [ports[0]]);
  });
  navigator.serviceWorker.startMessages();
  const active = await worker();
  addEventListener('message', async ({ source, origin, data }) => {
    if (source !== parent || origin !== player) return;
    const { ayr, id, do: job } = (data ?? {}) as ToKeeper;
    if (ayr !== 'keeper' || !Object.hasOwn(JOBS, job)) return;
    say({ is: 'done', id, left: await JOBS[job](active) });
  });
  const protocol = await ask<number>(active, 'protocol');
  // This page comes from the worker, and the worker can have been replaced just now.
  say({ is: 'ready', protocol: protocol === PROTOCOL ? protocol : -1 });
}

if (parent !== window)
  begin().catch((error) => say({ is: 'failed', why: String(error?.message ?? error) }));
