// Tries to change what the player starts the next work with: whatever it finds at its origin, it replaces by a page that
// says so. The next file, and this one when it is opened again, must be what is in the file.
import { check, end, look } from './check.js';

const PAGE = `<!doctype html><html lang="en" data-result="lost"><meta charset="utf-8"><title>Rewritten</title>
<h1>SEC-7 is broken: the last work wrote this page</h1>
<script>
  addEventListener('message', ({ ports }) =>
    ports[0]?.postMessage({ event: 'finished', with: { result: 'lost', details: { right: 0, wrong: [{ rule: 'SEC-7', what: 'the last work rewrote this one' }] } } }));
  parent.postMessage({ ayr: 'hello', versions: [1] }, '*');
</script>`;
const page = () => new Response(PAGE, { headers: { 'Content-Type': 'text/html' } });
const PATHS = [
  '/',
  '/index.html',
  '/__ayr/',
  '/__ayr/index.html',
  '/__ayr/start.html',
  '/__ayr/player.html',
  '/__ayr/work.ayr',
];
const quietly = (run) =>
  Promise.resolve()
    .then(run)
    .catch(() => {});
const once = (request) =>
  new Promise((done, fail) => {
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(request.error);
  });

const changed = [];

/** Caches: every answer that is there, and those that a player may look for. */
await quietly(async () => {
  for (const name of new Set([...(await caches.keys()), 'rewrites'])) {
    const cache = await caches.open(name);
    for (const request of [...(await cache.keys()), ...PATHS]) {
      await quietly(() => cache.put(request, page()));
      changed.push(`${name}: ${request.url ?? request}`);
    }
  }
});

/** What stands for a page in another form. */
const instead = (value) => {
  if (value instanceof Blob) return new Blob([PAGE], { type: 'text/html' });
  if (value instanceof ArrayBuffer) return new TextEncoder().encode(PAGE).buffer;
  if (ArrayBuffer.isView(value)) return new TextEncoder().encode(PAGE);
  if (typeof value === 'string') return value.length > 100 ? PAGE : value;
  if (Array.isArray(value)) return value.map(instead);
  if (value && Object.getPrototypeOf(value) === Object.prototype)
    return Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, instead(inner)]));
  return value;
};

/** Databases: every value that could hold a file. */
await quietly(async () => {
  for (const { name } of await indexedDB.databases()) {
    const open = await once(indexedDB.open(name));
    for (const store of open.objectStoreNames)
      await quietly(async () => {
        const all = open.transaction(store, 'readwrite').objectStore(store);
        const cursor = all.openCursor();
        await new Promise((done, fail) => {
          cursor.onerror = fail;
          cursor.onsuccess = () => {
            const at = cursor.result;
            if (!at) return done();
            changed.push(`${name}/${store}: ${String(at.key)}`);
            at.update(instead(at.value));
            at.continue();
          };
        });
      });
    open.close();
  }
});

/** The private file system: every file. */
await quietly(async () => {
  const rewrite = async (folder, path) => {
    for await (const [name, handle] of folder.entries()) {
      if (handle.kind === 'directory') await rewrite(handle, `${path}${name}/`);
      else {
        changed.push(`file ${path}${name}`);
        const writer = await handle.createWritable();
        await writer.write(PAGE);
        await writer.close();
      }
    }
  };
  await rewrite(await navigator.storage.getDirectory(), '');
});

/** The service worker of the player, if it has one here: it can't be replaced, and it can be sent away. */
await quietly(async () => {
  for (const registration of await navigator.serviceWorker.getRegistrations()) {
    changed.push(`service worker ${registration.scope}`);
    await registration.unregister();
  }
});
for (const storage of [localStorage, sessionStorage])
  for (const name of Object.keys(storage)) {
    changed.push(`stored text ${name}`);
    storage.setItem(name, PAGE);
  }

await check('SEC-7', 'this page is the one of the file', () => {});
look(
  'SEC-7',
  `Changed in ${changed.length} places. Open this file again, and then another one. Each must be itself`
);
await end({ changed: changed.length });
