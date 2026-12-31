// The answers to a work's requests: checks what a stranger's code sends, and asks the services of the player.
import {
  type Achievement,
  RequestError,
  MOST,
  type Save,
  type SaveInfo,
  type Score,
  type Setting,
  type Settings,
  type Values,
  bytesOf,
  isJson,
  isObject,
  refuse,
} from './forms.js';

type Soon<T> = T | Promise<T>;

/** A board of the contents list. */
export interface Board {
  id: string;
  order: 'highest' | 'lowest' | (string & {});
}

/**
 * What a player does for a work. Everything it gets here has been checked. It refuses with a `RequestError`, such as
 * `conflict`, and then nothing has changed. Any other error becomes `failed`, which is also right when nobody knows whether
 * something has (MSG-29). A service that isn't there answers `unavailable`.
 */
export interface Services {
  saves?: {
    list(): Soon<SaveInfo[]>;
    load(slot: string): Soon<Save | null>;
    /**
     * Stores `data` when `revision` is that of the stored save, or `null` and the slot is empty (MSG-13), and also when
     * the same request comes again (MSG-15).
     */
    save(slot: string, data: unknown, revision: number | null): Soon<SaveInfo>;
    delete(slot: string, revision: number | null): Soon<void>;
  };
  settings?: {
    load(): Soon<Settings>;
    /** Changes all of the settings that are named or none, and gives back all there are. `null` removes one. */
    update(changes: Record<string, Setting | null>): Soon<Settings>;
  };
  scores?: {
    /** Keeps the better one of this score and the person's best. */
    submit(board: Board, score: number): Soon<{ best: number; improved: boolean }>;
    mine(board: Board): Soon<{ best: number | null; rank: number | null }>;
    /** The best first. */
    top(board: Board): Soon<Score[]>;
  };
  achievements?: {
    unlock(id: string): Soon<{ unlockedAt: string; new: boolean }>;
    /** Those that are unlocked, in any order. */
    list(): Soon<Achievement[]>;
  };
  person?: {
    /** The name that the person wants to show to this work, or `null` (MSG-21). */
    get(): Soon<{ name: string | null }>;
  };
}

/**
 * Services that the specification doesn't have, by their names: `{ 'example.com:rooms': { join: (given) => … } }`
 * answers `example.com:rooms.join`. What a request brings hasn't been checked.
 */
export type Additions = Record<string, Record<string, (given: Values) => unknown>>;

/** The members of the contents list that the answers need. */
export interface Lists {
  boards?: readonly Board[] | undefined;
  achievements?: readonly { id: string }[] | undefined;
}

export type Answer = { result: unknown } | { error: { code: string; message: string } };

/** The answer after a mistake of the player. The work hears nothing about it. */
export function failed(error: unknown): Answer {
  console.error(error);
  return { error: { code: 'failed', message: 'Something went wrong. Try again.' } };
}

const slotOf = ({ slot }: Values) =>
  typeof slot === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(slot)
    ? slot
    : refuse(
        'invalid',
        'slot has 1 to 64 letters, digits, _ or -, and begins with a letter or a digit.'
      );

const revisionOf = ({ revision }: Values) =>
  revision === null || (Number.isSafeInteger(revision) && (revision as number) >= 1)
    ? (revision as number | null)
    : refuse('invalid', 'revision is a whole number from 1 on, or null for an empty slot.');

function dataOf({ data }: Values) {
  if (!isJson(data)) refuse('invalid', `data is JSON, nested up to ${MOST.depth} deep.`);
  if (bytesOf(JSON.stringify(data)) > MOST.save)
    refuse('too-large', 'A save has at most 1 MiB of JSON.');
  return data;
}

export function changesOf({ changes }: Values) {
  if (!isObject(changes)) return refuse('invalid', 'changes is an object.');
  for (const [key, value] of Object.entries(changes)) {
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(key))
      refuse(
        'invalid',
        `A setting can't have the name ${key.slice(0, 40)}. A name has up to 32 letters, digits, _ or -, and begins with a letter.`
      );
    const right =
      value === null ||
      (typeof value !== 'object' &&
        isJson(value) &&
        // Characters, not halves of them. No character has more than two.
        (typeof value !== 'string' || (value.length <= 256 && [...value].length <= 128)));
    if (!right)
      refuse(
        'invalid',
        `${key} can't have this value. A setting is true, false, a number or a text of up to 128 characters.`
      );
  }
  return changes as Record<string, Setting | null>;
}

