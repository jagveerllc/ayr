// The service worker at a work's address. It answers every request there with the files that the reader of the player's page
// gives it, piece by piece, and keeps nothing: what a work could change would otherwise start the next one (SEC-7).
import { type Reply, fileOf, isRefused, nothing, reply, workHeaders } from '../serving.js';
import {
  CLEAR,
  type Given,
  KEEPER,
  PIECE,
  PROTOCOL,
  WIPE,
  type Want,
  keeperHeaders,
  playerOrigin,
} from './protocol.js';
import type { FetchEvent, ServiceScope } from './scope.js';

/** The text of the keeper's page, which the build puts in here: so it is there without a network, and nobody can change it. */
declare const KEEPER_PAGE: string;

const scope = globalThis as unknown as ServiceScope;
const player = playerOrigin(location.origin);
const headers = workHeaders(player);
const wait = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const isKeeper = ({ url }: { url: string }) => new URL(url).pathname === KEEPER;

type Asking = (want: Omit<Want, 'id'>) => Promise<Given>;

let line: Promise<Asking> | null = null;

/** Finds the keeper and has it connect this worker with the reader. The browser stops workers, and then this starts anew. */
async function connect(): Promise<Asking> {
  // While the work is busy, the keeper is too, because they share a thread. So this has patience.
  for (let round = 0; round < 60; round++) {
    const windows = await scope.clients.matchAll({ includeUncontrolled: true, type: 'window' });
    const keeper = windows.find(isKeeper);
    if (!keeper) {
      if (round > 10) break;
      await wait(200);
      continue;
    }
    const { port1, port2 } = new MessageChannel();
    const here = new Promise<true>((done) => (port1.onmessage = () => done(true)));
    keeper.postMessage('line', [port2]);
    if (!(await Promise.race([here, wait(5000)]))) {
      port1.close();
      continue;
    }
    const open = new Map<number, (given: Given) => void>();
    let last = 0;
    port1.onmessage = ({ data }) => {
      const given = data as Given;
      open.get(given.id)?.(given);
      open.delete(given.id);
    };
    return (want) =>
      new Promise((done) => {
        open.set(++last, done);
        port1.postMessage({ id: last, ...want } satisfies Want);
      });
  }
  throw new Error('The page of the player is gone.');
}

const ask: Asking = async (want) => {
  line ??= connect();
  try {
    return await (
      await line
    )(want);
  } catch (error) {
    line = null;
    throw error;
  }
};

/** The bytes from `from` to `to`, or `null` when the file is damaged. */
async function piece(path: string, from: number, to: number): Promise<Uint8Array | null> {
  const given = await ask({ path, from, to });
  return 'bytes' in given && given.bytes ? new Uint8Array(given.bytes) : null;
}

const answer = ({ status, headers }: Reply, body: BodyInit | null = null) =>
  new Response(body, { status, headers });

async function work(request: Request, path: string | null): Promise<Response> {
  const asked = {
    method: request.method,
    range: request.headers.get('range'),
    destination: request.destination,
  };
  if (path === null || isRefused(asked)) return answer(nothing(headers, 404));
  const given = await ask({ path });
  const damaged = () => answer(nothing(headers, 500));
  if ('damaged' in given) return damaged();
  const file = 'file' in given ? given.file : null;
  const about = reply(asked, file, headers);
  let { from, to } = about;
  if (from >= to) return answer(about);
  if (given.bytes) return answer(about, given.bytes.slice(from, to));
  // The first piece comes before the answer, because all of the file is compared before it is there (ZIP-20).
  let next = await piece(path, from, Math.min(from + PIECE, to));
  if (!next) return damaged();
  if (from + next.length >= to) return answer(about, next as Uint8Array<ArrayBuffer>);
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(stream) {
        next ??= await piece(path, from, Math.min(from + PIECE, to));
        if (!next?.length) return stream.error(new Error('The file can’t be read any more.'));
        stream.enqueue(next);
        from += next.length;
        next = null;
        if (from >= to) stream.close();
      },
    },
    { highWaterMark: 0 }
  );
  return answer(about, body);
}

scope.addEventListener('install', (event) => event.waitUntil(scope.skipWaiting()));
scope.addEventListener('activate', (event) => event.waitUntil(scope.clients.claim()));

scope.addEventListener('message', (event) => {
  const [port] = event.ports;
  if (!port || !event.source || !isKeeper(event.source)) return;
  if (event.data === 'protocol') {
    // The keeper begins: whatever was there before belongs to another start.
    line = null;
    port.postMessage(PROTOCOL);
  } else if (event.data === 'others') {
    const me = event.source.id;
    event.waitUntil(
      scope.clients
        .matchAll({ includeUncontrolled: true, type: 'all' })
        // Firefox counts this worker too.
        .then((all) =>
          port.postMessage(
            all.filter(({ id, url }) => id !== me && url !== location.href).map(({ url }) => url)
          )
        )
    );
  }
});

scope.addEventListener('fetch', (event: FetchEvent) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  // The policy has refused other addresses already.
  if (origin !== location.origin) return event.respondWith(Response.error());
  if (pathname.startsWith(CLEAR) || pathname.startsWith(WIPE)) return;
  if (pathname === KEEPER && request.destination !== 'document')
    return event.respondWith(new Response(KEEPER_PAGE, { headers: keeperHeaders(player) }));
  if (pathname.startsWith('/__ayr/')) return event.respondWith(answer(nothing(headers, 404)));
  event.respondWith(work(request, fileOf(pathname)).catch(() => answer(nothing(headers, 503))));
});
