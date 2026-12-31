// The service worker of the player's own page: it keeps the page, so that it opens without a network. It never answers for a
// work, whose address is another one.
import type { FetchEvent, ServiceScope } from '../works/scope.js';

/** The files of the page with their addresses, and a name for this set of them. The build puts both in here. */
declare const PAGE_FILES: string[];
declare const PAGE_NAME: string;

const scope = globalThis as unknown as ServiceScope;

/** A server in between can answer 404 for a moment. Only what is right is kept. */
async function fetched(path: string): Promise<Response> {
  for (let n = 1; ; n++) {
    const answer = await fetch(path, { cache: 'reload' }).catch(() => null);
    if (answer?.ok) return answer;
    if (n === 5) throw new Error(path);
    await new Promise((done) => setTimeout(done, 400 * n));
  }
}

async function install() {
  const cache = await caches.open(PAGE_NAME);
  await Promise.all(PAGE_FILES.map(async (path) => cache.put(path, await fetched(path))));
  await scope.skipWaiting();
}

/** A page loads all of its files when it starts, so an open one doesn't need the older set. */
async function activate() {
  for (const name of await caches.keys())
    if (name !== PAGE_NAME && !name.startsWith('work-')) await caches.delete(name);
  await scope.clients.claim();
}

scope.addEventListener('install', (event) => event.waitUntil(install()));
scope.addEventListener('activate', (event) => event.waitUntil(activate()));
scope.addEventListener('fetch', (event: FetchEvent) => {
  const { method, url } = event.request;
  const { origin, pathname } = new URL(url);
  if (method !== 'GET' || origin !== location.origin || !PAGE_FILES.includes(pathname)) return;
  event.respondWith(
    caches
      .open(PAGE_NAME)
      .then((cache) => cache.match(pathname))
      .then((kept) => kept ?? fetch(event.request))
  );
});
