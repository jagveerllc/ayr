// Serves the player's page and, each at an address of its own, the works. Only programs on this computer can reach it.
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  NOTHING,
  type Reply,
  fileOf,
  isRefused,
  nothing,
  reply,
  workHeaders,
} from '@jagveerllc/ayrport-player/serving';
import type { Work } from '../work.js';
import type { Heard, Start } from './host.js';

/** What a work's address noticed. */
export type Noticed =
  | { type: 'missing'; path: string }
  | { type: 'damaged'; path: string; text: string }
  | { type: 'blocked'; directive: string; what: string; file: string; line: number };

interface Site {
  work: Work;
  /** The only files of a preview that has its own list (PRE-8). */
  only?: Set<string>;
  /** What the player's page starts, once it asks. */
  start: Omit<Start, 'origin'>;
  /** Hears what the player's page reports. */
  heard(heard: Heard): void;
  notice(noticed: Noticed): void;
}

export interface Server {
  /** Opens a new address for a work, with a page of the player that starts it there. */
  add(site: Site): { origin: string; page: string; remove(): void };
  close(): Promise<void>;
}

const PAGE = `<!doctype html>
<html lang="en">
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>ayrport test</title>
<style>
  html, body, iframe { display: block; box-sizing: border-box; width: 100%; height: 100%; margin: 0; border: 0; }
  body { overflow: hidden; }
</style>
<body><script type="module" src="/host.js"></script></body>
</html>
`;

export async function serve(): Promise<Server> {
  const sites = new Map<string, Site>();
  const script = await readFile(new URL('host.js', import.meta.url));

  const server = createServer((request, response) => {
    const site = sites.get(request.headers.host ?? '');
    const answer = site ? work(site, request, response) : player(request, response);
    answer.catch(() => response.destroy());
  });
  await new Promise<void>((ready, failed) =>
    server.once('error', failed).listen(0, '127.0.0.1', ready)
  );
  // Browsers find every name below localhost on this computer, and take it as secure. The works are below the player's
  // name, because a browser that blocks third-party storage would otherwise take theirs away.
  const host = `player.localhost:${(server.address() as AddressInfo).port}`;
  const page = `http://${host}`;
  const headers = workHeaders(page, { report: '/__ayr/report' });
  // Node answers these itself, without any header: a request that is too long, for example.
  server.on('clientError', (_, socket) => {
    if (socket.writable)
      socket.end(
        `HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Security-Policy: ${NOTHING}\r\n\r\n`
      );
  });

  // Nothing but the work's address gets into its frame (SEC-3).
  const policy = `default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; frame-src http://*.${host}`;

  async function player(request: IncomingMessage, response: ServerResponse) {
    const { pathname, search } = new URL(request.url ?? '/', page);
    const site = sites.get(`${search.slice(1)}.${host}`);
    const forScript = pathname === '/host.js';
    if (request.headers.host !== host || (!forScript && !site))
      return response.writeHead(404).end();
    if (site && pathname === '/heard') {
      site.heard(JSON.parse(await body(request, 10_000_000)));
      return response.writeHead(204).end();
    }
    if (site && pathname === '/start') {
      const origin = `http://${search.slice(1)}.${host}`;
      return response
        .setHeader('Content-Type', 'application/json')
        .end(JSON.stringify({ ...site.start, origin } satisfies Start));
    }
    response
      .setHeader('Content-Type', forScript ? 'text/javascript' : 'text/html')
      .setHeader('Content-Security-Policy', policy)
      .setHeader('Cross-Origin-Opener-Policy', 'same-origin')
      .end(forScript ? script : PAGE);
  }

  async function work(site: Site, request: IncomingMessage, response: ServerResponse) {
    const send = ({ status, headers }: Reply, body?: Uint8Array) =>
      response.writeHead(status, headers).end(body);
    const address = (request.url ?? '/').replace(/[?#].*$/s, '');
    if (address === '/__ayr/report') {
      for (const report of blocked(await body(request))) site.notice(report);
      return send(nothing(headers, 204));
    }
    const path = fileOf(address);
    const destination = request.headers['service-worker']
      ? 'serviceworker'
      : (request.headers['sec-fetch-dest'] as string | undefined);
    const asked = { method: request.method ?? '', range: request.headers.range, destination };
    if (isRefused(asked)) {
      // These two can go on after the work was closed.
      const what = { serviceworker: 'service worker', sharedworker: 'shared worker' }[destination!];
      if (what)
        site.notice({ type: 'blocked', directive: 'worker', what, file: path ?? '', line: 0 });
      return send(nothing(headers, 404));
    }
    const type = path !== null && (!site.only || site.only.has(path)) && site.work.types.get(path);
    let bytes: Uint8Array | null = null;
    if (type && /^(GET|HEAD)$/.test(asked.method))
      try {
        bytes = await site.work.read(path);
      } catch (error) {
        site.notice({ type: 'damaged', path, text: (error as Error).message });
        return response.destroy();
      }
    const answer = reply(asked, type ? { type, size: bytes?.length ?? 0 } : null, headers);
    if (answer.status === 404)
      site.notice({ type: 'missing', path: `/${path || address.slice(1)}` });
    send(answer, bytes?.subarray(answer.from, answer.to));
  }

  return {
    add(site) {
      const id = `w${randomBytes(6).toString('hex')}`;
      const name = `${id}.${host}`;
      sites.set(name, site);
      return { origin: `http://${name}`, page: `${page}/?${id}`, remove: () => sites.delete(name) };
    },
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}

async function body(request: IncomingMessage, most = 100_000): Promise<string> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request) if ((size += part.length) <= most) parts.push(part);
  return Buffer.concat(parts).toString('utf8');
}

/** What the browser's report about a blocked request says. A work can send one too, so nothing in it is certain. */
function blocked(text: string): Noticed[] {
  try {
    const report = JSON.parse(text)['csp-report'];
    const page = String(report['source-file'] ?? report['document-uri'] ?? '');
    return [
      {
        type: 'blocked',
        directive: String(report['effective-directive']).slice(0, 40),
        what: String(report['blocked-uri']).slice(0, 200),
        file: page.replace(/^https?:\/\/[^/]*\//, '').slice(0, 200),
        line: Number(report['line-number']) || 0,
      },
    ];
  } catch {
    return [];
  }
}
