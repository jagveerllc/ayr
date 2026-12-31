// The player's half of the messages (spec/messages.md, version 1), with everything a person did kept in memory.
//
// It runs in the page around the work and has nothing of a browser in it, so the tests can call it directly.
import type { Contents } from '../work.js';

/** What a work remembers about a person. */
export interface Progress {
  saves: Record<string, Save>;
  /** The last revision of each slot, also of those that were deleted. */
  revisions: Record<string, number>;
  settings: Record<string, Setting>;
  scores: Record<string, number>;
  achievements: Record<string, string>;
}

type Setting = string | number | boolean;

interface Save {
  data: unknown;
  revision: number;
  savedAt: string;
  savedBy: string;
  /** The revision that was sent with it. */
  sent: number | null;
}

export const noProgress = (): Progress => ({
  saves: {},
  revisions: {},
  settings: {},
  scores: {},
  achievements: {},
});

export const SERVICES = ['saves', 'settings', 'scores', 'achievements', 'person'];

/** A request that is answered with `error`. */
class Refusal extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

const refuse = (code: string, message: string): never => {
  throw new Refusal(code, message);
};

type Values = Record<string, unknown>;

export const isObject = (value: unknown): value is Values =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const MOST_SAVES = 50;
const MOST_SAVE = 2 ** 20;
const MOST_DEPTH = 60;

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

/** Whether a value is JSON that every player keeps: whole texts, and nested up to `deep`. A browser can send more. */
export function isJson(value: unknown, deep = MOST_DEPTH): boolean {
  if (typeof value === 'string') return isWhole(value);
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object') return typeof value === 'boolean';
  if (value === null) return true;
  if (deep === 0) return false;
  // A hole in a list is `undefined` here.
  if (Array.isArray(value)) return Array.from(value).every((part) => isJson(part, deep - 1));
  return (
    Object.prototype.toString.call(value) === '[object Object]' &&
    Object.entries(value).every(([name, part]) => isWhole(name) && isJson(part, deep - 1))
  );
}

/** Whether a text has no half of a surrogate pair. */
const isWhole = (text: string) => !/\p{Surrogate}/u.test(text);

/** A member of its own: a slot can have the name `constructor`. */
const own = <T>(map: Record<string, T>, name: string): T | undefined =>
  Object.hasOwn(map, name) ? map[name] : undefined;

/** Whether two values are the same JSON, in whatever order their members are. */
function same(one: unknown, other: unknown): boolean {
  if (typeof one !== 'object' || typeof other !== 'object' || !one || !other) return one === other;
  const names = Object.keys(one);
  return (
    Array.isArray(one) === Array.isArray(other) &&
    names.length === Object.keys(other).length &&
    names.every(
      (name) => Object.hasOwn(other, name) && same((one as Values)[name], (other as Values)[name])
    )
  );
}

