// What the player's page, the first page at a work's address, the service worker there and the reader say to each other.
import { type Headers, NOTHING, SANDBOX, nothing, workHeaders } from '../serving.js';

/**
 * The version of all of it. The browser can have an older worker at an address, and the page of the player a newer one in its
 * own store. Raise it with every change that one of them has to know about.
 */
export const PROTOCOL = 2;

/** How many addresses for works there are: `s0` to `s15` in front of the player's own host. */
export const SLOTS = 16;

/** The addresses of the player at the origin of a work. */
export const KEEPER = '/__ayr/keeper.html';
export const WORKER = '/__ayr/sw.js';
/**
 * At every address that begins like this, the player's host and those of works answer with a header that takes their cookies
 * away, also those that a page can't see. The rest is new each time: a work could leave so many cookies for one address that a server refuses it.
 */
export const CLEAR = '/__ayr/clear-';
/**
 * The same at the address of a work, where the answer takes all storage away too: databases, caches, files and workers. It
 * is only for the method DELETE, which another website can't use here. A link to it does nothing.
 */
export const WIPE = '/__ayr/wipe-';

/** Files go from the reader to the worker in pieces, because Safari can't read a Blob in there. */
export const PIECE = 4 * 2 ** 20;
/** A file up to this size comes with the answer to the question about it. */
export const SMALL = 2 ** 20;

/** The origin where the works of slot `n` run, for the player's page at `player`. */
export const slotOrigin = (player: string, n: number): string => player.replace('//', `//s${n}.`);
/** The other way round. */
export const playerOrigin = (slot: string): string => slot.replace(/\/\/[^.]*\./, '//');

/** From the keeper to the player's page. */
export type FromKeeper = { ayr: 'keeper' } &
  /** The first word: what follows can take a while. An older one doesn't say it. */
  (
    | { is: 'here' }
    | { is: 'ready'; protocol: number }
    | { is: 'failed'; why: string }
    /** Comes with a port, whose other end the worker has. */
    | { is: 'line' }
    | { is: 'done'; id: number; left: string[] }
  );

export type Job =
  /** Says what else runs at this address: `left` has the addresses of those pages and workers. */
  | 'alone'
  /** Removes the cookies, which works at all addresses of the player could share. `left` has those that are still there. */
  | 'cookies'
  /** Removes all that a work can leave. `left` has what is still there. */
  | 'clear';

/** From the player's page to the keeper. */
export interface ToKeeper {
  ayr: 'keeper';
  id: number;
  do: Job;
}

/** From the worker to the reader, over the line. */
export interface Want {
  id: number;
  path: string;
  /** Without them, it asks what kind of file that is. */
  from?: number;
  to?: number;
}

/** From the reader to the worker. The first message on a line is `'here'`. */
export type Given = { id: number } & (
  | { file: { type: string; size: number } | null; bytes?: ArrayBuffer }
  | { bytes: ArrayBuffer }
  /** The entry isn't what the contents list says (ZIP-20). */
  | { damaged: true }
);

/** The headers of the keeper: those of a work, and what it needs besides. Only the player's page can have it in a frame. */
export const keeperHeaders = (player: string): Headers => ({
  ...workHeaders(player),
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "worker-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors ${player}`,
    `sandbox ${SANDBOX}`,
  ].join('; '),
});

/**
 * What a server answers at the address of a work: the keeper, the worker, and that there is nothing. All files of a work
 * come from the worker.
 */
export function slotHeaders(
  player: string,
  path: string,
  method = 'GET'
): { status: number; headers: Headers } {
  const all = workHeaders(player);
  if (path === KEEPER) return { status: 200, headers: keeperHeaders(player) };
  if (path === WORKER)
    return {
      status: 200,
      headers: {
        ...all,
        'Content-Type': 'text/javascript; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; connect-src 'self'",
        'Service-Worker-Allowed': '/',
      },
    };
  const what =
    path.startsWith(WIPE) && method === 'DELETE'
      ? '"cookies", "storage"'
      : path.startsWith(CLEAR) && '"cookies"';
  if (!what) return nothing(all, 404);
  return {
    status: 204,
    headers: { ...all, 'Content-Security-Policy': NOTHING, 'Clear-Site-Data': what },
  };
}
