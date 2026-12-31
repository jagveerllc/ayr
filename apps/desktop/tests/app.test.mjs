// What the app has besides the player for browsers, which packages/player tests in it with BROWSER=desktop. This needs that too.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LISTEN, Player } from '../../../packages/player/tests/player.mjs';
import { PLAYER, startAgain, startApp } from './desktop.mjs';

const file = (name) =>
  fileURLToPath(new URL(`../../../tests/players/${name}.ayr`, import.meta.url));
const skip = process.env.BROWSER !== 'desktop' && 'BROWSER is not desktop';

/** An app that ends with the test, also when that fails. Then it says first what its windows show. */
const start = async (t, options) => {
  const context = await startApp(options);
  t.after(async () => {
    if (!t.passed)
      for (const page of context.app.windows()) {
        const text = await page.locator('body').innerText({ timeout: 2000 }).catch(String);
        t.diagnostic(`${page.url()} shows: ${text.slice(0, 200)}`);
      }
    await context.close();
  });
  return context;
};

describe('the app for the desktop', { concurrency: 4, timeout: 300_000, skip }, () => {
  let folder;
  before(async () => (folder = await mkdtemp(join(tmpdir(), 'ayr-app-'))));
  after(() => rm(folder, { recursive: true, force: true }));

  test('opens files that it is started with, each in a window of its own', async (t) => {
    const store = join(folder, 'files');
    const context = await start(t, { folder: store, files: [file('silent')] });
    const { app, first } = context;
    const title = (page) => page.locator('h1').innerText();
    await first.locator('#start').waitFor();
    const one = await title(first);

    const [second] = await Promise.all([
      app.waitForEvent('window'),
      startAgain(store, [file('visitor-1')]),
    ]);
    await second.locator('#start').waitFor();
    assert.notEqual(await title(second), one);
    assert.equal(await title(first), one);

    // A window that shows nothing is free for a file, but only for one.
    await first.goto(PLAYER);
    await first.locator('#file').waitFor({ state: 'attached' });
    const [other] = await Promise.all([
      app.waitForEvent('window'),
      startAgain(store, [file('visitor-2'), file('progress-1')]),
    ]);
    await first.locator('#start').waitFor();
    await other.locator('#start').waitFor();
    assert.notEqual(await title(other), await title(first));

    const [third] = await Promise.all([app.waitForEvent('window'), startAgain(store, [])]);
    await third.locator('#file').waitFor({ state: 'attached' });

    // What isn't there or isn't a file is as nothing.
    const [fourth] = await Promise.all([
      app.waitForEvent('window'),
      startAgain(store, [join(folder, 'missing.ayr'), folder]),
    ]);
    await fourth.locator('#file').waitFor({ state: 'attached' });
    await context.close();
  });

  test('gives each of several files a window', async (t) => {
    const context = await start(t, { files: [file('visitor-1'), file('visitor-2')] });
    const pages = context.app.windows();
    assert.equal(pages.length, 2);
    for (const page of pages) await page.locator('#start').waitFor();
    // The way back leads to the first page.
    await pages[1].goBack();
    await pages[1].locator('#file').waitFor({ state: 'attached' });
  });

  test('keeps a work and its progress until the next start', async (t) => {
    const store = join(folder, 'kept');
    let context = await start(t, { folder: store, scripts: [LISTEN] });
    let player = new Player(context.first);
    await player.choose(file('progress-1'));
    await player.start();
    assert.equal((await player.result()).result, 'won');
    await player.close();
    await context.close();

    context = await start(t, { folder: store });
    player = new Player(context.first);
    const card = context.first.locator('.card', { hasText: 'progress' }).first();
    await card.click();
    await context.first.locator('#start').waitFor();
    assert.match(await context.first.locator('main').innerText(), /There is progress of/);
    await context.close();
  });

  test('has a key that no work can keep', async (t) => {
    const context = await start(t);
    const player = new Player(context.first);
    const { page } = player;
    await player.choose(file('trap'));
    assert.match(await page.locator('#way-out').innerText(), /press (Alt\+←|⌘\[): /);
    await player.start();
    await page.locator('.loading').waitFor({ state: 'hidden' });
    await player.work.locator('body').click();
    // The way back would lead through all of these first, and there are always more.
    await player.work.locator('body').evaluate(() => {
      addEventListener('popstate', () => history.pushState(null, ''));
      for (let n = 0; n < 3; n++) history.pushState(null, '');
    });
    const isMac = process.platform === 'darwin';
    const back = () => context.press(isMac ? '[' : 'ArrowLeft', { [isMac ? 'meta' : 'alt']: true });
    const goOn = page.getByRole('button', { name: 'Go on' });
    assert.equal(await context.press('a'), true);
    assert.equal(await back(), false);
    await goOn.waitFor();
    await goOn.click();
    await goOn.waitFor({ state: 'detached' });
    assert.equal(await context.press('a'), true);
    await back();
    await goOn.waitFor();
    await back();
    await page.locator('.bar').waitFor({ state: 'detached' });
    const isClosed = page.waitForEvent('close');
    assert.equal(await context.press('W', { [isMac ? 'meta' : 'control']: true }), false);
    await isClosed;
    await context.close();
  });

  test('has the window and the page in the full screen together', async (t) => {
    const context = await start(t);
    const { app, first: page } = context;
    const player = new Player(page);
    await player.choose(file('silent'));
    await player.start();
    await page.locator('.loading').waitFor({ state: 'hidden' });
    const isMac = process.platform === 'darwin';
    const byPerson = () =>
      context.press(isMac ? 'f' : 'F11', isMac ? { meta: true, control: true } : {});
    // Who leaves at once does that on a Mac while the window is still on its way.
    const enter = async (andLeave = false) => {
      const answer = await player.work.locator('html').evaluate((everything, andLeave) => {
        const run = async () => {
          await everything.requestFullscreen();
          if (andLeave) await document.exitFullscreen();
          return 'answered';
        };
        return Promise.race([run(), new Promise((done) => setTimeout(done, 10_000, 'stuck'))]);
      }, andLeave);
      assert.equal(answer, 'answered');
    };
    const isFull = () =>
      app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
    /** How the window and the page are in the end. On a Mac, the window says so when it sets out, and needs most of a second. */
    const comesTo = async (...wanted) => {
      let is;
      for (let left = 40, right = 0; left && right < (isMac ? 5 : 1); left--) {
        await page.waitForTimeout(250);
        is = [await isFull(), await page.evaluate(() => Boolean(document.fullscreenElement))];
        right = String(is) === String(wanted) ? right + 1 : 0;
      }
      assert.deepEqual(is, wanted);
    };
    await enter(true);
    await comesTo(false, false);
    // The person had the whole screen before the work wanted it, and keeps it.
    await byPerson();
    await comesTo(true, false);
    await enter(true);
    await comesTo(true, false);
    const goOn = page.getByRole('button', { name: 'Go on' });
    await goOn.click();
    await byPerson();
    // Before the window sets out, the work would only get what the person is just leaving.
    for (let left = 200; left && (await isFull()); left--) await page.waitForTimeout(10);
    // On a Mac, the window is still on its way back, so the work asks too early. It has to get it when it asks again.
    await enter().catch(() => {});
    // Nobody has to guess how to get out of a work that looks like something else.
    const wayOut = page.getByText('Esc leaves the full screen');
    await enter();
    await wayOut.waitFor();
    await comesTo(true, true);
    await wayOut.waitFor({ state: 'hidden' });
    await byPerson();
    await comesTo(false, false);
    // A work that is paused can't hide that by taking it again, and gets it when it goes on.
    await enter();
    await comesTo(false, false);
    await goOn.click();
    // Pausing has to be seen, so the work can't go on filling the screen.
    await enter();
    await comesTo(true, true);
    await context.press(isMac ? '[' : 'ArrowLeft', { [isMac ? 'meta' : 'alt']: true });
    await goOn.waitFor();
    await comesTo(false, false);
    await goOn.click();
    await enter();
    await context.press(isMac ? '[' : 'ArrowLeft', { [isMac ? 'meta' : 'alt']: true });
    await goOn.waitFor();
    await comesTo(false, false);
    // What the person made full with the player's button also shows the pause.
    await goOn.click();
    await page.getByRole('button', { name: 'Full screen' }).click();
    await comesTo(true, true);
    await context.press(isMac ? '[' : 'ArrowLeft', { [isMac ? 'meta' : 'alt']: true });
    await goOn.waitFor();
    await comesTo(true, true);
    await context.close();
  });

  test('gives a work nothing of the app', async (t) => {
    const context = await start(t);
    const player = new Player(context.first);
    await player.choose(file('silent'));
    await player.start();
    await player.page.locator('.loading').waitFor({ state: 'hidden' });
    const names = ['ayrportDesktop', 'require', 'process', 'module', 'Buffer', 'electron'];
    const has = (_, names) => names.filter((name) => name in window);
    assert.deepEqual(await player.work.locator('body').evaluate(has, names), []);
    assert.deepEqual(await player.page.locator('body').evaluate(has, names), ['ayrportDesktop']);
    await context.close();
  });

  test('empties the address of a work when the player asks for it', async (t) => {
    const context = await start(t);
    const player = new Player(context.first);
    await player.choose(file('silent'));
    await player.start();
    await player.page.locator('.loading').waitFor({ state: 'hidden' });
    // Nothing of the player's cleans here: only what the app does for the answer of a server.
    const [before, after] = await player.work.locator('body').evaluate(async () => {
      const opened = (request) =>
        new Promise((done, fail) => {
          request.onsuccess = () => done(request.result);
          request.onerror = fail;
        });
      const root = (kind) =>
        new Promise((done, fail) =>
          webkitRequestFileSystem(kind, 9999, (system) => done(system.root), fail)
        );
      localStorage.setItem('length', 'x');
      sessionStorage.setItem('x', 'x');
      (await opened(indexedDB.open('x'))).close();
      await (await caches.open('x')).put('/x', new Response('x'));
      await (await navigator.storage.getDirectory()).getFileHandle('x', { create: true });
      await navigator.storageBuckets.open('x');
      for (const kind of [0, 1]) {
        const folder = await root(kind);
        await new Promise((done, fail) => folder.getFile('x', { create: true }, done, fail));
      }
      const look = async () => {
        const files = [];
        for await (const name of (await navigator.storage.getDirectory()).keys()) files.push(name);
        const old = (kind) =>
          root(kind).then(
            (folder) =>
              new Promise((done, fail) =>
                folder.createReader().readEntries((all) => done(all.length), fail)
              )
          );
        return {
          local: localStorage.length,
          databases: (await indexedDB.databases()).length,
          caches: (await caches.keys()).length,
          files: files.length,
          buckets: (await navigator.storageBuckets.keys()).length,
          forAWhile: await old(0),
          forGood: await old(1),
        };
      };
      const before = await look();
      const { status } = await fetch('/__ayr/wipe-1', { method: 'DELETE' });
      if (status !== 204) throw new Error(`It answers ${status}`);
      return [before, await look()];
    });
    assert.ok(Object.values(before).every(Boolean), JSON.stringify(before));
    assert.ok(!Object.values(after).some(Boolean), JSON.stringify(after));
    await context.close();
  });

  test('leaves nothing of what is removed', async (t) => {
    const context = await start(t);
    const player = new Player(context.first);
    const { page } = player;
    // The browser divides storage by the page around it, so this looks from the same one.
    const left = async (origin) => {
      await page.evaluate((address) => {
        const frame = Object.assign(document.createElement('iframe'), { id: 'look', src: address });
        document.body.append(frame);
        return new Promise((done) => frame.addEventListener('load', done, { once: true }));
      }, `${origin}/__ayr/keeper.html`);
      const inside = page.locator('#look').contentFrame().locator('html');
      const found = await inside.evaluate(() => Object.keys(localStorage));
      await page.locator('#look').evaluate((frame) => frame.remove());
      return found;
    };
    const press = async (name, said) => {
      await page.getByRole('button', { name }).click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^Remove/ })
        .last()
        .click();
      await page.getByText(said, { exact: true }).waitFor();
    };
    const ways = [
      () => press('Remove from this device', 'The work is removed.'),
      async () => {
        await page.getByText('Open another file').click();
        await page.getByText('About this player').click();
        await press('Remove everything from this device', 'Everything is removed.');
      },
    ];
    for (const remove of ways) {
      await player.choose(file('silent'));
      await player.start();
      await page.locator('.loading').waitFor({ state: 'hidden' });
      const { origin } = new URL(await page.locator('.stage iframe').getAttribute('src'));
      await player.work.locator('body').evaluate(() => localStorage.setItem('diary', 'x'));
      await page.getByRole('button', { name: 'Close' }).first().click();
      await page.locator('#start').waitFor();
      assert.deepEqual(await left(origin), ['diary']);
      await remove();
      assert.deepEqual(await left(origin), []);
    }
    await context.close();
  });

  test('asks no other computer for anything', async (t) => {
    const log = join(folder, 'net.json');
    const context = await start(t, { args: ['--no-proxy-server', `--log-net-log=${log}`] });
    const { app, first } = context;
    await first.locator('#file').waitFor({ state: 'attached' });
    // As for a newer version. Only GitHub has a name for the app.
    const fails = await app.evaluate(async ({ net }) => {
      const answer = await net.fetch('https://example.com/').catch(({ message }) => message);
      return String(answer);
    });
    assert.match(fails, /ERR_NAME_NOT_RESOLVED/);
    await first.waitForTimeout(2000);
    await context.close();
    const text = await readFile(log, 'utf8');
    const asked = new Set(text.match(/(?<="url":")[a-z]+:\/\/[^/"]+/g));
    asked.delete('https://example.com');
    assert.deepEqual(
      [...asked].filter((address) => !/^https:\/\/(s\d+\.)?player$/.test(address)),
      []
    );
  });

  test('opens links in the browser of the person, and stays where it is', async (t) => {
    const context = await start(t);
    const { app, first } = context;
    await app.evaluate(({ shell }) => {
      globalThis.outside = [];
      shell.openExternal = async (address) => void globalThis.outside.push(address);
      shell.openPath = async (path) => void globalThis.outside.push(path.split(/[\\/]/).at(-1));
    });
    await first.getByText('About this player').click();
    await first.getByRole('button', { name: 'Licenses of what is in it' }).click();
    // A click would wait for the page that the link leads to.
    await first.getByRole('link', { name: 'github.com/jagveerllc/ayr' }).dispatchEvent('click');
    await first.evaluate(() => {
      for (const address of [
        'https://example.com/a',
        'file:///etc/passwd',
        'ms-settings:',
        'smb://a/b',
      ])
        open(address);
    });
    await first.evaluate(() => void (location.href = 'file:///etc/passwd'));
    await first.waitForTimeout(500);
    assert.deepEqual((await app.evaluate(() => globalThis.outside)).sort(), [
      'https://example.com/a',
      'https://github.com/jagveerllc/ayr',
      'licenses.html',
    ]);
    assert.equal(first.url(), PLAYER);
    assert.equal(app.windows().length, 1);
    await context.close();
  });

  test('says when there is a newer version, unless the person doesn’t want it', async (t) => {
    const store = join(folder, 'newer');
    const answer = (app, version) =>
      app.evaluate(({ net }, version) => {
        globalThis.asked = [];
        net.fetch = async (address) => {
          globalThis.asked.push(address);
          return new Response(`version: ${version}\nfiles: []\n`);
        };
      }, version);
    let context = await start(t, { folder: store });
    let { app, first } = context;
    const box = () => first.getByRole('checkbox', { name: 'Look for newer versions' });
    // Who has a version to try hears of the one for everybody, with the same number.
    await app.evaluate(({ app }) => void (app.getVersion = () => '1.10.0-rc.1'));
    await answer(app, '1.9.0');
    await first.getByText('About this player').click();
    await box().waitFor();
    assert.equal(await box().isChecked(), true);
    await box().uncheck();
    await box().check();
    await first.waitForTimeout(300);
    assert.equal(await first.locator('.message').count(), 0);
    await answer(app, '1.10.0');
    await box().uncheck();
    await first.waitForTimeout(300);
    assert.deepEqual(await app.evaluate(() => globalThis.asked), []);
    await box().check();
    await first.getByText('Version 1.10.0 of the player is there.').waitFor();
    assert.match(
      await first.getByRole('link', { name: 'Get it' }).getAttribute('href'),
      /\/releases\/latest\/download\/Ayrport-Player-(mac|windows|linux)-(x64|arm64)\.(dmg|exe|deb)$/
    );
    await box().uncheck();
    await first.waitForTimeout(300);
    await context.close();

    context = await start(t, { folder: store });
    ({ app, first } = context);
    await first.getByText('About this player').click();
    await first.waitForTimeout(300);
    assert.equal(await box().isChecked(), false);
    await context.close();
  });

  test('comes back when the page breaks', async (t) => {
    const context = await start(t);
    const { app, first } = context;
    await first.locator('#file').waitFor({ state: 'attached' });
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer()
    );
    for (let left = 50; left; left--) {
      const text = await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0]
          .webContents.executeJavaScript('document.body.innerText')
          .catch(() => '')
      );
      if (text.includes('Open an .ayr file')) return context.close();
      await new Promise((done) => setTimeout(done, 200));
    }
    assert.fail('The window stays empty');
  });
});
