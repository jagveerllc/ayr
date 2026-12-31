// A work to play: an .ayr file that is right, or a folder that will become one.
import { stat } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { LARGE, Refused, isLeftOver, open, pageOf, typeOf } from '@jagveerllc/ayrport-file';
import { fileAt, filesIn } from './disk.js';

export { pageOf };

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
  read(path: string): Promise<Uint8Array>;
  close(): Promise<void>;
}

/** The work can't be opened at all. The message is for the person who has the file. */
export class WorkError extends Error {
  override name = 'WorkError';
}

const MOST_FILES = 20_000;
/** What isn't given to a work (SEC-9). */
const PRIVATE = /^(mimetype|ayr\.json|source\/|META-INF\/|__ayr\/)/i;

export async function openWork(path: string): Promise<Work> {
  const found = await stat(path).catch(() => null);
  if (!found) throw new WorkError(`${path} isn't there.`);
  return found.isDirectory() ? openFolder(resolve(path)) : openFile(resolve(path));
}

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
  const files = new Map((await filesIn(folder)).files.map(({ name, read }) => [name, read]));
  if (files.size > MOST_FILES) throw new WorkError(`More than ${MOST_FILES} files.`);
  const list = await files.get('ayr.json')?.();
  if (!list) throw new WorkError(`There is no ayr.json in ${folder}.`);
  const contents = contentsOf(new TextDecoder().decode(list));
  const listed = new Map(contents.files?.map((file) => [file.path, file.type]));
  const types = new Map<string, string>();
  for (const [name, read] of files) {
    // The same files that would go into the packed work.
    if (PRIVATE.test(name) || (isLeftOver(name) && !listed.has(name))) continue;
    types.set(
      name,
      listed.get(name) ?? typeOf(name, /\.webm$/i.test(name) ? await read() : undefined)
    );
  }
  return {
    name: basename(folder),
    contents,
    fingerprint: null,
    types,
    read: async (path) => files.get(path)!(),
    close: async () => {},
  };
}

async function openFile(path: string): Promise<Work> {
  const file = await fileAt(path);
  try {
    // More than every player has to open, because this one runs on the computer of the maker.
    const work = await open(file, { limits: LARGE });
    return {
      name: basename(path).replace(/\.ayr$/i, ''),
      contents: work.contents,
      fingerprint: work.fingerprint,
      types: new Map(work.contents.files.map((entry) => [entry.path, entry.type])),
      read: (name) => work.read(name),
      close: () => file.close(),
    };
  } catch (error) {
    await file.close();
    throw error instanceof Refused ? new WorkError(error.message) : error;
  }
}
