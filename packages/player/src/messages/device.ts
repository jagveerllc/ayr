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

/** A database of the browser with a shelf for each work. */
export interface Shelves {
  /** The shelf of the file with this fingerprint (ID-7). */
  shelf(fingerprint: string): Shelf;
  close(): void;
}

/** Opens the database, or fails when the browser keeps nothing here, as in some private windows. */
export async function openShelves(name = 'ayrport-progress'): Promise<Shelves> {
  const opening = indexedDB.open(name, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
  const database = await done(opening);
  // Another window of a later player may want to change it.
  database.onversionchange = () => database.close();

  const use = async <T>(work: string, job: (values: Store) => Promise<T>): Promise<T> => {
    const transaction = database.transaction(STORE, 'readwrite');
    const stored = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    // The job can fail before.
    stored.catch(() => {});
    const store = transaction.objectStore(STORE);
    let result: T;
    try {
      result = await job({
        get: (name) => done(store.get([work, name])),
        names: async (start) => {
          const range = IDBKeyRange.bound([work, start], [work, `${start}\uffff`]);
          return (await done(store.getAllKeys(range))).map((key) => (key as string[])[1]!);
        },
        set: (name, value) => void store.put(value, [work, name]),
        delete: (name) => void store.delete([work, name]),
      });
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

  return {
    shelf: (fingerprint) => ({
      use: async (job) => {
        try {
          return await use(fingerprint, job);
        } catch (error) {
          if (error instanceof DOMException && error.name === 'QuotaExceededError')
            throw new RequestError('unavailable', 'The device has no space for it.');
          throw error;
        }
      },
    }),
    close: () => database.close(),
  };
}
