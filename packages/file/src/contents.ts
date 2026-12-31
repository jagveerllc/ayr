// The contents list, `ayr.json`, and the list of the source part: their form, and the rules that a schema can't say.
import { type Problem, error, quote } from './problem.js';
import { SCHEMA } from './schema.data.js';
import { Checker } from './schema.js';

/** The version of the format that this package writes. It reads all that begin with the same number (VER-3). */
export const FORMAT = '1.0';

export const canRead = (format: string): boolean => format.split('.')[0] === FORMAT.split('.')[0];

export interface Creator {
  name: string;
  role?: string;
  homepage?: string;
}

export interface License {
  spdx?: string;
  name?: string;
  file?: string;
}

export interface ListedFile {
  path: string;
  type: string;
  size: number;
  sha256: string;
  description?: string;
  transcript?: string;
  creators?: Creator[];
  copyright?: string;
  license?: License;
  origin?: string;
  digitalSourceType?: string;
}

export interface Chapter {
  id: string;
  title: string;
  entry: string;
}

export interface Preview {
  id: string;
  mode: 'challenge' | 'excerpt';
  title: string;
  objective?: string;
  seconds: number;
  entry: string;
  continueAt?: string;
  files?: string[];
}

export interface Board {
  id: string;
  title: string;
  order: 'highest' | 'lowest';
  format: 'number' | 'time';
  decimals?: number;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  hidden: boolean;
}

/** `ayr.json`. It can have more members, and every text in it was written by a stranger. */
export interface Contents {
  format: string;
  id: string;
  version: string;
  title: string;
  description: string;
  language: string;
  translations?: Record<string, { title: string; description: string }>;
  creators: Creator[];
  copyright?: string;
  license?: License;
  date?: string;
  changes?: string;
  homepage?: string;
  basedOn?: {
    id?: string;
    title: string;
    creators: Creator[];
    license?: License;
    homepage?: string;
  }[];
  cover: { file: string; alt: string };
  color?: string;
  action?: string;
  categories?: string[];
  tags?: string[];
  entry: string;
  content: { audience: 'everyone' | 'mature' | 'unknown'; notes: string[] };
  accessibility: { features: string[]; hazards: string[]; controls: string[]; summary?: string };
  display?: {
    layout?: 'any' | 'wide' | 'tall';
    inputs?: string[];
    sound?: 'none' | 'optional' | 'needed';
    howTo?: string;
  };
  requires?: string[];
  uses?: string[];
  chapters?: Chapter[];
  previews?: Preview[];
  boards?: Board[];
  achievements?: Achievement[];
  source?: { sha256: string };
  files: ListedFile[];
}

/** `source/source.json`. */
export interface SourceList {
  kind: string;
  tool?: { name: string; version?: string };
  files: { path: string; size: number; sha256: string }[];
}

type Members = Record<string, unknown>;

export const isObject = (value: unknown): value is Members =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
/** The objects in a list. What isn't one is for the schema to say. */
export const objects = (value: unknown): Members[] =>
  Array.isArray(value) ? value.filter(isObject) : [];
export const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((text) => typeof text === 'string') : [];
export const member = (value: unknown, name: string): unknown =>
  isObject(value) && Object.hasOwn(value, name) ? value[name] : undefined;

