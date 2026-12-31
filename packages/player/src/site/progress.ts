// Progress as a file: what a person takes out of one browser and brings into another (ID-12). Everybody can change such a
// file, so what comes in follows the same rules as what a work sends.
import type { Owner } from '../messages/index.js';
import { MOST, bytesOf, isJson, isObject } from '@jagveerllc/ayrport-sdk/messages';

/** The values of a work on its shelf, by their names, such as `save/main`. */
type Values = Map<string, unknown>;

interface Save {
  savedAt: string;
  savedBy: string;
  data: unknown;
}

interface ProgressFile {
  /** Says what kind of file it is, and the version of its form. */
  ayrProgress: 1;
  fingerprint: string;
  work: Owner;
  /** The time of the last change. */
  savedAt?: string | undefined;
  saves: Record<string, Save>;
  settings: Record<string, unknown>;
  scores: Record<string, unknown>;
  achievements: Record<string, unknown>;
}

const below = (values: Values, start: string) =>
  Object.fromEntries(
    [...values]
      .filter(([name]) => name.startsWith(start))
      .map(([name, value]) => [name.slice(start.length), value])
  );

export function toFile(
  fingerprint: string,
  work: Owner & { savedAt?: string },
  values: Values
): string {
  const saves: ProgressFile['saves'] = {};
  for (const [slot, about] of Object.entries(below(values, 'save/'))) {
    const { savedAt, savedBy } = about as Save;
    saves[slot] = { savedAt, savedBy, data: values.get(`data/${slot}`) };
  }
  const { id, version, title, language, creators } = work;
  const file: ProgressFile = {
    ayrProgress: 1,
    fingerprint,
    work: { id, version, title, language, creators },
    savedAt: work.savedAt,
    saves,
    settings: (values.get('settings') as ProgressFile['settings'] | undefined) ?? {},
    scores: below(values, 'score/'),
    achievements: below(values, 'achievement/'),
  };
  return JSON.stringify(file, null, 1);
}

const isText = (value: unknown, most: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= most;
const isTime = (value: unknown): value is string =>
  isText(value, 40) && !Number.isNaN(Date.parse(value));
const isId = (value: string) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value);

/** Whether a file could be one with progress. */
export const looksLikeProgress = (start: string): boolean => /^\s*\{\s*"ayrProgress"/.test(start);

export interface Brought {
  fingerprint: string;
  work: Owner;
  values: Values;
  /** The time of the last change, when the file has one. */
  savedAt: string | null;
}

/** What is in such a file, or `null` when something in it isn't right. */
export function fromFile(text: string): Brought | null {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(file) || file['ayrProgress'] !== 1) return null;
  const { fingerprint, work, saves, settings, scores, achievements } = file;
  if (typeof fingerprint !== 'string' || !/^[0-9a-f]{64}$/.test(fingerprint)) return null;
  if (![work, saves, settings, scores, achievements].every(isObject)) return null;
  const { id, version, title, language, creators } = work as Record<string, unknown>;
  if (![id, version, title, language].every((value) => isText(value, 200))) return null;
  if (!Array.isArray(creators) || !creators.every((name) => isText(name, 200))) return null;

  const values: Values = new Map();
  let revision = 0;
  for (const [slot, save] of Object.entries(saves as object)) {
    if (!isId(slot) || !isObject(save) || revision === 50) return null;
    const { savedAt, savedBy, data } = save;
    if (!isTime(savedAt) || !isText(savedBy, 200) || !isJson(data)) return null;
    if (bytesOf(JSON.stringify(data)) > MOST.save) return null;
    values.set(`save/${slot}`, { revision: ++revision, savedAt, savedBy, sent: null });
    values.set(`data/${slot}`, data);
  }
  if (revision) values.set('revision', revision);
  const all = Object.entries(settings as object);
  if (all.length > MOST.settings || bytesOf(JSON.stringify(settings)) > MOST.settingsBytes)
    return null;
  for (const [name, value] of all)
    if (
      !/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(name) ||
      !/^(string|number|boolean)$/.test(typeof value)
    )
      return null;
  if (all.length) values.set('settings', settings);
  for (const [board, score] of Object.entries(scores as object)) {
    if (!isId(board) || !Number.isSafeInteger(score) || Math.abs(score as number) > MOST.score)
      return null;
    values.set(`score/${board}`, score);
  }
  for (const [name, unlockedAt] of Object.entries(achievements as object)) {
    if (!isId(name) || !isTime(unlockedAt)) return null;
    values.set(`achievement/${name}`, unlockedAt);
  }
  const said = file['savedAt'];
  if (said !== undefined && !isTime(said)) return null;
  const times = (
    said
      ? [said]
      : [
          ...Object.values(saves as Record<string, Save>).map(({ savedAt }) => savedAt),
          ...(Object.values(achievements as object) as string[]),
        ]
  ).map((time) => Date.parse(time));
  return {
    fingerprint,
    work: { id, version, title, language, creators } as Owner,
    values,
    // One in the future would stay the newest for good.
    savedAt: times.length ? new Date(Math.min(Math.max(...times), Date.now())).toISOString() : null,
  };
}
