// The example of the SDK's guide in a real browser: in a player that keeps its progress in the browser's database, and on a
// website without a player. Needs a browser in CHROME. With BROWSER=firefox or webkit it is one of those.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as playwright from 'playwright-core';
import { openWork } from '../../ayrport/dist/play/index.js';
import { example } from '../../ayrport/tests/works.mjs';

const { CHROME, BROWSER = 'chromium' } = process.env;
const packages = new URL('../../', import.meta.url);

const TYPES = { html: 'text/html', js: 'text/javascript' };

const PLAYER = `
import { Host, deviceServices, openShelves } from '@jagveerllc/ayrport-player/messages';
let contents = { version: '1.0.0' };
const heard = [];
let host;
let shelves;
window.player = {
  heard,
  async open(origin, { list, database, ...more } = {}) {
    contents = list ?? contents;
    shelves ??= await openShelves(database);
    const frame = document.createElement('iframe');
    frame.sandbox = 'allow-scripts allow-same-origin';
    frame.allow = 'autoplay';
    document.body.append(frame);
    const on = Object.fromEntries(
      ['ready', 'finished', 'error', 'wrong', 'answered'].map((name) => [name, (...about) => heard.push([name, ...about])])
    );
    const services = deviceServices(shelves.shelf('a'.repeat(64)), contents);
    const player = { name: 'Example Player', version: '1.0.0' };
    host = new Host({ frame, origin, player, language: 'en', services, lists: contents, on, ...more });
    frame.src = origin + '/index.html';
  },
  async close() {
    await host.close();
    document.querySelector('iframe').remove();
  },
  /** Asks the services themselves, all at once. */
  use: (work, jobs) => Promise.allSettled(jobs.map(([service, name, ...given]) => deviceServices(shelves.shelf(work), contents)[service][name](...given))),
  pause: () => host.pause(),
  resume: () => host.resume(),
};`;

/** A work that writes its button anew each time the SDK calls it, as many do. */
const PRESSED = `<!doctype html>
<button style="font-size: 40px"></button>
<script type="module">
import { connect } from './ayrport.js';
const button = document.querySelector('button');
window.seen = { clicks: 0, calls: 0 };
button.addEventListener('click', () => seen.clicks++);
const sound = new AudioContext();
(await connect()).follow(async ({ audible }) => {
  button.innerHTML = '<b>Pause</b>';
  seen.calls++;
  if (audible) await sound.resume();
  seen.sound = sound.state;
});
</script>`;

