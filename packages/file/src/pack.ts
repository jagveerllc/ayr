// Makes an .ayr file from the files of a work. It fills in what a program knows better than a person: the size, the type and
// the SHA-256 of every file. The same files always give the same bytes, in every browser and in Node (ZIP-21).
import { deflateSync } from 'fflate';
import { crc32, sha256 } from './bytes.js';
import { sizeWarnings } from './check.js';
import {
  type Contents,
  FORMAT,
  contentsProblems,
  isObject,
  isUnlisted,
  member,
  objects,
  sourceProblems,
} from './contents.js';
import { madeAs, withoutDetails } from './details.js';
import { readJson } from './json.js';
import { Look, lookAtContents } from './look.js';
import { isCompressed, isPicture, isStored, typeOf } from './media.js';
import { nameProblem, namesProblems } from './names.js';
import { type Problem, error, quote } from './problem.js';
import { MEDIA_TYPE } from './zip.js';

/** A file of a work that isn't packed yet, with its name inside the work, such as `media/cover.webp`. */
export interface DraftFile {
  name: string;
  read(): Promise<Uint8Array> | Uint8Array;
}

export interface PackOptions {
  /** Leaves out what is in `source/`. The contents list still has its SHA-256, so it is the same version (SRC-5). */
  withoutSource?: boolean;
  /**
   * Lets in what looks like something that nobody wants to give away (SEC-23). Each is the `allow` of a problem, and is only
   * for what that problem is about, not for the rest of the file.
   */
  allow?: readonly string[];
  /** Takes out what problems with `hidden` told of, wherever they are `removable`. Only for a person who has asked for it. */
  withoutDetails?: boolean;
}

export interface Draft {
  /** Whether there is nothing that keeps the work from being packed. */
  ok: boolean;
  problems: Problem[];
  /** Files that aren't for the work, such as those with a dot in front, by their names. */
  leftOut: string[];
  /** Files that aren't in it as they were given, because `withoutDetails` took something out of them. */
  cleaned: string[];
  /** How many files of the source part are in it. Everybody who has the file can read them (SRC-6). */
  sourceFiles: number;
  /** The contents list as it is in the file, or as far as it could be made. */
  contents: Partial<Contents> | null;
  fingerprint: string | null;
}

export interface Packed extends Draft {
  /** The bytes of the file, one piece after the other, or `null` when `ok` is false. */
  parts: Uint8Array[] | null;
}

/** Says what is wrong with a work before it is packed, and what the file would be. */
export const checkDraft = async (
  files: Iterable<DraftFile>,
  options: PackOptions = {}
): Promise<Draft> => (await prepare(files, options, false)).draft;

/** Packs a work. */
export async function pack(files: Iterable<DraftFile>, options: PackOptions = {}): Promise<Packed> {
  const { draft, contents } = await prepare(files, options, true);
  if (!draft.ok) return { ...draft, parts: null };
  const entries = contents.map(({ name, bytes, stored }) => entry(name, bytes, stored));
  // Every entry has two headers of 76 bytes together, each with the name, and there is one of 22 at the end.
  const size = entries.reduce(
    (all, { name, data }) => all + data.length + 76 + 2 * encode(name).length,
    22
  );
  if (size > MOST_BYTES) {
    draft.ok = false;
    draft.problems.push(
      error(
        'ZIP-9',
        'The file would be larger than the 4 GiB that a ZIP without additions can have.'
      )
    );
  }
  draft.problems.push(...sizeWarnings(size, []));
  return { ...draft, parts: draft.ok ? write(entries) : null };
}

/** What goes into the file, before it is compressed. */
interface Content {
  name: string;
  bytes: Uint8Array;
  stored: boolean;
}

interface Packing {
  name: string;
  size: number;
  crc: number;
  stored: boolean;
  data: Uint8Array;
}

type Members = Record<string, unknown>;

const LIST = 'ayr.json';
const SOURCE = 'source/source.json';
/** A ZIP without additions has two bytes for this number, and four for every size. Its highest values say that there are more. */
const MOST_ENTRIES = 65_534;
const MOST_BYTES = 2 ** 32 - 2;

/** Whether this is something that the systems and tools of a maker leave in a folder, and that isn't for the work. */
export const isLeftOver = (name: string) =>
  /(^|\/)(\.[^/]*|node_modules|__MACOSX|Thumbs\.db|desktop\.ini)(\/|$)/i.test(name) ||
  // The packed work itself, from the last time.
  /^[^/]*\.ayr$/i.test(name);

