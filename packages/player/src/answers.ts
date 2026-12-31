/// <reference types="node" />
// What the addresses of the player answer on a person's own computer. The server for `ayrport play` and the app for the desktop
// both ask here, so that neither has other rules than the other.
import { randomBytes } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLEAR, type Headers, NOTHING, SLOTS, pageHeaders, slotHeaders } from './hosting.js';

/** The files of the player: `player` has its page, and `work` what the addresses of works answer. */
export const SITE = new URL('./site/', import.meta.url);

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.ayr': 'application/vnd.ayrport.ayr+zip',
};

/** An answer. Its body is these bytes, or those of the file at this path. */
export interface Answer {
  status: number;
  headers: Headers;
  body?: Buffer | { path: string };
}

export interface Answers {
  /** `path` is without what follows a `?`. */
  to(asked: { host: string; path: string; method: string }): Promise<Answer>;
  /** Lets the player have a file from this computer. The address that it gives opens it there. */
  give(path: string): string;
}

/** The files of a folder by their paths, each with `/` in front. */
async function filesOf(name: string, site: URL): Promise<Map<string, Buffer>> {
  const folder = fileURLToPath(new URL(name, site));
  const files = new Map<string, Buffer>();
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files.set(`/${relative(folder, path).replaceAll(sep, '/')}`, await readFile(path));
  }
  return files;
}

/** The answers of a player whose page has the origin `player`. */
export async function answersFor(player: string, site = SITE): Promise<Answers> {
  const [page, work] = await Promise.all(['player/', 'work/'].map((name) => filesOf(name, site)));
  const { host } = new URL(player);
  const slots = new Set(Array.from({ length: SLOTS }, (_, n) => `s${n}.${host}`));
  const given = new Map<string, string>();
  return {
    async to({ host: asked, path, method }) {
      // Another name for this computer isn't the player, whoever made it lead here.
      if (slots.has(asked)) {
        const { status, headers } = slotHeaders(player, path, method);
        const body = status === 200 ? work!.get(path) : undefined;
        return { status, headers, ...(body && { body }) };
      }
      if (asked !== host) return { status: 404, headers: { 'Content-Security-Policy': NOTHING } };
      const headers = pageHeaders(player, path);
      if (path.startsWith(CLEAR)) return { status: 204, headers };
      const file = given.get(path);
      if (file) {
        const { size } = await stat(file);
        const more = { 'Content-Type': TYPES['.ayr']!, 'Content-Length': String(size) };
        return { status: 200, headers: { ...headers, ...more }, body: { path: file } };
      }
      const name = path === '/' ? '/index.html' : path;
      const body = page!.get(name);
      // Not even an address whose file never changes: a newer player can have it.
      if (!body) return { status: 404, headers: { ...headers, 'Cache-Control': 'no-store' } };
      const type = TYPES[extname(name)] ?? 'text/plain';
      return { status: 200, headers: { ...headers, 'Content-Type': type }, body };
    },
    give(path) {
      const name = encodeURIComponent(basename(path)).replace(
        /[!'()*~]/g,
        (sign) => `%${sign.charCodeAt(0).toString(16)}`
      );
      const address = `/given/${randomBytes(12).toString('hex')}/${name}`;
      given.set(address, path);
      return `${player}/#open=${address}`;
    },
  };
}
