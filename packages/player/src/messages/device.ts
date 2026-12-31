// What a player without a server does for a work: everything stays on the device, by the rules of the specification.
import {
  RequestError,
  type Services,
  type Shelf,
  type Store,
  keepSaves,
  keepSettings,
  shelfOn,
} from '@jagveerllc/ayrport-sdk/messages';

type Scores = NonNullable<Services['scores']>;
type Achievements = NonNullable<Services['achievements']>;

const time = () => new Date().toISOString();

function keepScores(shelf: Shelf): Scores {
  const best = async (values: Store, board: string) =>
    ((await values.get(`score/${board}`)) as number | undefined) ?? null;
  const mine: Scores['mine'] = async ({ id }) => {
    const score = await shelf.use((values) => best(values, id));
    // Nobody else is here (MSG-18).
    return { best: score, rank: score === null ? null : 1 };
  };
  return {
    submit: ({ id, order }, score) =>
      shelf.use(async (values) => {
        const before = await best(values, id);
        const improved = before === null || (order === 'lowest' ? score < before : score > before);
        if (improved) values.set(`score/${id}`, score);
        return { best: improved ? score : before, improved };
      }),
    mine,
    top: async (board) => {
      const { best: score } = await mine(board);
      return score === null ? [] : [{ name: null, score, rank: 1, me: true }];
    },
  };
}

const keepAchievements = (shelf: Shelf, now: () => string): Achievements => ({
  unlock: (id) =>
    shelf.use(async (values) => {
      const before = (await values.get(`achievement/${id}`)) as string | undefined;
      const unlockedAt = before ?? now();
      if (before === undefined) values.set(`achievement/${id}`, unlockedAt);
      return { unlockedAt, new: before === undefined };
    }),
  list: () =>
    shelf.use(async (values) => {
      const all = [];
      for (const name of await values.names('achievement/'))
        all.push({
          id: name.slice('achievement/'.length),
          unlockedAt: (await values.get(name)) as string,
        });
      return all;
    }),
});

/** Saves, settings, scores and achievements on a shelf, for the version of the work with this contents list. */
export const deviceServices = (
  shelf: Shelf,
  { version }: { version: string },
  now = time
): Services => ({
  saves: keepSaves(shelf, version, now),
  settings: keepSettings(shelf),
  scores: keepScores(shelf),
  achievements: keepAchievements(shelf, now),
});

/** A shelf that is gone with the page. `values` can be there before, and has what was written after it. */
export const memoryShelf = (values: Map<string, unknown> = new Map()): Shelf =>
  shelfOn({
    get: (name) => values.get(name),
    names: () => values.keys(),
    write: (changes) => {
      for (const [name, value] of changes)
        if (value === undefined) values.delete(name);
        else values.set(name, value);
    },
  });

const STORE = 'progress';

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Whose progress it is, as the file says it: what a question about it shows (ID-8). */
export interface Owner {
  id: string;
  version: string;
  title: string;
  /** The language of the title. */
  language: string;
  creators: string[];
}

/** The progress of a work that is there. `savedAt` is the time of the last change. */
export interface Kept extends Owner {
  fingerprint: string;
  savedAt: string;
}

/** A database of the browser with a shelf for each work. */
export interface Shelves {
  /** The shelf of the file with this fingerprint (ID-7). Only one with an `owner` is in the list. */
  shelf(fingerprint: string, owner?: Owner): Shelf;
  /** The works with progress, that with the last change first (ID-12). */
  list(): Promise<Kept[]>;
  /** Whether this file has progress, or began fresh although another one had some: then nobody asks again (ID-13). */
  began(fingerprint: string): Promise<boolean>;
  /** The file begins fresh. */
  begin(fingerprint: string, owner: Owner): Promise<void>;
  /** Gives a file a copy of the progress of another one, in the place of its own. The other one keeps it (ID-9). */
  copy(from: string, to: string, owner: Owner): Promise<void>;
  /** All that there is, by its names, such as `save/main`. */
  values(fingerprint: string): Promise<Map<string, unknown>>;
  /** Puts these values in the place of what is there. `savedAt` is the time of their last change, when it isn't now. */
  replace(
    fingerprint: string,
    owner: Owner,
    values: ReadonlyMap<string, unknown>,
    savedAt?: string
  ): Promise<void>;
  delete(fingerprint: string): Promise<void>;
  /** Takes away all that every work has. */
  clear(): Promise<void>;
  close(): void;
}