const encode = (text: string) => new TextEncoder().encode(text);

function byBytes(a: string, b: string): number {
  const [left, right] = [encode(a), encode(b)];
  const at = left.findIndex((byte, i) => byte !== right[i]);
  return at < 0 ? left.length - right.length : (left[at] ?? -1) - (right[at] ?? -1);
}

async function prepare(files: Iterable<DraftFile>, options: PackOptions, keep: boolean) {
  const problems: Problem[] = [];
  const draft: Draft = {
    ok: false,
    problems,
    leftOut: [],
    cleaned: [],
    sourceFiles: 0,
    contents: null,
    fingerprint: null,
  };
  const ready: Content[] = [];
  const all = new Map<string, DraftFile>();
  for (const file of files) {
    if (all.has(file.name))
      problems.push(error('ZIP-14', 'There are two files with this name.', file.name));
    all.set(file.name, options.withoutDetails ? cleaning(file) : file);
  }
  const read = async (name: string) => all.get(name)?.read();
  function cleaning({ name, read }: DraftFile): DraftFile {
    return {
      name,
      async read() {
        const bytes = await read();
        const clean = withoutDetails(name, bytes) ?? bytes;
        if (clean !== bytes && !draft.cleaned.includes(name)) draft.cleaned.push(name);
        return clean;
      },
    };
  }

  /** One of the two lists: its value, or `null` when it isn't there or can't be read. */
  const list = async (name: string, rule: string) => {
    const bytes = await read(name);
    const found = bytes && readJson(bytes);
    if (found && 'wrong' in found) problems.push(error(rule, found.wrong, name));
    return found && 'value' in found ? { bytes: bytes!, value: found.value as Members } : null;
  };
  if (!all.has(LIST)) {
    problems.push(
      error(
        'ZIP-2',
        'There is no ayr.json. It says what the work is, and is at the top of its folder.'
      )
    );
    return { draft, contents: ready };
  }
  const contents = await list(LIST, 'LIST-1');
  if (!contents) return { draft, contents: ready };
  const source = await list(SOURCE, 'SRC-1');

  // A list that names a file which isn't there is wrong in this one way, whatever else would be said about its entry.
  for (const [from, name, folder] of [
    [contents.value, LIST, ''],
    [source?.value, SOURCE, 'source/'],
  ] as const) {
    if (!from) continue;
    const isGone = ({ path }: Members) => typeof path === 'string' && !all.has(folder + path);
    const files = objects(from['files']);
    const gone = files.filter(isGone);
    for (const { path } of gone)
      problems.push(
        error(
          'LIST-3',
          `"files" in ${name} names it, and there is no such file.`,
          `${folder}${String(path)}`
        )
      );
    if (gone.length) from['files'] = files.filter((file) => !isGone(file));
  }

  // A name in one of the lists says that the file is meant to be there, whatever it looks like.
  const named = new Set([
    ...objects(contents.value['files']).map(({ path }) => path),
    ...objects(source?.value['files']).map(({ path }) => `source/${path}`),
  ]);
  const names = [...all.keys()]
    .filter((name) => name !== 'mimetype' && !name.endsWith('/'))
    .sort(byBytes);
  draft.leftOut = names.filter((name) => isLeftOver(name) && !named.has(name));
  const leftOut = new Set(draft.leftOut);
  const packed = names.filter((name) => {
    if (leftOut.has(name)) return false;
    const wrong = nameProblem(name);
    if (wrong) problems.push(wrong);
    return !wrong;
  });
  problems.push(...namesProblems(packed));

  const look = new Look(contents.value);
  look.file(LIST, contents.bytes, null);
  if (source && !options.withoutSource) look.file(SOURCE, source.bytes, null);
  const sizes = new Map<string, number>();
  const kept: { size: number }[] = [];
  const add = (name: string, bytes: Uint8Array, type?: string) => {
    kept.push({ size: bytes.length });
    const stored = type !== undefined && (isStored(type) || isCompressed(type));
    if (keep) ready.push({ name, bytes, stored });
  };

  const playing = new Map<string, Members>();
  const old = new Map(objects(contents.value['files']).map((file) => [file['path'], file]));
  for (const name of packed.filter((name) => !isUnlisted(name))) {
    const bytes = await all.get(name)!.read();
    const before = old.get(name);
    const hash = await sha256(bytes);
    const found = typeOf(name, bytes);
    const type = typeof before?.['type'] === 'string' ? before['type'] : found;
    // What was said about the same bytes before stays as it was, so that a finished work doesn't change (SRC-5).
    // What was said about others only gives way to what the new ones say themselves.
    const isNew =
      before?.['sha256'] !== hash &&
      (before?.['sha256'] !== undefined || before?.['digitalSourceType'] === undefined);
    const made = isNew && (isPicture(found) || isStored(found)) ? madeAs(bytes) : null;
    const listed = {
      ...before,
      path: name,
      type,
      size: bytes.length,
      sha256: hash,
      ...(made && { digitalSourceType: made }),
    };
    playing.set(name, listed);
    sizes.set(name, bytes.length);
    look.file(name, bytes, listed);
    add(name, bytes, type);
  }

  const value = fill(contents.value, playing);
  const sourceNames = packed.filter((name) => name.startsWith('source/'));
  if (sourceNames.length) {
    const made = await sourcePart(sourceNames);
    if (made) value['source'] = { ...(isObject(value['source']) && value['source']), sha256: made };
  }
  for (const name of packed.filter((name) => name.startsWith('META-INF/'))) {
    const bytes = await all.get(name)!.read();
    sizes.set(name, bytes.length);
    look.file(name, bytes, null);
    add(name, bytes);
  }

  /** Reads and lists the source part, and gives the SHA-256 of its list. */
  async function sourcePart(names: string[]): Promise<string | null> {
    if (!all.has(SOURCE)) {
      problems.push(
        error(
          'SRC-1',
          'There are files in source/, and no source/source.json. It can be as short as {"kind": "web"}, or "godot" for a project of Godot.'
        )
      );
      return null;
    }
    if (!source) return null;
    const before = new Map(objects(source.value['files']).map((file) => [file['path'], file]));
    const found = new Map<string, Members>();
    for (const name of names.filter((name) => name !== SOURCE)) {
      const bytes = await all.get(name)!.read();
      const path = name.slice('source/'.length);
      found.set(path, {
        ...before.get(path),
        path,
        size: bytes.length,
        sha256: await sha256(bytes),
      });
      sizes.set(name, bytes.length);
      if (options.withoutSource) continue;
      look.file(name, bytes, null);
      add(name, bytes, typeOf(name, bytes));
    }
    const list = { ...source.value, files: inOrder(source.value['files'], found) };
    problems.push(...sourceProblems(list, sizes));
    const bytes = bytesOf(list, source);
    if (!options.withoutSource) {
      add(SOURCE, bytes);
      draft.sourceFiles = found.size;
    }
    return sha256(bytes);
  }

  const bytes = bytesOf(value, contents);
  if (bytes.length > 2 ** 20) problems.push(error('LIST-1', 'It is larger than 1 MiB.', LIST));
  draft.contents = value as Partial<Contents>;
  draft.fingerprint = await sha256(bytes);
  const format = contents.value['format'];
  if (format !== undefined && format !== FORMAT)
    problems.push(
      error(
        'VER-1',
        `"format" is ${quote(format)}, and this program packs version ${FORMAT}. It fills that in when it is missing.`,
        LIST
      )
    );
  // What a person has to do about these is said above and below, in other words.
  const said = /^"(format"|files" needs )/;
  for (const problem of contentsProblems(value, sizes))
    if (problem.message === '"id" is missing.')
      problems.push(
        error(
          'ID-1',
          `"id" is missing. A new work gets one that no other has, and keeps it in all its versions: "id": "${crypto.randomUUID()}"`,
          LIST
        )
      );
    else if (!said.test(problem.message)) problems.push(problem);
  problems.push(...lookAtContents(value), ...look.end());
  problems.push(...sizeWarnings(0, kept));
  if (kept.length > MOST_ENTRIES - 2)
    problems.push(
      error(
        'ZIP-9',
        `There are ${kept.length} files. A ZIP without additions holds ${MOST_ENTRIES}.`
      )
    );

  // Nothing of this kind goes in before somebody has said so.
  const allowed = new Set(options.allow);
  for (const problem of problems)
    if (problem.allow && !allowed.has(problem.allow)) problem.level = 'error';
  draft.ok = !problems.some(({ level }) => level === 'error');
  // The order of the bytes of the names, with the source and META-INF/ last.
  const last = ({ name }: Content) => (isUnlisted(name) ? 1 : 0);
  ready.sort((a, b) => last(a) - last(b) || byBytes(a.name, b.name));
  ready.unshift(
    { name: 'mimetype', bytes: encode(MEDIA_TYPE), stored: true },
    { name: LIST, bytes, stored: true }
  );
  return { draft, contents: ready };
}

