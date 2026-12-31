// What the player keeps at its own origin, where no work can reach it: the files, in pieces, and which work ran at which
// address last.
import type { Source } from '@jagveerllc/ayrport-file';
import { PIECE } from '../works/protocol.js';

/** A small picture for the list. Safari can't always read a Blob from a database, so these are bytes. */
export interface Picture {
  bytes: ArrayBuffer;
  type: string;
}

/** A file that is kept, with what the list shows of it. All texts are from the file. */
export interface KeptWork {
  fingerprint: string;
  /** The name of the file. */
  name: string;
  size: number;
  id: string;
  version: string;
  title: string;
  language: string;
  creators: string[];
  picture: Picture | null;
  usedAt: string;
}

/** Stands in the place of a work, or of a preview, of which nothing stays, until its address is empty. */
export const GONE = 'gone';

/** What ran at the address of a slot, so that the same work finds there what it left. */
export interface SlotRecord {
  n: number;
  /** The fingerprint of the work, `GONE`, or `null` when nothing is there. */
  key: string | null;
  usedAt: string;
  /** The protocol that was there when it was last seen. Then it also starts without a network. */
  protocol: number;
}

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export interface Records {
  works(): Promise<KeptWork[]>;
  work(fingerprint: string): Promise<KeptWork | undefined>;
  putWork(work: KeptWork): Promise<unknown>;
  deleteWork(fingerprint: string): Promise<unknown>;
  slots(): Promise<SlotRecord[]>;
  putSlot(slot: SlotRecord): Promise<unknown>;
  /** From now on, nobody finds here where this work ran, or any of them. */
  giveUpSlots(fingerprint?: string): Promise<void>;
}

/** Fails when the browser keeps nothing here. */
export async function openRecords(): Promise<Records> {
  const opening = indexedDB.open('ayrport-player', 1);
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore('works', { keyPath: 'fingerprint' });
    opening.result.createObjectStore('slots', { keyPath: 'n' });
  };
  const database = await done(opening);
  database.onversionchange = () => database.close();
  const store = (name: string, mode: IDBTransactionMode = 'readonly') =>
    database.transaction(name, mode).objectStore(name);
  return {
    works: () => done(store('works').getAll()),
    work: (fingerprint) => done(store('works').get(fingerprint)),
    putWork: (work) => done(store('works', 'readwrite').put(work)),
    deleteWork: (fingerprint) => done(store('works', 'readwrite').delete(fingerprint)),
    slots: () => done(store('slots').getAll()),
    putSlot: (slot) => done(store('slots', 'readwrite').put(slot)),
    async giveUpSlots(fingerprint) {
      const slots = store('slots', 'readwrite');
      for (const slot of (await done(slots.getAll())) as SlotRecord[])
        if (slot.key && (slot.key === fingerprint || !fingerprint))
          slots.put({ ...slot, key: GONE, usedAt: '' });
    },
  };
}

const START = 'work-';
const place = (fingerprint: string) => START + fingerprint;
const piece = (n: number) => `/kept/${n}`;
const lock = (fingerprint: string) => `keep/${fingerprint}`;

/** Puts a file into the store. Another window that does the same comes first. */
export const keepFile = (fingerprint: string, source: Source): Promise<void> =>
  navigator.locks.request(lock(fingerprint), async () => {
    const cache = await caches.open(place(fingerprint));
    try {
      for (let n = 0, at = 0; at < source.size; n++, at += PIECE) {
        const bytes = await source.read(at, Math.min(at + PIECE, source.size));
        await cache.put(piece(n), new Response(bytes as Uint8Array<ArrayBuffer>));
      }
    } catch (error) {
      await caches.delete(place(fingerprint));
      throw error;
    }
  });

export const forgetFile = (fingerprint: string): Promise<boolean> =>
  caches.delete(place(fingerprint));

/** Removes files that nobody knows of: the page was closed before all of one was there. */
export async function tidy(records: Records): Promise<void> {
  const known = new Set((await records.works()).map(({ fingerprint }) => fingerprint));
  for (const name of await caches.keys()) {
    const fingerprint = name.slice(START.length);
    if (!name.startsWith(START) || known.has(fingerprint)) continue;
    await navigator.locks.request(lock(fingerprint), { ifAvailable: true }, async (free) => {
      if (free && !(await records.work(fingerprint))) await caches.delete(name);
    });
  }
}

/** A kept file. Reading fails when the browser has taken a part of it away. */
export function keptFile(fingerprint: string, size: number): Source {
  let last: { n: number; bytes: Promise<Uint8Array> } | null = null;
  const read = async (n: number) => {
    const found = await (await caches.open(place(fingerprint))).match(piece(n));
    if (!found) throw new Error('gone');
    return new Uint8Array(await found.arrayBuffer());
  };
  return {
    size,
    async read(from, to) {
      const bytes = new Uint8Array(to - from);
      for (let at = from; at < to;) {
        const n = Math.floor(at / PIECE);
        if (last?.n !== n) last = { n, bytes: read(n) };
        const part = (await last.bytes).subarray(at - n * PIECE, to - n * PIECE);
        if (!part.length) throw new Error('gone');
        bytes.set(part, at - from);
        at += part.length;
      }
      return bytes;
    },
  };
}
