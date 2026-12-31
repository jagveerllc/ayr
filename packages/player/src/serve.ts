/// <reference types="node" />
// Serves the player on this computer, for `ayrport play` and for tests. Only programs on this computer can reach it.
import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLEAR, NOTHING, SLOTS, pageHeaders, slotHeaders } from './hosting.js';

/** The files of the player: `player` has its page, and `work` what the addresses of works answer. */
export const SITE = new URL('./site/', import.meta.url);

export interface PlayerServer {
  /** The page of the player. */
  address: string;
  /** Lets the player have a file from this computer. The address that it gives opens it there. */
  give(path: string): string;
  close(): Promise<void>;
}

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

/** Browsers find every name below localhost on this computer, and take it as secure. */
const HOST = 'player.localhost';

/** The files of a folder by their paths, each with `/` in front. */
async function filesOf(folder: string): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>();
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files.set(`/${relative(folder, path).replaceAll(sep, '/')}`, await readFile(path));
  }
  return files;
}

/** Fails with the code `EADDRINUSE` when something else has the port. */
export async function servePlayer({ port = 0 }: { port?: number } = {}): Promise<PlayerServer> {
  const [page, work] = await Promise.all(
    ['player/', 'work/'].map((name) => filesOf(fileURLToPath(new URL(name, SITE))))
  );
  const given = new Map<string, string>();

  const server = createServer((request, response) => {
    answer(request, response).catch(() => response.destroy());
  });
  await new Promise<void>((ready, failed) =>
    server.once('error', failed).listen(port, '127.0.0.1', ready)
  );
  const host = `${HOST}:${(server.address() as AddressInfo).port}`;
  const player = `http://${host}`;
  const slots = new Set(Array.from({ length: SLOTS }, (_, n) => `s${n}.${host}`));
  // Node answers these itself, without any header: a request that is too long, for example.
  server.on('clientError', (_, socket) => {
    if (socket.writable)
      socket.end(
        `HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Security-Policy: ${NOTHING}\r\n\r\n`
      );
  });

  async function answer(request: IncomingMessage, response: ServerResponse) {
    const path = (request.url ?? '/').replace(/[?#].*$/s, '');
    const send = (status: number, headers: Record<string, string>, body?: Buffer) =>
      response
        .writeHead(status, { ...headers, ...(body && { 'Content-Length': body.length }) })
        .end(request.method === 'HEAD' ? undefined : body);
    // Another name for this computer isn't the player, whoever made it lead here.
    if (slots.has(request.headers.host ?? '')) {
      const { status, headers } = slotHeaders(player, path, request.method);
      return send(status, headers, status === 200 ? work!.get(path) : undefined);
    }
    if (request.headers.host !== host) return send(404, { 'Content-Security-Policy': NOTHING });
    const headers = pageHeaders(player, path);
    if (path.startsWith(CLEAR)) return send(204, headers);
    const file = given.get(path);
    if (file) {
      const { size } = await stat(file);
      response.writeHead(200, {
        ...headers,
        'Content-Type': TYPES['.ayr']!,
        'Content-Length': size,
      });
      if (request.method === 'HEAD') return response.end();
      return createReadStream(file)
        .on('error', () => response.destroy())
        .pipe(response);
    }
    const name = path === '/' ? '/index.html' : path;
    const body = page!.get(name);
    // Not even an address whose file never changes: a newer player can have it.
    if (!body) return send(404, { ...headers, 'Cache-Control': 'no-store' });
    return send(200, { ...headers, 'Content-Type': TYPES[extname(name)] ?? 'text/plain' }, body);
  }

  return {
    address: `${player}/`,
    give(path) {
      const name = encodeURIComponent(basename(path)).replace(
        /[!'()*~]/g,
        (sign) => `%${sign.charCodeAt(0).toString(16)}`
      );
      const address = `/given/${randomBytes(12).toString('hex')}/${name}`;
      given.set(address, path);
      return `${player}/#open=${address}`;
    },
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}