/** The contents list with what a program can say. What the maker wrote stays, also what nobody here knows (VER-6). */
function fill(contents: Members, playing: Map<string, Members>): Members {
  const { files, ...others } = contents;
  const said = isObject(others['accessibility']) ? others['accessibility'] : undefined;
  const unknown = ['unknown'];
  return {
    ...(others['format'] === undefined && { format: FORMAT }),
    ...others,
    ...(others['content'] === undefined && { content: { audience: 'unknown', notes: [] } }),
    ...((said || others['accessibility'] === undefined) && {
      accessibility: { features: unknown, hazards: unknown, controls: unknown, ...said },
    }),
    files: inOrder(files, playing),
  };
}

/** The files in the order in which the maker listed them, and then the others. */
function inOrder(before: unknown, found: ReadonlyMap<string, Members>): Members[] {
  const rest = new Map(found);
  const first = objects(before).map((file) => {
    const path = String(file['path']);
    const now = rest.get(path) ?? file;
    rest.delete(path);
    return now;
  });
  return [...first, ...rest.values()];
}

/** A list as bytes. One that was complete before stays as it is, so that its fingerprint does too. */
function bytesOf(value: Members, before: { bytes: Uint8Array; value: Members }): Uint8Array {
  if (JSON.stringify(sorted(value)) === JSON.stringify(sorted(before.value))) return before.bytes;
  const text = encode(`${JSON.stringify(value, null, 2)}\n`);
  return text.length > 2 ** 20 ? encode(JSON.stringify(value)) : text;
}

