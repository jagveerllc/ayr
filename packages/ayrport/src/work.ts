// A work to play: an .ayr file, or a folder that will become one.
//
// This reads just enough to play. It isn't the check of a file: that has to follow every rule for readers, and an .ayr
// file that breaks one of them can still open here.
import { createHash } from 'node:crypto';
import { open, readFile, readdir, stat } from 'node:fs/promises';
import { basename, join, relative, resolve, sep } from 'node:path';
import { crc32, inflateRawSync } from 'node:zlib';

/** The members of `ayr.json` that matter for playing. Everything in it was written by a stranger. */
export interface Contents {
  title?: string;
  version?: string;
  language?: string;
  entry: string;
  display?: { layout?: string; inputs?: string[] };
  requires?: string[];
  uses?: string[];
  chapters?: { id: string; title: string; entry: string }[];
  previews?: Preview[];
  boards?: { id: string; order: string }[];
  achievements?: { id: string }[];
  files?: { path: string; type: string; size: number; sha256: string }[];
}

export interface Preview {
  id: string;
  mode: string;
  title: string;
  seconds: number;
  entry: string;
  files?: string[];
}

export interface Work {
  /** The name of the file or folder. */
  name: string;
  contents: Contents;
  /** SHA-256 of `ayr.json`, which identifies what plays. `null` for a folder, which still changes. */
  fingerprint: string | null;
  /** The media type of each file by its name. */
  types: Map<string, string>;
  /** The bytes of a file in `types`. Fails when they aren't what the contents list says. */
  read(path: string): Promise<Buffer>;
  close(): Promise<void>;
}

/** The work can't be opened at all. The message is for the person who has the file. */
export class WorkError extends Error {
  override name = 'WorkError';
}

const MOST_FILES = 20_000;
const MOST_BYTES = 2 ** 31;
const MOST_LIST = 2 ** 20;
/** What isn't given to a work (SEC-9). */
const PRIVATE = /^(mimetype|ayr\.json|source\/|META-INF\/|__ayr\/)/i;

const TYPES: Record<string, string> = {
  html: 'text/html',
  js: 'text/javascript',
  mjs: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  txt: 'text/plain',
  md: 'text/markdown',
  vtt: 'text/vtt',
  wasm: 'application/wasm',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  m4a: 'audio/mp4',
  weba: 'audio/webm',
  webm: 'video/webm',
  mp4: 'video/mp4',
  woff2: 'font/woff2',
};

