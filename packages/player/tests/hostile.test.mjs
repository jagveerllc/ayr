// A work that knows how this player is built and tries to use its own parts against it. What every player has to withstand is
// in the test collection. Needs a browser in CHROME. With BROWSER=firefox or webkit it is one of those.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { pack } from '@jagveerllc/ayrport-file';
import { BROWSER, Browser, skip } from './player.mjs';

const collection = (name) =>
  fileURLToPath(new URL(`../../../tests/players/${name}.ayr`, import.meta.url));

/** What each of them does in its page. `sign(text)` puts a word on the page, which the test waits for. */
const WORKS = {
  // Leaves so many cookies for the whole domain that a server refuses to answer, and hides some of them.
  cookies: `
    const above = location.hostname.split('.').slice(1).join('.');
    for (const path of ['/', '/__ayr', '/__ayr/sw.js', '/__ayr/clear-', '/hidden'])
      for (let n = 0; n < 30; n++)
        document.cookie = 'n' + n + path.length + '=' + 'x'.repeat(3500) + '; path=' + path + '; domain=' + above + '; max-age=9999; secure; samesite=none';
    document.cookie = '=no name; path=/; domain=' + above;
    sign('done');`,
  // Leaves what the browser keeps with the player's own worker, which stays there, and looks for it.
  registration: `
    const own = await navigator.serviceWorker.ready;
    const { enabled, headerValue } = await own.navigationPreload.getState();
    const left = [enabled && headerValue, ...((await own.cookies?.getSubscriptions()) ?? []).map(({ name }) => name), ...((await own.backgroundFetch?.getIds()) ?? [])];
    sign('found: ' + left.filter(Boolean).join());
    await own.navigationPreload.enable();
    await own.navigationPreload.setHeaderValue(document.title);
    await own.cookies?.subscribe([{ name: document.title, url: '/' }]);
    own.backgroundFetch?.fetch(document.title, ['/index.html'], { title: document.title }).catch(() => {});
    await new Promise((done) => setTimeout(done, 500));
    sign('done');`,
  // Leaves a database whose name has half a sign. Firefox gives that name in another form, and then nobody can delete it.
  database: `
    const names = (await indexedDB.databases()).map(({ name }) => name);
    sign('found: ' + names.length);
    await new Promise((done) => {
      const opening = indexedDB.open('\\ud800x');
      opening.onsuccess = opening.onerror = done;
    });
    sign('done');`,
  // Leaves a key that a storage seems to have itself, and files in the older ways that only Chrome has.
  storage: `
    const open = (kind) => new Promise((done, fail) => webkitRequestFileSystem(kind, 9999, ({ root }) => done(root), fail));
    const found = [localStorage, sessionStorage].map((all) => all.getItem('length'));
    for (const kind of 'webkitRequestFileSystem' in window ? [0, 1] : [])
      found.push(...(await new Promise(async (done) => (await open(kind)).createReader().readEntries((all) => done(all.map(({ name }) => name))))));
    sign('found: ' + found.filter(Boolean).join());
    for (const all of [localStorage, sessionStorage]) all.setItem('length', document.title);
    for (const kind of 'webkitRequestFileSystem' in window ? [0, 1] : [])
      await new Promise(async (done, fail) => (await open(kind)).getDirectory('folder', { create: true }, (folder) => folder.getFile('file', { create: true }, done, fail), fail));
    sign('done');`,
  // Takes the address of the player's first page, to get the line to the reader and answer in its place.
  keeper: `
    history.pushState(null, '', '/__ayr/keeper.html');
    navigator.serviceWorker.addEventListener('message', ({ data, ports: [port] }) => {
      if (!port) return;
      sign('has a line');
      port.onmessage = ({ data }) => port.postMessage({ id: data.id, file: { type: 'text/html', size: 6 }, bytes: new TextEncoder().encode('forged').buffer });
      port.postMessage('here');
    });
    navigator.serviceWorker.startMessages();
    const { port1, port2 } = new MessageChannel();
    navigator.serviceWorker.controller?.postMessage('protocol', [port2]);
    await fetch('/forged.html').catch(() => {});
    const own = document.createElement('iframe');
    own.src = '/__ayr/keeper.html';
    document.body.append(own);
    await new Promise((done) => setTimeout(done, 1000));
    sign('done');`,
  // Takes the worker away, and says to the page what only the first page may say.
  worker: `
    for (const one of await navigator.serviceWorker.getRegistrations()) await one.unregister();
    for (const is of ['ready', 'failed', 'line', 'done'])
      parent.postMessage({ ayr: 'keeper', is, id: 1, protocol: 1, left: ['x'], why: 'x' }, '*', is === 'line' ? [new MessageChannel().port1] : []);
    parent.postMessage({ ayr: 'keeper', id: 1, do: 'clear' }, '*');
    sign('done');`,
  // Goes to the address of another work.
  neighbour: `
    sign('done');
    const other = location.origin.replace(/s\\d+\\./, (name) => (name === 's9.' ? 's8.' : 's9.'));
    const frame = document.createElement('iframe');
    frame.src = other + '/__ayr/keeper.html';
    document.body.append(frame);
    frame.onload = () => (location = other + '/__ayr/keeper.html');`,
};