/** Answers the requests of one work. `progress` is changed in place. */
export function createServices(
  contents: Contents,
  progress: Progress,
  { preview = false, now = () => new Date().toISOString() } = {}
) {
  const savedBy = contents.version ?? '0.0.0';

  const slotOf = ({ slot }: Values) =>
    typeof slot === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(slot)
      ? slot
      : refuse(
          'invalid',
          'slot has 1 to 64 letters, digits, _ or -, and begins with a letter or a digit.'
        );

  const revisionOf = ({ revision }: Values) =>
    revision === null || (Number.isInteger(revision) && (revision as number) >= 1)
      ? (revision as number | null)
      : refuse('invalid', 'revision is a whole number from 1 on, or null for an empty slot.');

  const named = <T extends { id: string }>(all: T[] | undefined, id: unknown, kind: string): T =>
    typeof id !== 'string'
      ? refuse('invalid', `The ${kind} is a text.`)
      : (all?.find((one) => one.id === id) ??
        refuse('not-found', `There is no ${kind} ${id.slice(0, 80)} in ayr.json.`));

  const boardOf = ({ board }: Values) => named(contents.boards, board, 'board');

  const about = (slot: string, { revision, savedAt, savedBy }: Save) => ({
    slot,
    revision,
    savedAt,
    savedBy,
  });

  const best = (board: string) => own(progress.scores, board) ?? null;

  const requests: Record<string, (given: Values) => unknown> = {
    'saves.list': () => ({
      saves: Object.entries(progress.saves).map(([slot, save]) => about(slot, save)),
    }),
    'saves.load': (given) => {
      const slot = slotOf(given);
      const save = own(progress.saves, slot);
      return save ? { ...about(slot, save), data: save.data } : null;
    },
    'saves.save': (given) => {
      const slot = slotOf(given);
      const revision = revisionOf(given);
      const { data } = given;
      if (!isJson(data)) refuse('invalid', `data is JSON, nested up to ${MOST_DEPTH} deep.`);
      if (bytes(data) > MOST_SAVE) refuse('too-large', 'A save has at most 1 MiB.');
      const stored = own(progress.saves, slot);
      // The answer to the same request got lost, so it comes again (MSG-15).
      if (stored && revision === stored.sent && same(data, stored.data)) return about(slot, stored);
      if (revision !== (stored?.revision ?? null)) refuse('conflict', 'There is a newer save.');
      if (!stored && Object.keys(progress.saves).length >= MOST_SAVES)
        refuse('full', 'There is no room for another save.');
      const next = (own(progress.revisions, slot) ?? 0) + 1;
      progress.revisions[slot] = next;
      const save = {
        data: structuredClone(data),
        revision: next,
        savedAt: now(),
        savedBy,
        sent: revision,
      };
      return about(slot, (progress.saves[slot] = save));
    },
    'saves.delete': (given) => {
      const slot = slotOf(given);
      const revision = revisionOf(given);
      const stored = own(progress.saves, slot);
      if (stored && revision !== stored.revision) refuse('conflict', 'There is a newer save.');
      delete progress.saves[slot];
      return null;
    },
    'settings.load': () => ({ settings: { ...progress.settings } }),
    'settings.update': ({ changes }) => {
      if (!isObject(changes)) return refuse('invalid', 'changes is an object.');
      const settings = { ...progress.settings };
      for (const [key, value] of Object.entries(changes)) {
        if (!/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(key))
          refuse('invalid', `${key.slice(0, 40)} can't be the key of a setting.`);
        const right =
          value === null ||
          (typeof value !== 'object' &&
            isJson(value) &&
            // Characters, not halves of them. No character has more than two.
            (typeof value !== 'string' || (value.length <= 256 && [...value].length <= 128)));
        if (!right) refuse('invalid', `The value of ${key} can't be a setting.`);
        if (value === null) delete settings[key];
        else settings[key] = value as Setting;
      }
      if (Object.keys(settings).length > 32 || bytes(settings) > 4096)
        refuse('too-large', 'A work has at most 32 settings with 4 KiB.');
      progress.settings = settings;
      return { settings: { ...settings } };
    },
    'scores.submit': (given) => {
      const { id, order } = boardOf(given);
      const score = given['score'] as number;
      if (!Number.isInteger(score) || Math.abs(score) > 1e12)
        refuse('invalid', 'score is a whole number from -10^12 to 10^12.');
      const before = best(id);
      const improved = before === null || (order === 'lowest' ? score < before : score > before);
      if (improved) progress.scores[id] = score;
      return { best: best(id), improved };
    },
    'scores.mine': (given) => {
      const score = best(boardOf(given).id);
      return { best: score, rank: score === null ? null : 1 };
    },
    'scores.top': (given) => {
      const score = best(boardOf(given).id);
      return { entries: score === null ? [] : [{ name: null, score, rank: 1, me: true }] };
    },
    'achievements.unlock': (given) => {
      const { id } = named(contents.achievements, given['id'], 'achievement');
      const before = own(progress.achievements, id);
      const unlockedAt = before ?? (progress.achievements[id] = now());
      return { id, unlockedAt, new: before === undefined };
    },
    'achievements.list': () => ({
      achievements: (contents.achievements ?? []).map(({ id }) => ({
        id,
        unlockedAt: own(progress.achievements, id) ?? null,
      })),
    }),
    'person.get': () => ({ name: null }),
  };

  return {
    /** The services that answer now, for the welcome. */
    names: preview ? [] : SERVICES,
    /** The answer to a request: `result` or `error`. */
    answer(request: string, given: unknown = {}): { result: unknown } | { error: object } {
      const known = Object.hasOwn(requests, request) ? requests[request] : undefined;
      try {
        if (!known) return refuse('unsupported', `This player doesn't know ${request}.`);
        if (preview) return refuse('unavailable', 'Progress is closed in a preview (PRE-4).');
        if (!isObject(given)) return refuse('invalid', 'with is an object.');
        return { result: known(given) };
      } catch (error) {
        if (!(error instanceof Refusal)) throw error;
        return { error: { code: error.code, message: error.message } };
      }
    },
  };
}