const typeOf = (path: string) =>
  TYPES[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream';

export async function openWork(path: string): Promise<Work> {
  const found = await stat(path).catch(() => null);
  if (!found) throw new WorkError(`${path} isn't there.`);
  return found.isDirectory() ? openFolder(resolve(path)) : openFile(resolve(path));
}

/** The name of the page in an `entry`, without its query and fragment. */
export const pageOf = (entry: string) => entry.replace(/[?#].*$/s, '');

function contentsOf(text: string): Contents {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new WorkError(`ayr.json isn't JSON: ${(error as Error).message}`);
  }
  const contents = value as Contents;
  if (!value || typeof value !== 'object' || typeof contents.entry !== 'string')
    throw new WorkError('ayr.json has no entry, so there is no page to start with.');
  for (const name of ['requires', 'uses', 'chapters', 'previews', 'files'] as const)
    if (contents[name] !== undefined && !Array.isArray(contents[name]))
      throw new WorkError(`${name} in ayr.json isn't a list.`);
  return contents;
}

/** A draft. Its files are what is in the folder now, whatever the contents list says about them. */
async function openFolder(folder: string): Promise<Work> {
  const names = (await readdir(folder, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/'));
  if (names.length > MOST_FILES) throw new WorkError(`More than ${MOST_FILES} files.`);
  if (!names.includes('ayr.json')) throw new WorkError(`There is no ayr.json in ${folder}.`);
  const contents = contentsOf(await readFile(join(folder, 'ayr.json'), 'utf8'));
  const listed = new Map(contents.files?.map((file) => [file.path, file.type]));
  const types = new Map(
    names
      .filter((name) => !PRIVATE.test(name))
      .map((name) => [name, listed.get(name) ?? typeOf(name)])
  );
  return {
    name: basename(folder),
    contents,
    fingerprint: null,
    types,
    read: (path) => readFile(join(folder, path)),
    close: async () => {},
  };
}

interface Entry {
  method: number;
  packed: number;
  size: number;
  crc: number;
  at: number;
}

async function openFile(path: string): Promise<Work> {
  const file = await open(path);
  try {
    const { size } = await file.stat();
    const slice = async (from: number, length: number) => {
      if (from < 0 || length < 0 || from + length > size)
        throw new WorkError('The ZIP is damaged.');
      const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, from);
      if (bytesRead !== length) throw new WorkError('The ZIP is damaged.');
      return buffer;
    };
    const entries = await directory(slice, size);
    const read = async (name: string) => {
      const entry = entries.get(name);
      if (!entry) throw new WorkError(`${name} isn't in the file.`);
      const head = await slice(entry.at, 30);
      const from = entry.at + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
      const packed = await slice(from, entry.packed);
      let bytes: Buffer = packed;
      try {
        if (entry.method === 8)
          bytes = inflateRawSync(packed, { maxOutputLength: Math.max(entry.size, 1) });
      } catch {
        throw new WorkError(`${name} is damaged.`);
      }
      if (bytes.length !== entry.size || crc32(bytes) !== entry.crc)
        throw new WorkError(`${name} is damaged.`);
      return bytes;
    };
    if (!entries.has('ayr.json'))
      throw new WorkError("There is no ayr.json, so this isn't an .ayr file.");
    if (entries.get('ayr.json')!.size > MOST_LIST) throw new WorkError('ayr.json is too large.');
    const list = await read('ayr.json');
    const contents = contentsOf(list.toString('utf8'));
    const listed = new Map((contents.files ?? []).map((entry) => [entry.path, entry]));
    const types = new Map(
      [...listed.values()]
        .filter((entry) => !PRIVATE.test(entry.path))
        .map((entry) => [entry.path, entry.type])
    );
    return {
      name: basename(path).replace(/\.ayr$/i, ''),
      contents,
      fingerprint: createHash('sha256').update(list).digest('hex'),
      types,
      // Nothing of an entry goes on before all of it was compared with the list (ZIP-20).
      read: async (name) => {
        const bytes = await read(name);
        const { size: expected, sha256 } = listed.get(name)!;
        if (
          bytes.length !== expected ||
          createHash('sha256').update(bytes).digest('hex') !== sha256
        )
          throw new WorkError(`${name} isn't what the contents list says (ZIP-20).`);
        return bytes;
      },
      close: () => file.close(),
    };
  } catch (error) {
    await file.close();
    throw error;
  }
}

/** The central directory, by name. The sizes are compared with the limits before anything is unpacked. */
async function directory(
  slice: (from: number, length: number) => Promise<Buffer>,
  size: number
): Promise<Map<string, Entry>> {
  if (size < 22) throw new WorkError("This isn't an .ayr file.");
  const end = await slice(size - 22, 22);
  if (end.readUInt32LE(0) !== 0x06054b50) throw new WorkError("This isn't an .ayr file.");
  const count = end.readUInt16LE(10);
  if (count === 0xffff || end.readUInt32LE(16) === 0xffffffff)
    throw new WorkError("It uses ZIP64, which the format doesn't have (ZIP-9).");
  if (count > MOST_FILES) throw new WorkError(`More than ${MOST_FILES} files.`);
  const list = await slice(end.readUInt32LE(16), end.readUInt32LE(12));
  const entries = new Map<string, Entry>();
  let total = 0;
  for (let i = 0, at = 0; i < count; i++) {
    if (at + 46 > list.length || list.readUInt32LE(at) !== 0x02014b50)
      throw new WorkError('The ZIP is damaged.');
    const length = list.readUInt16LE(at + 28);
    const name = list.toString('utf8', at + 46, at + 46 + length);
    const entry = {
      method: list.readUInt16LE(at + 10),
      crc: list.readUInt32LE(at + 16),
      packed: list.readUInt32LE(at + 20),
      size: list.readUInt32LE(at + 24),
      at: list.readUInt32LE(at + 42),
    };
    if (entry.method !== 0 && entry.method !== 8)
      throw new WorkError(`${name} is packed in a way that the format doesn't allow (ZIP-3).`);
    if (entries.has(name)) throw new WorkError(`${name} is in the file twice (ZIP-14).`);
    total += entry.size;
    if (total > MOST_BYTES) throw new WorkError('The work is too large to play here.');
    entries.set(name, entry);
    at += 46 + length + list.readUInt16LE(at + 30) + list.readUInt16LE(at + 32);
  }
  return entries;
}
