// The reader: a worker of the player's page that has the open file. It gives the page what it shows, and the worker at the
// work's address one file after the other. Nothing reaches a work that isn't what the contents list says.
import {
  type AyrFile,
  type Contents,
  type Limits,
  type ListedFile,
  type Refused,
  type Source,
  open,
  pictureOf,
} from '@jagveerllc/ayrport-file';
import { type Given, PIECE, SMALL, type Want } from '../works/protocol.js';
import { answerCalls } from './calls.js';
import { type Picture, keepFile, keptFile } from './kept.js';
import { pageFrom } from './save-page.js';

/** More than every reader has to open (ZIP-16). An entry that is compressed is unpacked in memory, a stored one isn't. */
const LIMITS: Limits = {
  file: 2 ** 30,
  entries: 10_000,
  entry: 512 * 2 ** 20,
  unpacked: 2 ** 30,
};

export interface Opened {
  contents: Contents;
  fingerprint: string;
  size: number;
  cover: Picture | null;
}

/** Where a file comes from: the person, the store, or an address of the player's own site. */
export type From = { blob: Blob } | { kept: string; size: number } | { address: string };

let source: Source | null = null;
let file: AyrFile | null = null;
/** What the work gets now. A preview can have fewer (PRE-8). */
let files: ReadonlyMap<string, ListedFile> = new Map();

/** Asks again: a server in between can fail once. */
async function fetched(address: string): Promise<Blob> {
  for (let n = 1; ; n++) {
    const answer = await fetch(address).catch(() => null);
    if (answer?.ok) return answer.blob();
    if (n === 4) throw new Error('unreachable');
    await new Promise((done) => setTimeout(done, 500 * n));
  }
}

const ofBlob = (blob: Blob): Source => ({
  size: blob.size,
  read: async (from, to) => new Uint8Array(await blob.slice(from, to).arrayBuffer()),
});

/** The last unpacked files, because a browser asks for a large one in parts. */
const recent = new Map<string, Promise<Uint8Array>>();
const MOST_RECENT = 64 * 2 ** 20;

function unpacked(path: string): Promise<Uint8Array> {
  const bytes = recent.get(path) ?? file!.read(path);
  recent.delete(path);
  recent.set(path, bytes);
  let size = 0;
  for (const name of [...recent.keys()].reverse()) {
    size += file!.entries.get(name)!.size;
    if (size > MOST_RECENT && name !== path) recent.delete(name);
  }
  bytes.catch(() => recent.delete(path));
  return bytes;
}

async function part(path: string, from: number, to: number): Promise<ArrayBuffer> {
  const bytes = file!.entries.get(path)!.stored
    ? await file!.part(path, from, to)
    : (await unpacked(path)).subarray(from, to);
  // Only these bytes, and not the rest of what they are a part of.
  return bytes.slice().buffer as ArrayBuffer;
}

async function give({ id, path, from, to }: Want): Promise<Given> {
  // A work can get hold of a line and ask on its own, so nothing here is certain.
  const listed = typeof path === 'string' ? files.get(path) : undefined;
  if (!listed) return { id, file: null };
  const { type, size } = listed;
  try {
    if (from === undefined || to === undefined)
      return {
        id,
        file: { type, size },
        ...(size <= SMALL && { bytes: await part(path, 0, size) }),
      };
    const right =
      Number.isSafeInteger(from) &&
      Number.isSafeInteger(to) &&
      0 <= from &&
      from <= to &&
      to <= Math.min(size, from + PIECE);
    return right ? { id, bytes: await part(path, from, to) } : { id, file: null };
  } catch (error) {
    tell('damaged', { path, message: (error as Error).message });
    return { id, damaged: true };
  }
}

/** The cover, when it is a picture that the page can show without a risk (SEC-15). */
async function coverOf(work: AyrFile): Promise<Picture | null> {
  try {
    const bytes = await work.read(work.contents.cover.file);
    const picture = pictureOf(bytes);
    if (!picture || Math.max(picture.width, picture.height) > 4096) return null;
    return { bytes: bytes.slice().buffer as ArrayBuffer, type: picture.type };
  } catch {
    // The work can be right without it.
    return null;
  }
}

/** A small one for the list. */
async function small({ bytes, type }: Picture): Promise<Picture | null> {
  try {
    const picture = await createImageBitmap(new Blob([bytes], { type }));
    const scale = Math.min(1, 480 / Math.max(picture.width, picture.height));
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(picture.width * scale)),
      Math.max(1, Math.round(picture.height * scale))
    );
    canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
    return { bytes: await blob.arrayBuffer(), type: blob.type };
  } catch {
    return bytes.byteLength < 2 ** 19 ? { bytes, type } : null;
  }
}

const jobs = {
  async open(from: From): Promise<Opened> {
    const next =
      'kept' in from
        ? keptFile(from.kept, from.size)
        : ofBlob('blob' in from ? from.blob : await fetched(from.address));
    const work = await open(next, { limits: LIMITS });
    [source, file, files] = [next, work, new Map()];
    recent.clear();
    const { contents, fingerprint } = work;
    return { contents, fingerprint, size: next.size, cover: await coverOf(work) };
  },
  /** From now on the work gets its files, or those of a preview. */
  give(preview: string | null): void {
    const { contents } = file!;
    const only = contents.previews?.find(({ id }) => id === preview)?.files;
    files = new Map(
      contents.files
        .filter(({ path }) => !only || only.includes(path))
        .map((listed) => [listed.path, listed])
    );
  },
  line(port: MessagePort): void {
    port.onmessage = async ({ data }) => {
      const given = await give(data as Want);
      port.postMessage(given, 'bytes' in given && given.bytes ? [given.bytes] : []);
    };
    port.postMessage('here');
  },
  /** Puts the file into the player's store, and gives a small picture of it. */
  async keep(): Promise<Picture | null> {
    await keepFile(file!.fingerprint, source!);
    const cover = await coverOf(file!);
    return cover && small(cover);
  },
  /** The file itself, to save it somewhere else. */
  async file(): Promise<Blob> {
    const parts: BlobPart[] = [];
    for (let at = 0; at < source!.size; at += PIECE)
      parts.push((await source!.read(at, Math.min(at + PIECE, source!.size))).slice());
    return new Blob(parts, { type: 'application/vnd.ayrport.ayr+zip' });
  },
  /** A text of the file, such as its license. */
  async text(path: string): Promise<string> {
    return new TextDecoder().decode((await file!.read(path)).subarray(0, 2 ** 18));
  },
  /** The work as one HTML page. */
  page: (): Promise<Blob> => pageFrom(file!),
};

export type ReaderJobs = typeof jobs;
/** What an error of `open` has besides its message. */
export type OpenError = Error & Partial<Pick<Refused, 'answer' | 'problems' | 'format'>>;

const tell = answerCalls(jobs);