/** What a shelf has besides the work's own values: its owner, with the time of the last change. */
const OWNER = 'owner';
/** A shelf with nothing else has no progress. The number of the last revision stays when all saves are deleted. */
const isProgress = (name: string) => name !== OWNER && name !== 'revision';

/** Opens the database, or fails when the browser keeps nothing here, as in some private windows. */
export async function openShelves(name = 'ayrport-progress', now = time): Promise<Shelves> {
  const opening = indexedDB.open(name, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
  const database = await done(opening);
  // Another window of a later player may want to change it.
  database.onversionchange = () => database.close();

  /** Runs a job in one transaction, and is done when what it wrote is stored. */
  const run = async <T>(job: (store: IDBObjectStore) => Promise<T>): Promise<T> => {
    const transaction = database.transaction(STORE, 'readwrite');
    const stored = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    // The job can fail before.
    stored.catch(() => {});
    let result: T;
    try {
      result = await job(transaction.objectStore(STORE));
    } catch (error) {
      try {
        transaction.abort();
      } catch {
        // It is over already.
      }
      throw error;
    }
    await stored;
    return result;
  };
  const range = (work: string, start = '') =>
    IDBKeyRange.bound([work, start], [work, `${start}\uffff`]);

  const use = <T>(
    work: string,
    owner: Owner | undefined,
    job: (values: Store) => Promise<T>
  ): Promise<T> =>
    run(async (store) => {
      let changed = false;
      const result = await job({
        get: (name) => done(store.get([work, name])),
        names: async (start) =>
          (await done(store.getAllKeys(range(work, start)))).map((key) => (key as string[])[1]!),
        set: (name, value) => {
          changed = true;
          store.put(value, [work, name]);
        },
        delete: (name) => {
          changed = true;
          store.delete([work, name]);
        },
      });
      if (changed && owner) store.put({ ...owner, savedAt: now() }, [work, OWNER]);
      return result;
    });
  const valuesOf = async (store: IDBObjectStore, work: string) => {
    const [keys, values] = await Promise.all([
      done(store.getAllKeys(range(work))),
      done(store.getAll(range(work))),
    ]);
    return new Map(keys.map((key, at) => [(key as string[])[1]!, values[at] as unknown]));
  };
  const put = (store: IDBObjectStore, work: string, values: Iterable<[string, unknown]>) => {
    store.delete(range(work));
    for (const [name, value] of values) store.put(value, [work, name]);
  };

  return {
    shelf: (fingerprint, owner) => ({
      use: async (job) => {
        try {
          return await use(fingerprint, owner, job);
        } catch (error) {
          if (error instanceof DOMException && error.name === 'QuotaExceededError')
            throw new RequestError('unavailable', 'The device has no space for it.');
          throw error;
        }
      },
    }),
    list: () =>
      run(async (store) => {
        const works = new Set<string>();
        for (const key of await done(store.getAllKeys())) {
          const [work, name] = key as [string, string];
          if (isProgress(name)) works.add(work);
        }
        const all = await Promise.all(
          [...works].map(async (fingerprint) => ({
            fingerprint,
            owner: (await done(store.get([fingerprint, OWNER]))) as Omit<Kept, 'fingerprint'>,
          }))
        );
        return all
          .filter(({ owner }) => owner)
          .map(({ fingerprint, owner }) => ({ ...owner, fingerprint }))
          .sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
      }),
    began: (fingerprint) =>
      run(async (store) => (await done(store.getAllKeys(range(fingerprint)))).length > 0),
    begin: (fingerprint, owner) =>
      run(async (store) => void store.put({ ...owner, savedAt: now() }, [fingerprint, OWNER])),
    copy: (from, to, owner) =>
      run(async (store) => {
        const values = await valuesOf(store, from);
        const before = values.get(OWNER) as Kept | undefined;
        put(store, to, values.set(OWNER, { ...owner, savedAt: before?.savedAt ?? now() }));
      }),
    values: (fingerprint) =>
      run(async (store) => {
        const values = await valuesOf(store, fingerprint);
        values.delete(OWNER);
        return values;
      }),
    replace: (fingerprint, owner, values, savedAt = now()) =>
      run(async (store) => put(store, fingerprint, [...values, [OWNER, { ...owner, savedAt }]])),
    delete: (fingerprint) => run(async (store) => void store.delete(range(fingerprint))),
    clear: () => run(async (store) => void store.clear()),
    close: () => database.close(),
  };
}