/** The name of the page in an `entry`, without its query and fragment (LIST-5). */
export const pageOf = (entry: string): string => entry.replace(/[?#].*$/s, '');

/** The entries that have no place in `files`. */
export const isUnlisted = (name: string): boolean =>
  name === 'mimetype' || name === 'ayr.json' || /^(source|META-INF)\//.test(name);

const LIST = 'ayr.json';
const SOURCE = 'source/source.json';

/**
 * What is wrong with a contents list: LIST-2 to LIST-6, LIST-14, PRE-1, PRE-9 and ACC-1. `sizes` has the entries of the
 * file with their sizes.
 */
export function contentsProblems(value: unknown, sizes: ReadonlyMap<string, number>): Problem[] {
  const checker = new Checker(SCHEMA);
  checker.check(SCHEMA, value);
  const problems = checker.wrong.map((message) => error('LIST-2', message, LIST));
  const no = (rule: string, message: string) => problems.push(error(rule, message, LIST));

  const files = objects(member(value, 'files'));
  const types = new Map<unknown, unknown>();
  for (const { path, size, type } of files) {
    if (typeof path !== 'string') continue;
    if (types.has(path)) no('LIST-3', `${quote(path)} is in "files" twice.`);
    types.set(path, type);
    if (isUnlisted(path))
      no('LIST-3', `${quote(path)} is in "files", where only the files of the work are.`);
    else if (!sizes.has(path))
      no('LIST-3', `${quote(path)} is in "files", and there is no such file.`);
    else if (sizes.get(path) !== size)
      no('LIST-3', `${quote(path)} has ${sizes.get(path)} bytes, and "files" says ${quote(size)}.`);
  }
  for (const name of sizes.keys())
    if (!isUnlisted(name) && !types.has(name))
      problems.push(error('LIST-3', 'The file isn\'t in "files" of ayr.json.', name));

  const named = (where: string, name: unknown) => {
    if (typeof name === 'string' && !types.has(name))
      no('LIST-4', `"${where}" names ${quote(name)}, which isn't in "files".`);
  };
  const license = (where: string, of: unknown) =>
    named(`${where}license.file`, member(member(of, 'license'), 'file'));
  named('cover.file', member(member(value, 'cover'), 'file'));
  license('', value);
  objects(member(value, 'basedOn')).forEach((work, i) => license(`basedOn[${i}].`, work));
  files.forEach((file, i) => {
    named(`files[${i}].transcript`, file['transcript']);
    license(`files[${i}].`, file);
  });

  const page = (where: string, entry: unknown) => {
    if (typeof entry !== 'string') return;
    const name = pageOf(entry);
    if (!types.has(name)) no('LIST-5', `"${where}" opens ${quote(name)}, which isn't in "files".`);
    else if (types.get(name) !== 'text/html')
      no('LIST-5', `"${where}" opens ${quote(name)}, whose type isn't text/html.`);
  };
  const chapters = objects(member(value, 'chapters'));
  const previews = objects(member(value, 'previews'));
  page('entry', member(value, 'entry'));
  chapters.forEach(({ entry }, i) => page(`chapters[${i}].entry`, entry));
  previews.forEach(({ entry }, i) => page(`previews[${i}].entry`, entry));

  for (const name of ['chapters', 'previews', 'boards', 'achievements']) {
    const ids = new Set<unknown>();
    for (const { id } of objects(member(value, name))) {
      if (typeof id === 'string' && ids.has(id))
        no('LIST-6', `"${name}" has the ID ${quote(id)} twice.`);
      ids.add(id);
    }
  }

  const date = member(value, 'date');
  if (typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) && !isDay(date))
    no('LIST-14', `"date" is ${quote(date)}, which isn't a day of the calendar.`);
  const translations = member(value, 'translations');
  const language = member(value, 'language');
  const languages = new Set(typeof language === 'string' ? [language.toLowerCase()] : []);
  for (const other of isObject(translations) ? Object.keys(translations) : []) {
    if (languages.has(other.toLowerCase()))
      no(
        'LIST-14',
        `"translations" has ${quote(other)}, which is there already or is the main language.`
      );
    languages.add(other.toLowerCase());
  }

  const ids = new Set(chapters.map(({ id }) => id));
  const taken = new Set([member(value, 'entry'), ...chapters.map(({ entry }) => entry)]);
  previews.forEach(({ entry, continueAt, files: only }, i) => {
    if (typeof continueAt === 'string' && !ids.has(continueAt))
      no(
        'PRE-1',
        `"previews[${i}].continueAt" is ${quote(continueAt)}, which isn't the ID of a chapter.`
      );
    for (const name of texts(only)) named(`previews[${i}].files`, name);
    if (typeof entry !== 'string') return;
    if (Array.isArray(only) && !only.includes(pageOf(entry)))
      no(
        'PRE-1',
        `"previews[${i}].files" doesn't have ${quote(pageOf(entry))}, with which the preview begins.`
      );
    if (taken.has(entry))
      no(
        'PRE-9',
        `"previews[${i}].entry" is ${quote(entry)}, with which something else begins already.`
      );
    taken.add(entry);
  });

  for (const name of ['features', 'hazards', 'controls']) {
    const words = texts(member(member(value, 'accessibility'), name));
    for (const word of ['none', 'unknown'])
      if (words.length > 1 && words.includes(word))
        no(
          'ACC-1',
          `"accessibility.${name}" has "${word}" beside other words. It says that there is nothing else.`
        );
  }
  return problems;
}

function isDay(date: string): boolean {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;
}

/** What is wrong with the list of the source part (SRC-1, SRC-2). `sizes` is as above. */
export function sourceProblems(value: unknown, sizes: ReadonlyMap<string, number>): Problem[] {
  const checker = new Checker(SCHEMA);
  checker.check(SCHEMA.$defs!['sourceList']!, value);
  const problems = checker.wrong.map((message) => error('SRC-1', message, SOURCE));
  const no = (message: string) => problems.push(error('SRC-2', message, SOURCE));
  const listed = new Set<string>();
  for (const { path, size } of objects(member(value, 'files'))) {
    if (typeof path !== 'string') continue;
    const name = `source/${path}`;
    if (listed.has(name)) no(`${quote(path)} is in "files" twice.`);
    listed.add(name);
    if (name === SOURCE) no('The list has itself in "files".');
    else if (!sizes.has(name))
      no(`${quote(path)} is in "files", and there is no such file in source/.`);
    else if (sizes.get(name) !== size)
      no(`${quote(path)} has ${sizes.get(name)} bytes, and "files" says ${quote(size)}.`);
  }
  for (const name of sizes.keys())
    if (name.startsWith('source/') && name !== SOURCE && !listed.has(name))
      problems.push(error('SRC-2', 'The file isn\'t in "files" of source/source.json.', name));
  return problems;
}
