// What a work's address answers: its headers, and which part of which file. A service worker, a server for tests and the
// configuration of a web server all take it from here, so that no way to a work has weaker rules than another.

/**
 * What the frame of a work may do (SEC-6). The same is in the policy, for a page that gets out of the frame. A form tells its
 * script about `submit` only with `allow-forms` (SEC-26), and `form-action` in the policy keeps it from being sent.
 */
export const SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-pointer-lock';
/** What the frame hands on to a work (RUN-13). The small window that stays on top would outlive the work. */
export const ALLOW = "autoplay; fullscreen; gamepad; picture-in-picture 'none'";

/** For an answer that isn't a file of the work. Without it, a frame with that answer would be a way out (SEC-19). */
export const NOTHING = "default-src 'none'; sandbox";

/** What no page at a work's address may use, whatever a work asks the browser for. */
export const CLOSED = [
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
  .join(', ');

export type Headers = Record<string, string>;

/** The headers of every answer at a work's address (SEC-3, SEC-6, SEC-11). `player` is the origin of the player's page. */
export const workHeaders = (player: string, { report }: { report?: string } = {}): Headers => ({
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
    ...(report ? [`report-uri ${report}`] : []),
  ].join('; '),
  'Connection-Allowlist': '(response-origin)',
  'X-DNS-Prefetch-Control': 'off',
  'Permissions-Policy': CLOSED,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Origin-Agent-Cluster': '?1',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
});

/** The type of an answer (RUN-5, SEC-11). */
export function answerType(type: string): string {
  if (type === 'application/pdf' || type === 'text/pdf') return 'application/octet-stream';
  return /^text\/|^application\/(json|xml)$|^image\/svg\+xml$|\+(json|xml)$/.test(type)
    ? `${type}; charset=utf-8`
    : type;
}

/** The first and last byte that a request asks for, `null` for the whole file, or `'none'` when there is no such range. */
export function rangeOf(
  header: string | null | undefined,
  size: number
): [number, number] | null | 'none' {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if (!from && !to) return null;
  const first = from ? Number(from) : Math.max(0, size - Number(to));
  const last = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return first > last ? 'none' : [first, last];
}

/** The name of the file that the path of an address means (RUN-4), or `null` when it can't be one. */
export function fileOf(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname.slice(1));
  } catch {
    return null;
  }
}

/** The address of an `entry`, whose name isn't encoded (LIST-5). */
export function entryAddress(origin: string, entry: string): string {
  const end = entry.search(/[?#]|$/);
  const name = entry.slice(0, end).split('/').map(encodeURIComponent).join('/');
  return `${origin}/${name}${entry.slice(end)}`;
}

/** A request at a work's address. */
export interface Asked {
  method: string;
  /** The `Range` of the request. */
  range?: string | null | undefined;
  /** What the browser wants it for: `Sec-Fetch-Dest`, or the `destination` of a request. */
  destination?: string | null | undefined;
}

/** An answer without its bytes: `from` and `to` say which of the file belong to it. */
export interface Reply {
  status: number;
  headers: Headers;
  from: number;
  to: number;
}

/**
 * Whether a request is one that no work may make: a page outside of its frame (SEC-20), or a worker that can go on after
 * the work was closed (SEC-6).
 */
export const isRefused = ({ destination }: Asked): boolean =>
  /^(document|sharedworker|serviceworker)$/.test(destination ?? '');

/** An answer without a file. */
export const nothing = (headers: Headers, status: number, more: Headers = {}): Reply => ({
  status,
  // Without a type, a browser would save it as a file.
  headers: {
    ...headers,
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Security-Policy': NOTHING,
    ...more,
  },
  from: 0,
  to: 0,
});

/** The answer to a request for `file`, which is `null` when the work has none with that name. */
export function reply(
  asked: Asked,
  file: { type: string; size: number } | null,
  headers: Headers
): Reply {
  if (isRefused(asked)) return nothing(headers, 404);
  if (asked.method !== 'GET' && asked.method !== 'HEAD') return nothing(headers, 405);
  if (!file) return nothing(headers, 404);
  const { type, size } = file;
  const range = rangeOf(asked.range, size);
  if (range === 'none') return nothing(headers, 416, { 'Content-Range': `bytes */${size}` });
  const [first, last] = range ?? [0, size - 1];
  return {
    status: range ? 206 : 200,
    headers: {
      ...headers,
      'Content-Type': answerType(type),
      'Accept-Ranges': 'bytes',
      'Content-Length': String(last + 1 - first),
      ...(range && { 'Content-Range': `bytes ${first}-${last}/${size}` }),
    },
    from: first,
    to: asked.method === 'HEAD' ? first : last + 1,
  };
}
