// What both sides of the messages have in common (spec/messages.md, version 1): their forms, errors and sizes.

/** The versions of the messages that are known here. */
export const VERSIONS = [1];

/**
 * What every player takes (MSG-11, MSG-14, MSG-17). A player of ours takes no more than that, so that a work that is fine
 * in one is fine in all of them.
 */
export const MOST = {
  /** Requests that are open at once. */
  open: 32,
  /** Bytes of JSON in a message. */
  message: 1_200_000,
  /** Bytes of JSON in a save. */
  save: 2 ** 20,
  /** How deep the data of a save is nested. */
  depth: 60,
  settings: 32,
  /** Bytes of JSON of all settings together. */
  settingsBytes: 4096,
  /** Bytes of JSON in the details of `finished`. */
  details: 4096,
  score: 1e12,
  /** Entries in the list of the best scores. */
  entries: 50,
} as const;

export type ErrorCode =
  | 'unsupported'
  | 'unavailable'
  | 'invalid'
  | 'not-found'
  | 'conflict'
  | 'too-large'
  | 'full'
  | 'busy'
  | 'failed';

/** A request that was answered with an error. `code` says which. A later player can have codes that aren't here. */
export class RequestError extends Error {
  override name = 'RequestError';
  constructor(
    readonly code: ErrorCode | (string & {}),
    message: string
  ) {
    super(message);
  }
}

export const refuse = (code: ErrorCode, message: string): never => {
  throw new RequestError(code, message);
};

/** What a player says when a page of a work greets it. */
export interface Welcome {
  version: number;
  player: { name: string; version: string };
  /** What the person reads, by BCP 47. */
  language: string;
  /** The ID of the preview that is open. */
  preview: string | null;
  /** The ID of the chapter to start at. Only the first page after the start gets it. */
  chapter: string | null;
  sound: boolean;
  paused: boolean;
  reducedMotion: boolean;
  /** The services that answer now. */
  services: string[];
}

export interface SaveInfo {
  slot: string;
  revision: number;
  /** The time in UTC, such as `2026-12-31T12:00:00Z`. */
  savedAt: string;
  /** The version of the work that wrote it. */
  savedBy: string;
}

export interface Save extends SaveInfo {
  /** What the work saved. Check it: another version of the work can have written it. */
  data: unknown;
}

export type Setting = string | number | boolean;
export type Settings = Record<string, Setting>;

export interface Score {
  score: number;
  rank: number;
  /** `null` where nobody has a name. */
  name: string | null;
  /** Whether it is the person's own. */
  me: boolean;
}

export interface Achievement {
  id: string;
  /** `null` while it is locked. */
  unlockedAt: string | null;
}

export type Result = 'won' | 'lost' | 'completed';
export const RESULTS: readonly string[] = ['won', 'lost', 'completed'] satisfies Result[];

export type Values = Record<string, unknown>;

export const isObject = (value: unknown): value is Values =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The JSON of a value, or `null` when it has a loop, a BigInt or more depth than there is memory for. */
export function toJson(value: unknown): string | null {
  try {
    return JSON.stringify(value) ?? null;
  } catch {
    return null;
  }
}

/** The bytes of a text in UTF-8. */
export const bytesOf = (text: string) => new TextEncoder().encode(text).length;

/** Whether a text has no half of a surrogate pair. */
const isWhole = (text: string) => !/\p{Surrogate}/u.test(text);

/** Whether a value is JSON that every player keeps: whole texts, and nested up to `depth`. A browser can send more. */
export function isJson(value: unknown, depth: number = MOST.depth): boolean {
  if (typeof value === 'string') return isWhole(value);
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object') return typeof value === 'boolean';
  if (value === null) return true;
  if (depth === 0) return false;
  // A hole in a list is `undefined` here.
  if (Array.isArray(value)) return Array.from(value).every((part) => isJson(part, depth - 1));
  return (
    Object.prototype.toString.call(value) === '[object Object]' &&
    Object.entries(value).every(([name, part]) => isWhole(name) && isJson(part, depth - 1))
  );
}

/** Whether two values are the same JSON, in whatever order their members are. */
export function isSame(one: unknown, other: unknown): boolean {
  if (typeof one !== 'object' || typeof other !== 'object' || !one || !other) return one === other;
  const names = Object.keys(one);
  return (
    Array.isArray(one) === Array.isArray(other) &&
    names.length === Object.keys(other).length &&
    names.every(
      (name) => Object.hasOwn(other, name) && isSame((one as Values)[name], (other as Values)[name])
    )
  );
}

/** Gives a function that runs jobs one after the other. A job that fails doesn't stop the next one. */
export function inTurn() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(job: () => T | Promise<T>): Promise<T> => {
    const mine = last.then(job);
    last = mine.catch(() => {});
    return mine;
  };
}
