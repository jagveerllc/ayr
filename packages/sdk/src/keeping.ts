// Saves and settings on the device, by the rules of the specification. A player keeps them in a database of the browser,
// and a work without a player in its own storage.
import type { Services } from './answers.js';
import { MOST, type SaveInfo, type Settings, bytesOf, inTurn, isSame, refuse } from './forms.js';

/** The values of one work, by their names. A value that isn't there is `undefined`. */
export interface Store {
  get(name: string): unknown;
  /** The names that begin with `start`. */
  names(start: string): Promise<string[]> | string[];
  set(name: string, value: unknown): void;
  delete(name: string): void;
}

/** A place on the device for the values of one work. */
export interface Shelf {
  /**
   * Runs a job that nothing gets in between of, and is done when what it wrote is stored. When the job fails, nothing of
   * it is. The job waits for nothing but `values`.
   */
  use<T>(job: (values: Store) => Promise<T>): Promise<T>;
}

/** A save, without its data. `sent` is the revision that came with it. */
interface SaveRecord extends Omit<SaveInfo, 'slot'> {
  sent: number | null;
}

/** A player keeps at least 10 saves for each work. */
const MOST_SAVES = 50;

export function keepSaves(
  shelf: Shelf,
  savedBy: string,
  now = () => new Date().toISOString()
): NonNullable<Services['saves']> {
  const about = (slot: string, { revision, savedAt, savedBy }: SaveRecord) => ({
    slot,
    revision,
    savedAt,
    savedBy,
  });
  const kept = async (values: Store, slot: string) =>
    (await values.get(`save/${slot}`)) as SaveRecord | undefined;

  return {
    list: () =>
      shelf.use(async (values) => {
        const all: SaveInfo[] = [];
        for (const name of await values.names('save/')) {
          const slot = name.slice('save/'.length);
          all.push(about(slot, (await kept(values, slot))!));
        }
        return all;
      }),
    load: (slot) =>
      shelf.use(async (values) => {
        const save = await kept(values, slot);
        return save ? { ...about(slot, save), data: await values.get(`data/${slot}`) } : null;
      }),
    save: (slot, data, revision) =>
      shelf.use(async (values) => {
        const stored = await kept(values, slot);
        // The answer to the same request got lost, so it comes again (MSG-15).
        if (stored?.sent === revision && isSame(data, await values.get(`data/${slot}`)))
          return about(slot, stored);
        if (revision !== (stored?.revision ?? null))
          refuse('conflict', 'There is another save in this slot. Load it first.');
        if (!stored && (await values.names('save/')).length >= MOST_SAVES)
          refuse('full', 'There is no room for another save.');
        // One number for all slots, so it is also larger than those of a save that was deleted (MSG-13).
        const next = (((await values.get('revision')) as number | undefined) ?? 0) + 1;
        const save: SaveRecord = { revision: next, savedAt: now(), savedBy, sent: revision };
        values.set('revision', next);
        values.set(`save/${slot}`, save);
        values.set(`data/${slot}`, data);
        return about(slot, save);
      }),
    delete: (slot, revision) =>
      shelf.use(async (values) => {
        const stored = await kept(values, slot);
        if (stored && revision !== stored.revision)
          refuse('conflict', 'There is another save in this slot. Load it first.');
        values.delete(`save/${slot}`);
        values.delete(`data/${slot}`);
      }),
  };
}

export function keepSettings(shelf: Shelf): NonNullable<Services['settings']> {
  const stored = async (values: Store) =>
    ((await values.get('settings')) as Settings | undefined) ?? {};
  return {
    load: () => shelf.use(stored),
    update: (changes) =>
      shelf.use(async (values) => {
        const settings = { ...(await stored(values)) };
        for (const [key, value] of Object.entries(changes))
          if (value === null) delete settings[key];
          else settings[key] = value;
        if (
          Object.keys(settings).length > MOST.settings ||
          bytesOf(JSON.stringify(settings)) > MOST.settingsBytes
        )
          refuse('too-large', 'A work has at most 32 settings with 4 KiB of JSON.');
        values.set('settings', settings);
        return settings;
      }),
  };
}

/** What a `map` of values needs to be a shelf: jobs one after the other, and nothing written when one fails. */
export function shelfOn(map: {
  get(name: string): unknown;
  names(): Iterable<string>;
  /** Writes all of it. `undefined` takes a value away. */
  write(changes: Map<string, unknown>): void;
}): Shelf {
  const run = inTurn();
  return {
    use: (job) =>
      run(async () => {
        const changes = new Map<string, unknown>();
        const get = (name: string) => (changes.has(name) ? changes.get(name) : map.get(name));
        const result = await job({
          get,
          names: (start) =>
            [...new Set([...map.names(), ...changes.keys()])].filter(
              (name) => name.startsWith(start) && get(name) !== undefined
            ),
          set: (name, value) => changes.set(name, value),
          delete: (name) => changes.set(name, undefined),
        });
        map.write(changes);
        return result;
      }),
  };
}
