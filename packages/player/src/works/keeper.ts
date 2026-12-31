// The first page at a work's address, in a frame that nobody sees. It brings the worker there, removes what the last work
// left, and stays: when the browser stops the worker and starts it again, this page connects it with the player anew. A work
// can reach nothing with it that it can't have anyway.
import { askServer } from './clear.js';
import {
  CLEAR,
  type FromKeeper,
  type Job,
  KEEPER,
  PROTOCOL,
  type ToKeeper,
  WIPE,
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
  return registration.active ?? (await container.ready).active!;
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

/** What newer browsers have besides. */
type Registration = ServiceWorkerRegistration & {
  cookies?: { getSubscriptions(): Promise<object[]>; unsubscribe(all: object[]): Promise<void> };
  backgroundFetch?: {
    getIds(): Promise<string[]>;
    get(id: string): Promise<{ abort(): Promise<boolean> } | undefined>;
  };
};

/** Places that belong to the registration of the player's own worker, which stays for a start without a network. */
const ofRegistration = (
  places: Record<
    string,
    {
      names(own: Registration): Promise<string[]> | string[];
      remove(own: Registration, name: string): unknown;
    }
  >
): Record<string, Place> => {
  const own = async () => (await navigator.serviceWorker.getRegistration('/')) as Registration;
  return Object.fromEntries(
    Object.entries(places).map(([kind, { names, remove }]) => [
      kind,
      { names: async () => names(await own()), remove: async (name) => remove(await own(), name) },
    ])
  );
};

/** `Object.keys` leaves out a key like `length`, which a storage has itself. */
const keysOf = (storage: Storage) =>
  Array.from({ length: storage.length }, (_, n) => storage.key(n)!);

/** What Chrome still has of an older way to keep files, for a while (0) and for good (1). It isn't in the types any more. */
type OldEntry = FileSystemEntry & {
  remove(done: () => void, fail: (error: unknown) => void): void;
  removeRecursively?(done: () => void, fail: (error: unknown) => void): void;
};
function oldFiles(kind: 0 | 1): Place {
  const { webkitRequestFileSystem: open } = window as {
    webkitRequestFileSystem?: (
      kind: number,
      size: number,
      done: (system: FileSystem) => void,
      fail: (error: unknown) => void
    ) => void;
  };
  const entries = async () => {
    const all: OldEntry[] = [];
    if (!open) return all;
    const { root } = await new Promise<FileSystem>((done, fail) => open(kind, 0, done, fail));
    const reader = root.createReader();
    // It gives a part of them each time, and none at the end.
    for (let part; !part || part.length; all.push(...part))
      part = await new Promise<OldEntry[]>((done, fail) =>
        reader.readEntries((found) => done(found as OldEntry[]), fail)
      );
    return all;
  };
  return {
    names: async () => (await entries()).map(({ name }) => name),
    remove: async (name) => {
      const entry = (await entries()).find((one) => one.name === name);
      if (!entry) return;
      await new Promise<void>((done, fail) =>
        entry.removeRecursively ? entry.removeRecursively(done, fail) : entry.remove(done, fail)
      );
    },
  };
}

const PLACES: Record<string, Place> = {
  localStorage: {
    names: () => keysOf(localStorage),
    remove: (name) => localStorage.removeItem(name),
  },
  sessionStorage: {
    names: () => keysOf(sessionStorage),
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
  'file for a while': oldFiles(0),
  'file for good': oldFiles(1),
  bucket: { names: () => buckets?.keys() ?? [], remove: (name) => buckets!.delete(name) },
  ...ofRegistration({
    'header of the worker': {
      names: async ({ navigationPreload: preload }) => {
        const { enabled, headerValue } = await preload.getState();
        return enabled || headerValue !== 'true' ? [headerValue!] : [];
      },
      remove: async ({ navigationPreload: preload }) => {
        await preload.setHeaderValue('true');
        await preload.disable();
      },
    },
    'subscription to cookies': {
      names: async ({ cookies }) =>
        ((await cookies?.getSubscriptions()) ?? []).map((one) => JSON.stringify(one)),
      remove: ({ cookies }, one) => cookies!.unsubscribe([JSON.parse(one)]),
    },
    'background fetch': {
      names: async ({ backgroundFetch: fetches }) => (await fetches?.getIds()) ?? [],
      remove: async ({ backgroundFetch: fetches }, id) => (await fetches!.get(id))?.abort(),
    },
    'address of the worker': {
      names: ({ active }) =>
        active!.scriptURL === `${location.origin}${WORKER}` ? [] : [active!.scriptURL],
      // Only the next one can take its place.
      remove: () => {},
    },
  }),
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

/** Takes away what the server's answer can, and says whether there was one. Without it, the cookies that are seen have to do. */
async function byServer(address: typeof CLEAR | typeof WIPE): Promise<boolean> {
  const answered = await askServer(address);
  if (!cookies().length) return answered;
  // It refuses a request with too many of them.
  takeCookies();
  return askServer(address);
}

/** Everything goes in two ways: the server's, which also takes what this page can't name, and one that needs no network. */
async function clear(): Promise<string[]> {
  const answered = (await byServer(CLEAR)) && (await byServer(WIPE));
  const left = cookies().map((name) => `cookie ${name}`);
  if (answered) {
    // The worker comes anew, and with it everything that a browser keeps for one. Safari leaves the old one there, and Chrome
    // gives it back to a page that takes it away and asks for it again.
    await (await navigator.serviceWorker.getRegistration('/'))?.unregister();
    active = await worker();
  }
  for (const [kind, place] of Object.entries(PLACES))
    for (const name of await empty(place)) left.push(`${kind} ${name}`);
  return left;
}

/** The worker that this page has brought. */
let active: ServiceWorker;

const JOBS: Record<Job, () => Promise<string[]>> = {
  alone: () => ask(active, 'others'),
  cookies: async () => {
    await byServer(CLEAR);
    return cookies();
  },
  clear,
};

async function begin() {
  say({ is: 'here' });
  if (!navigator.serviceWorker) throw new Error('no-worker');
  navigator.serviceWorker.addEventListener('message', ({ data, ports }) => {
    if (data === 'line' && ports[0]) say({ is: 'line' }, [ports[0]]);
  });
  navigator.serviceWorker.startMessages();
  active = await worker();
  addEventListener('message', async ({ source, origin, data }) => {
    if (source !== parent || origin !== player) return;
    const { ayr, id, do: job } = (data ?? {}) as ToKeeper;
    if (ayr !== 'keeper' || !Object.hasOwn(JOBS, job)) return;
    // A place that fails isn't empty.
    const left = await JOBS[job]().catch((error) => [String(error)]);
    say({ is: 'done', id, left });
  });
  const protocol = await ask<number>(active, 'protocol');
  // This page comes from the worker, and the worker can have been replaced just now.
  say({ is: 'ready', protocol: protocol === PROTOCOL ? protocol : -1 });
}

if (parent !== window)
  begin().catch((error) => say({ is: 'failed', why: String(error?.message ?? error) }));