const named = <T extends { id: string }>(
  all: readonly T[] | undefined,
  id: unknown,
  kind: string
) =>
  typeof id !== 'string'
    ? refuse('invalid', `The name of the ${kind} is a text.`)
    : (all?.find((one) => one.id === id) ??
      refuse('not-found', `There is no ${kind} ${id.slice(0, 80)} in ayr.json.`));

/** Answers the requests to these services. In a preview, all of them are closed (PRE-4). */
export function createAnswers(
  services: Services,
  {
    lists = {},
    additions = {},
    preview = false,
  }: { lists?: Lists; additions?: Additions; preview?: boolean } = {}
) {
  const has = <N extends keyof Services>(name: N): NonNullable<Services[N]> =>
    (!preview && services[name]) ||
    refuse(
      'unavailable',
      preview ? 'Progress is closed in a preview.' : `This player has no ${name} for this work.`
    );
  const boardOf = ({ board }: Values) => named(lists.boards, board, 'board');

  const requests = new Map<string, (given: Values) => unknown>([
    ['saves.list', async () => ({ saves: await has('saves').list() })],
    ['saves.load', (given) => has('saves').load(slotOf(given))],
    ['saves.save', (given) => has('saves').save(slotOf(given), dataOf(given), revisionOf(given))],
    [
      'saves.delete',
      async (given) => {
        await has('saves').delete(slotOf(given), revisionOf(given));
        return null;
      },
    ],
    ['settings.load', async () => ({ settings: await has('settings').load() })],
    [
      'settings.update',
      async (given) => ({ settings: await has('settings').update(changesOf(given)) }),
    ],
    [
      'scores.submit',
      (given) => {
        const scores = has('scores');
        const board = boardOf(given);
        const score = given['score'] as number;
        if (!Number.isInteger(score) || Math.abs(score) > MOST.score)
          refuse('invalid', 'score is a whole number from -10^12 to 10^12.');
        return scores.submit(board, score);
      },
    ],
    ['scores.mine', (given) => has('scores').mine(boardOf(given))],
    [
      'scores.top',
      async (given) => ({
        entries: (await has('scores').top(boardOf(given))).slice(0, MOST.entries),
      }),
    ],
    [
      'achievements.unlock',
      async (given) => {
        const achievements = has('achievements');
        const { id } = named(lists.achievements, given['id'], 'achievement');
        return { id, ...(await achievements.unlock(id)) };
      },
    ],
    [
      'achievements.list',
      async () => {
        const unlocked = await has('achievements').list();
        const timeOf = (id: string) => unlocked.find((one) => one.id === id)?.unlockedAt ?? null;
        return {
          achievements: (lists.achievements ?? []).map(({ id }) => ({
            id,
            unlockedAt: timeOf(id),
          })),
        };
      },
    ],
    ['person.get', () => has('person').get()],
  ]);
  for (const [name, added] of Object.entries(additions))
    for (const [request, run] of Object.entries(added))
      requests.set(`${name}.${request}`, (given) =>
        preview ? refuse('unavailable', 'This is closed in a preview.') : run(given)
      );

  return {
    /** The services that answer now, for the welcome. */
    names: preview ? [] : [...Object.keys(services), ...Object.keys(additions)],
    async answer(request: string, given: unknown = {}): Promise<Answer> {
      try {
        const run = requests.get(request);
        if (!run) return refuse('unsupported', `This player doesn't know ${request.slice(0, 80)}.`);
        if (!isObject(given)) return refuse('invalid', 'with is an object.');
        return { result: await run(given) };
      } catch (error) {
        if (error instanceof RequestError)
          return { error: { code: error.code, message: error.message } };
        return failed(error);
      }
    },
  };
}
