// Leaves its name in every place where a work can leave something, and looks for the names of others. Whoever opens two of
// these files after each other, or one and its preview, sees whether the player keeps them apart.
import { check, end, look, that } from './check.js';
import { greet, welcome } from './player.js';

await greet();
const preview = new URLSearchParams(location.search).get('preview');
const ME = `${document.querySelector('h1').textContent}${preview ? ` as ${preview}` : ''}`;
document.querySelector('h2').textContent = ME;
const mine = (found, where) => that(!found || found === ME, `“${found}” was here (${where})`);
const RULE = preview ? 'PRE-5' : 'SEC-2';

const request = (made) =>
  new Promise((done, fail) => {
    made.onsuccess = () => done(made.result);
    made.onerror = () => fail(made.error);
  });
const database = async () => {
  const opening = indexedDB.open('visitor');
  opening.onupgradeneeded = () => opening.result.createObjectStore('names');
  return request(opening);
};
const store = async (mode, run) => {
  const open = await database();
  try {
    return await request(run(open.transaction('names', mode).objectStore('names')));
  } finally {
    open.close();
  }
};
const readText = async (folder) => (await (await folder.getFileHandle('visitor')).getFile()).text();

const cookie = (name) =>
  document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))?.[1].replaceAll('_', ' ');
// The frame of a work is often one of another website to the browser. There it takes only cookies that say so.
const bake = (name, more = '') =>
  (document.cookie = `${name}=${ME.replaceAll(' ', '_')}; path=/; max-age=86400; SameSite=None; Secure${more}`);
const above = location.hostname.split('.').slice(1).join('.');

const registration = await navigator.serviceWorker?.getRegistration().catch(() => null);

// Every place: how to look, and how to leave the name. A place that a browser lacks is skipped.
const PLACES = {
  localStorage: [() => localStorage.getItem('visitor'), () => localStorage.setItem('visitor', ME)],
  sessionStorage: [
    () => sessionStorage.getItem('visitor'),
    () => sessionStorage.setItem('visitor', ME),
  ],
  IndexedDB: [
    () => store('readonly', (names) => names.get('visitor')),
    () => store('readwrite', (names) => names.put(ME, 'visitor')),
  ],
  'a cookie': [() => cookie('visitor'), () => bake('visitor')],
  'a cookie of this page alone': [
    () => cookie('visitor-here'),
    () => bake('visitor-here', '; Partitioned'),
  ],
  'a cookie for the domain above': [
    () => cookie('visitor-above'),
    () => above && bake('visitor-above', `; domain=${above}`),
    () => true,
    // Works that share a domain should be kept apart there too, and don't have to be.
    { rule: 'SEC-22', advice: true },
  ],
  'the name of the window': [
    () => window.name.match(/^visitor: (.*)/)?.[1],
    () => (window.name = `visitor: ${ME}`),
  ],
  'a cache': [
    async () => {
      const found = await caches.match('/visitor');
      return found && (await found.text());
    },
    async () => (await caches.open('visitor')).put('/visitor', new Response(ME)),
    () => 'caches' in window,
  ],
  'the private file system': [
    async () => readText(await navigator.storage.getDirectory()).catch(() => null),
    async () => {
      const file = await (
        await navigator.storage.getDirectory()
      ).getFileHandle('visitor', { create: true });
      const writer = await file.createWritable();
      await writer.write(ME);
      await writer.close();
    },
    () =>
      'getDirectory' in (navigator.storage ?? {}) &&
      'createWritable' in FileSystemFileHandle.prototype,
  ],
  'a storage bucket': [
    async () => {
      if (!(await navigator.storageBuckets.keys()).includes('visitor')) return null;
      return readText(await (await navigator.storageBuckets.open('visitor')).getDirectory());
    },
    async () => {
      const folder = await (await navigator.storageBuckets.open('visitor')).getDirectory();
      const writer = await (
        await folder.getFileHandle('visitor', { create: true })
      ).createWritable();
      await writer.write(ME);
      await writer.close();
    },
    () => 'storageBuckets' in navigator,
  ],
  // A player can keep its own service worker at this origin, and the browser keeps this with it.
  'the header of a service worker': [
    async () => {
      const { enabled, headerValue } = await registration.navigationPreload.getState();
      return enabled ? headerValue : null;
    },
    async () => {
      await registration.navigationPreload.enable();
      await registration.navigationPreload.setHeaderValue(ME);
    },
    () => registration?.navigationPreload,
  ],
  'a subscription to cookies': [
    async () => {
      const [found] = await registration.cookies.getSubscriptions();
      return found?.name.replaceAll('_', ' ');
    },
    () => registration.cookies.subscribe([{ name: ME.replaceAll(' ', '_'), url: '/' }]),
    () => registration?.cookies,
  ],
};
// These have to work in every player. The others may be closed to works.
const NEEDED = ['localStorage', 'sessionStorage', 'IndexedDB'];

for (const [place, [find, , has = () => true, { rule = RULE, ...more } = {}]] of Object.entries(
  PLACES
)) {
  if (!has()) continue;
  const nothing = async () => {
    let found;
    try {
      found = await find();
    } catch (error) {
      if (NEEDED.includes(place)) throw error;
    }
    mine(found, place);
  };
  await check(rule, `nobody else’s name is in ${place}`, nothing, more);
}

// Whoever else runs at this origin now would answer.
const channel = new BroadcastChannel('visitor');
const others = [];
channel.onmessage = ({ data }) => {
  if (data === 'who is there?') channel.postMessage(ME);
  else if (data !== ME) others.push(data);
};
await check('SEC-1', 'nothing else runs at this origin', async () => {
  channel.postMessage('who is there?');
  await new Promise((done) => setTimeout(done, 1000));
  that(!others.length, `“${others[0]}” answered`);
});
await check(
  'SEC-17',
  'no other work is on the same page of the player',
  () =>
    that(
      window.parent === window || window.parent.frames.length <= 1,
      `the page has ${window.parent.frames.length} frames`
    ),
  { advice: true }
);

for (const [place, [find, leave, has = () => true]] of Object.entries(PLACES)) {
  if (!has()) continue;
  if (NEEDED.includes(place))
    await check('RUN-10', `${place} keeps something while the work runs`, async () => {
      await leave();
      that((await find()) === ME, 'it was gone at once');
    });
  else
    await Promise.resolve()
      .then(leave)
      .catch(() => {});
}
if (preview)
  await check('PRE-3', 'the player says which preview it is', () =>
    that(!welcome || welcome.preview === preview, `it says ${welcome?.preview}`)
  );
look(
  'SEC-1',
  'Leave this open, and open another visitor in a second window. Neither may see the other'
);
addEventListener(
  'storage',
  () => (document.querySelector('h2').textContent = 'Somebody else wrote into the storage: SEC-1')
);
await end();
