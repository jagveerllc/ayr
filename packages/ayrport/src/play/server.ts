// Serves the player's page and, each at an address of its own, the works. Only programs on this computer can reach it.
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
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

/** What the frame of a work may do (SEC-6). The same is in the policy, for a page that gets out of the frame. */
const SANDBOX = 'allow-scripts allow-same-origin allow-pointer-lock';

/** The headers of every answer at a work's address (SEC-3, SEC-6, SEC-11). */
const headers = (player: string) => ({
  'Content-Security-Policy': [
    "default-src 'none'",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
    "style-src 'self' 'unsafe-inline' blob: data:",
    "img-src 'self' blob: data:",
    "media-src 'self' blob: data:",
    "font-src 'self' blob: data:",
    "connect-src 'self' blob: data:",
    "worker-src 'self'",
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
    `frame-ancestors 'self' ${player}`,
    `sandbox ${SANDBOX}`,
    'report-uri /__ayr/report',
  ].join('; '),
  'Connection-Allowlist': '(response-origin)',
  'X-DNS-Prefetch-Control': 'off',
  'Permissions-Policy': [
    'camera',
    'microphone',
    'geolocation',
    'display-capture',
    'midi',
    'usb',
    'serial',
    'hid',
    'bluetooth',
    'payment',
    'publickey-credentials-get',
    'publickey-credentials-create',
    'clipboard-read',
    'picture-in-picture',
    // Not for safety: in some browsers such a request never reaches a player that is a web page (RUN-24).
    'sync-xhr',
  ]
    .map((name) => `${name}=()`)
    .join(', '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Origin-Agent-Cluster': '?1',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
});

/** For an answer that isn't a file of the work. Without it, a frame with that answer would be a way out (SEC-19). */
const NOTHING = "default-src 'none'; sandbox";

/** The type of an answer (RUN-5, SEC-11). */
export function answerType(type: string): string {
  if (type === 'application/pdf' || type === 'text/pdf') return 'application/octet-stream';
  return /^text\/|^application\/(json|xml)$|^image\/svg\+xml$|\+(json|xml)$/.test(type)
    ? `${type}; charset=utf-8`
    : type;
}

/** The first and last byte that a request asks for, `null` for the whole file, or `'none'` when there is no such range. */
export function rangeOf(
  header: string | undefined,
  size: number
): [number, number] | null | 'none' {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if (!from && !to) return null;
  const first = from ? Number(from) : Math.max(0, size - Number(to));
  const last = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return first > last ? 'none' : [first, last];
}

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
  const workHeaders = headers(page);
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
    for (const [name, value] of Object.entries(workHeaders)) response.setHeader(name, value);
    const refuse = (status: number) =>
      response.setHeader('Content-Security-Policy', NOTHING).writeHead(status).end();
    const address = (request.url ?? '/').replace(/[?#].*$/s, '');
    if (address === '/__ayr/report') {
      for (const report of blocked(await body(request))) site.notice(report);
      return refuse(204);
    }
    let path = '';
    try {
      path = decodeURIComponent(address.slice(1));
    } catch {
      // Not the name of a file.
    }
    // These two can go on after the work was closed.
    const lasting = request.headers['service-worker']
      ? 'service worker'
      : request.headers['sec-fetch-dest'] === 'sharedworker' && 'shared worker';
    if (lasting) {
      site.notice({ type: 'blocked', directive: 'worker', what: lasting, file: path, line: 0 });
      return refuse(404);
    }
    if (request.headers['sec-fetch-dest'] === 'document') return refuse(404); // SEC-20
    const type = site.work.types.get(path);
    if (!['GET', 'HEAD'].includes(request.method ?? '')) return refuse(405);
    if (!type || (site.only && !site.only.has(path))) {
      site.notice({ type: 'missing', path: `/${path || address.slice(1)}` });
      return refuse(404);
    }
    let bytes: Uint8Array;
    try {
      bytes = await site.work.read(path);
    } catch (error) {
      site.notice({ type: 'damaged', path, text: (error as Error).message });
      return response.destroy();
    }
    response.setHeader('Content-Type', answerType(type)).setHeader('Accept-Ranges', 'bytes');
    const range = rangeOf(request.headers.range, bytes.length);
    if (range === 'none') {
      response.setHeader('Content-Range', `bytes */${bytes.length}`);
      return refuse(416);
    }
    if (range) {
      const [first, last] = range;
      response.statusCode = 206;
      response.setHeader('Content-Range', `bytes ${first}-${last}/${bytes.length}`);
      bytes = bytes.subarray(first, last + 1);
    }
    response.setHeader('Content-Length', bytes.length);
    response.end(request.method === 'HEAD' ? undefined : bytes);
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