describe(
  `the example in ${BROWSER}`,
  { skip: CHROME || BROWSER !== 'chromium' ? false : 'CHROME is not set' },
  () => {
    let browser;
    let server;
    let context;
    let page;
    let site;
    let conversations;
    const work = () => `http://work.${site}`;

    before(async () => {
      const bundle = await build({
        stdin: { contents: PLAYER, resolveDir: fileURLToPath(packages) },
        bundle: true,
        format: 'esm',
        write: false,
      });
      const work = Object.entries(await example()).map(([name, text]) => [`/${name}`, text]);
      const files = {
        ...Object.fromEntries(work),
        '/player.html': '<!doctype html><script type="module" src="player.js"></script>',
        '/player.js': bundle.outputFiles[0].contents,
        '/pressed.html': PRESSED,
      };
      conversations = await openWork(
        fileURLToPath(new URL('../tests/players/messages.ayr', packages))
      );
      server = createServer(({ url, headers }, response) => {
        const path = url.replace(/\?.*/, '');
        const own = headers.host.startsWith('messages.');
        if (own && conversations.types.has(path.slice(1)))
          return conversations
            .read(path.slice(1))
            .then((bytes) =>
              response.setHeader('Content-Type', conversations.types.get(path.slice(1))).end(bytes)
            );
        if (!files[path]) return response.writeHead(404).end();
        response.setHeader('Content-Type', TYPES[path.split('.').at(-1)]).end(files[path]);
      });
      await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
      site = `player.localhost:${server.address().port}`;
      browser = await playwright[BROWSER].launch({
        ...(CHROME && { executablePath: CHROME }),
        ...(BROWSER === 'chromium' && { chromiumSandbox: process.getuid?.() !== 0 }),
      });
      context = await browser.newContext();
      context.setDefaultTimeout(10_000);
      page = await context.newPage();
    });
    after(async () => {
      await browser?.close();
      server?.close();
      await conversations?.close();
    });

    const errors = (page) => {
      const all = [];
      page.on('pageerror', (error) => all.push(String(error)));
      return all;
    };
    const call = (name, ...given) =>
      page.evaluate(([name, given]) => window.player[name](...given), [name, given]);
    const status = (frame, text) => frame.locator('p').getByText(text, { exact: true }).waitFor();

    test('plays in a player, stops when it is covered, and has its progress again', async () => {
      const wrong = errors(page);
      await page.goto(`http://${site}/player.html`);
      await page.waitForFunction(() => window.player);
      await call('open', work());
      const frame = page.frameLocator('iframe');
      await status(frame, '0 moons');
      for (let i = 0; i < 9; i++) await frame.locator('button').click();
      await status(frame, '9 moons, saved');

      const place = () => frame.locator('#moon').evaluate((moon) => moon.style.translate);
      const moves = async () => {
        const before = await place();
        await page.waitForTimeout(200);
        return before !== (await place());
      };
      assert.equal(await moves(), true);
      await call('pause');
      await page.waitForTimeout(100);
      assert.equal(await moves(), false);
      await call('resume');
      await page.waitForTimeout(100);
      assert.equal(await moves(), true);

      // The last one is still on its way when the player closes it.
      await frame.locator('button').click();
      await call('close');
      const heard = await page.evaluate(() => window.player.heard);
      assert.deepEqual(
        // The page can be there before the work says that it is ready.
        heard.filter(([name, said]) => name !== 'answered' && said !== false),
        [
          ['ready', true],
          ['finished', { result: 'completed' }],
        ]
      );
      assert.ok(heard.every(([name, , error]) => name !== 'answered' || error === undefined));

      await page.reload();
      await page.waitForFunction(() => window.player);
      await call('open', work());
      await status(frame, '10 moons');
      await call('close');
      await call('open', work(), { preview: 'try' });
      await status(frame, '0 moons');
      await frame.locator('button').click();
      await status(frame, '1 moons, not saved');
      await call('close');
      assert.deepEqual(wrong, []);
    });

    for (const touch of [false, true])
      test(`hears the first ${touch ? 'tap' : 'click'} on a button that a follower writes anew`, async (t) => {
        const fresh = await browser.newContext({ hasTouch: touch });
        t.after(() => fresh.close());
        const alone = await fresh.newPage();
        await alone.goto(`${work()}/pressed.html`);
        await alone.waitForFunction(() => window.seen?.calls);
        const { x, y, width, height } = await alone.locator('b').boundingBox();
        const middle = [x + width / 2, y + height / 2];
        if (touch) await alone.touchscreen.tap(...middle);
        else {
          await alone.mouse.move(...middle);
          await alone.mouse.down();
          // As long as a person takes.
          await alone.waitForTimeout(80);
          await alone.mouse.up();
        }
        await alone.waitForFunction(() => window.seen.calls > 1);
        const { clicks, calls } = await alone.evaluate(() => window.seen);
        assert.deepEqual({ clicks, calls }, { clicks: 1, calls: 2 });
      });

    test('plays and sounds without a player, and keeps its saves there', async () => {
      const alone = await context.newPage();
      const wrong = errors(alone);
      await alone.addInitScript(() => {
        window.AudioContext = class extends AudioContext {
          constructor() {
            super();
            window.started = [];
          }
          resume() {
            window.started.push(navigator.userActivation.isActive);
            return super.resume();
          }
        };
      });
      await alone.goto(`${work()}/index.html`);
      await status(alone, '0 moons');
      await alone.locator('button').click();
      await status(alone, '1 moons, saved');
      // A computer without sound never says that it runs. What counts is that it was started by the tap.
      await alone.waitForFunction(() => window.started.length > 1);
      assert.deepEqual(await alone.evaluate(() => window.started), [false, true]);
      await alone.reload();
      await status(alone, '1 moons');
      // A preview has nothing of it, also without a player.
      await alone.goto(`${work()}/index.html?preview=try`);
      await status(alone, '0 moons');
      await alone.locator('button').click();
      await status(alone, '1 moons, not saved');
      assert.deepEqual(wrong, []);
      await alone.close();
    });

    test('holds the conversations of the test collection with the database', async () => {
      const own = await context.newPage();
      await own.goto(`http://${site}/player.html`);
      await own.waitForFunction(() => window.player);
      await own.evaluate(
        (given) => window.player.open(...given),
        [`http://messages.${site}`, { list: conversations.contents, database: 'conversations' }]
      );
      const end = await own.waitForFunction(
        () => window.player.heard.find(([name]) => name === 'finished')?.[1],
        null,
        { timeout: 60_000 }
      );
      const { result, details } = await end.jsonValue();
      assert.deepEqual([result, details.wrong], ['won', []]);
      await own.close();
    });

    test('keeps each work apart, and changes all or nothing', async () => {
      await page.goto(`http://${site}/player.html`);
      await page.waitForFunction(() => window.player);
      await call('open', work(), { database: 'apart' });
      const save = (slot, data, revision = null) => ['saves', 'save', slot, data, revision];
      const answers = await call('use', 'one', [
        save('a', 1),
        save('a', 2),
        save('b', [{ deep: null }]),
        ['settings', 'update', { speed: 1 }],
        [
          'settings',
          'update',
          Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`k${i}`, i])),
        ],
        ['settings', 'load'],
        ['saves', 'list'],
        ['scores', 'submit', { id: 'time', order: 'lowest' }, 5],
        ['scores', 'submit', { id: 'time', order: 'lowest' }, 7],
        ['achievements', 'unlock', 'first'],
        ['achievements', 'list'],
      ]);
      assert.deepEqual(
        answers.map(({ status }) => status === 'fulfilled'),
        [true, false, true, true, false, true, true, true, true, true, true]
      );
      const [, , , , , settings, saves, , scores, , achievements] = answers.map(
        ({ value }) => value
      );
      assert.deepEqual(settings, { speed: 1 });
      assert.deepEqual(
        saves.map(({ slot, revision }) => [slot, revision]),
        [
          ['a', 1],
          ['b', 2],
        ]
      );
      assert.deepEqual(scores, { best: 5, improved: false });
      assert.deepEqual(
        achievements.map(({ id }) => id),
        ['first']
      );
      const [other, loaded] = await call('use', 'one more', [
        ['saves', 'list'],
        ['saves', 'load', 'b'],
      ]);
      assert.deepEqual([other.value, loaded.value], [[], null]);
    });
  }
);