const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : isObject(value)
      ? Object.keys(value)
          .sort()
          .map((name) => [name, sorted(member(value, name))])
      : value;

function entry(name: string, bytes: Uint8Array, stored: boolean): Packing {
  const packing = { name, size: bytes.length, crc: crc32(bytes) };
  if (!stored) {
    // The memory is named because it depends on the size otherwise, by way of a logarithm that can differ between browsers.
    const data = deflateSync(bytes, { level: 9, mem: 12 });
    if (data.length < bytes.length * 0.98) return { ...packing, stored: false, data };
  }
  return { ...packing, stored: true, data: bytes };
}

/** The first of January 1980, as the ZIP counts days. */
const DAY = 0x21;

function write(entries: readonly Packing[]): Uint8Array[] {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let at = 0;
  const put = (part: Uint8Array) => {
    parts.push(part);
    at += part.length;
  };
  for (const { name, size, crc, stored, data } of entries) {
    const bytes = encode(name);
    const flags = bytes.some((byte) => byte > 127) ? 0x0800 : 0;
    const both = [
      ...[20, flags, stored ? 0 : 8, 0, DAY].map((value) => [value, 2]),
      ...[crc, data.length, size].map((value) => [value, 4]),
      [bytes.length, 2],
      [0, 2],
    ] as [number, number][];
    central.push(
      header(0x02014b50, [[20, 2], ...both, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]),
      bytes
    );
    put(header(0x04034b50, both));
    put(bytes);
    put(data);
  }
  const offset = at;
  central.forEach(put);
  const count = entries.length;
  put(
    header(0x06054b50, [
      [0, 2],
      [0, 2],
      [count, 2],
      [count, 2],
      [at - offset, 4],
      [offset, 4],
      [0, 2],
    ])
  );
  return parts;
}

/** A header: its sign and its fields, each a number with its width in bytes. */
function header(sign: number, fields: [value: number, width: number][]): Uint8Array {
  const all: [number, number][] = [[sign, 4], ...fields];
  const bytes = new Uint8Array(all.reduce((sum, [, width]) => sum + width, 0));
  const view = new DataView(bytes.buffer);
  let at = 0;
  for (const [value, width] of all) {
    if (width === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += width;
  }
  return bytes;
}
