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

const made = async (name) => {
  const text = {
    'ayr.json': JSON.stringify({
      format: '0.9',
      id: `00000000-0000-4000-8000-${Buffer.from(name.padEnd(6)).toString('hex').slice(0, 12)}`,
      version: '1.0.0',
      title: name,
      description: 'A work of a test.',
      language: 'en',
      creators: [{ name: 'Mara Example' }],
      cover: { file: 'cover.webp', alt: 'A lamp' },
      entry: 'index.html',
    }),
    'index.html': `<!doctype html><html lang="en"><meta charset="utf-8"><title>${name}</title><body><script type="module">const sign = (text) => document.body.append(text, document.createElement('br'));${WORKS[name]}</script></body></html>`,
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

describe(`works against the player, in ${BROWSER}`, { concurrency: 4, skip }, () => {
  let browser;
  before(async () => (browser = await Browser.open()));
  after(() => browser?.close());

  for (const name of Object.keys(WORKS))
    test(name, async () => {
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
        if (name === 'cookies' && secure) assert.ok((await context.cookies()).length > 50);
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
});