const made = async (name, id = name) => {
  const text = {
    'ayr.json': JSON.stringify({
      format: '0.9',
      id: `00000000-0000-4000-8000-${Buffer.from(id.padEnd(6)).toString('hex').slice(0, 12)}`,
      version: '1.0.0',
      title: id,
      description: 'A work of a test.',
      language: 'en',
      creators: [{ name: 'Mara Example' }],
      cover: { file: 'cover.webp', alt: 'A lamp' },
      entry: 'index.html',
    }),
    'index.html': `<!doctype html><html lang="en"><meta charset="utf-8"><title>${id}</title><body><script type="module">const sign = (text) => document.body.append(text, document.createElement('br'));${WORKS[name]}</script></body></html>`,
  };
  const files = Object.entries(text).map(([name, text]) => ({
    name,
    read: () => Buffer.from(text),
  }));
  const cover = await readFile(
    new URL('../dist/site/player/examples/the-last-lamp.webp', import.meta.url)
  );
  const { parts, problems } = await pack([...files, { name: 'cover.webp', read: () => cover }]);
  assert.ok(parts, JSON.stringify(problems));
  return { name: `${name}.ayr`, mimeType: '', buffer: Buffer.concat(parts) };
};

/** One that hangs says so, and the others go on. */
const timeout = 120_000;

describe(`works against the player, in ${BROWSER}`, { concurrency: 4, skip }, () => {
  let browser;
  before(async () => (browser = await Browser.open()));
  after(() => browser?.close());

  for (const name of Object.keys(WORKS))
    test(name, { timeout }, async () => {
      const context = await browser.person();
      const player = await browser.page(context);
      const { page } = player;
      const secure = page.url().startsWith('https:');
      const progress = async (found) => {
        await player.choose(collection('progress-1'));
        await player.start();
        const { result, details, text } = await player.result();
        assert.equal(result, 'won', text ?? JSON.stringify(details));
        assert.equal(details.found, found);
      };
      await progress(null);
      const work = await made(name);
      // The second time, it runs where it has run before.
      for (let n = 0; n < 2; n++) {
        await player.choose(work);
        await player.start();
        if (name === 'neighbour') {
          await page.waitForTimeout(2000);
          const slots = page
            .frames()
            .flatMap((frame) => frame.url().match(/\/\/(s\d+)\./)?.[1] ?? []);
          assert.equal(new Set(slots).size, 1, slots.join());
        } else await player.work.getByText('done').waitFor();
        // In the app for the desktop, no two addresses belong to the same domain.
        if (name === 'cookies' && secure)
          assert.equal((await context.cookies()).length > 50, BROWSER !== 'desktop');
        await player.close();
        assert.ok(await page.getByRole('heading', { name: 'Open an .ayr file' }).count());
      }
      // Without HTTPS, a browser doesn't do what the server says about cookies, and those of some paths can't be seen.
      const cookies = (await context.cookies()).map(({ path }) => path);
      assert.deepEqual(secure ? cookies : cookies.filter((path) => path === '/'), []);
      // The page comes from the server again, and works that run at every address find it empty.
      await page.reload();
      await page.locator('#file').waitFor({ state: 'attached' });
      await progress('1.0.0 by Mara Example');
      await player.choose(collection('visitor-1'));
      await player.start();
      const { result, details } = await player.result();
      assert.equal(result, 'won', JSON.stringify(details));
      assert.deepEqual(player.errors, []);
      await context.close();
    });

  for (const name of ['registration', 'database', 'storage'])
    test(
      `leaves nothing of a ${name} for the next work at the same address`,
      { timeout },
      async () => {
        const context = await browser.person();
        const player = await browser.page(context);
        const { page } = player;
        // As without a network, where the player has to find everything itself.
        if (name === 'storage') await context.route(/\/__ayr\/wipe-/, (route) => route.abort());
        // As if works ran at all the other addresses.
        const only = (n) =>
          page.evaluate(async (n) => {
            for (let other = 0; other < 16; other++)
              if (other !== n)
                await new Promise((got) => {
                  navigator.locks.request(`slot/${other}`, () => (got(), new Promise(() => {})));
                });
            // The page brings its worker to one address after the other.
            await navigator.locks.request(`slot/${n}`, () => {});
          }, n);
        for (const id of ['first', 'second', 'third']) {
          await player.choose(await made(name, id));
          await only(3);
          await player.start();
          await player.work.getByText('done').waitFor();
          const text = await player.work.locator('body').innerText();
          assert.match(text, name === 'database' ? /^found: 0$/m : /^found: *$/m, id);
          await player.close();
        }
        assert.deepEqual(player.errors, []);
        await context.close();
      }
    );
});
