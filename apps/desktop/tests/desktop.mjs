// Uses the app for the desktop as a person does, for tests. With BROWSER=desktop, those of packages/player use it in place of a
// browser, and each person has an app and a store of their own.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import Module, { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { _electron, chromium } from 'playwright-core';

/** Without a sign at its end, which would take the quotation mark after it with it on Windows. */
const HERE = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const PLAYER = 'https://player/';

// Playwright has to find Electron itself. Told where it is, it doesn't hold the app back until it listens, and both can get stuck.
process.env.NODE_PATH = join(HERE, 'node_modules');
Module._initPaths();

const electron = () => createRequire(join(HERE, 'package.json'))('electron');
/**
 * The words that it is started with. On Linux, Playwright starts it without the sandbox, which needs a program that belongs to
 * root. installed.mjs has it.
 */
const words = (store, args, files) => [
  ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
  `--user-data-dir=${store}`,
  ...args,
  HERE,
  ...files,
];

/** Starts it once more while it runs, as the system does for a file. It says so to the one that runs, and ends. */
export const startAgain = (store, files) =>
  new Promise((done, fail) =>
    execFile(electron(), words(store, [], files), (error) => (error ? fail(error) : done()))
  );

/**
 * Starts the app with these files. The answer is what Playwright has for a browser, as far as an app has the same, and besides
 * `app`, and `first`, its first window.
 */
export async function startApp({ files = [], args = [], folder, scripts = [], ...options } = {}) {
  const store = folder ?? (await mkdtemp(join(tmpdir(), 'ayr-desktop-')));
  const asInstalled = ['-r', join(HERE, 'tests/as-installed.cjs')];
  const app = await _electron.launch({ args: [...asInstalled, ...words(store, args, files)] });
  await app.evaluate(({ app }) => app.whenReady());
  const own = app.context();
  // Computers that run tests for many stand still for half a minute now and then, mostly when they are new.
  own.setDefaultTimeout(60_000);
  const { viewport, ...media } = options;
  const ready = async (page, count = 0) => {
    // Playwright doesn't always hear of the first page of a window. A window with a file comes to that after its first page.
    const isThere = ({ BrowserWindow }, count) => {
      const windows = BrowserWindow.getAllWindows().map(({ webContents }) => webContents);
      return (
        windows.every((one) => one.getURL() && !one.isLoading()) &&
        windows.filter((one) => one.getURL().includes('#')).length >= count
      );
    };
    while (!(await app.evaluate(isThere, count))) await setTimeout(50);
    if (viewport) await page.setViewportSize(viewport);
    await page.emulateMedia(media);
    for (const script of scripts) await page.addInitScript(script);
    // It began before they were there. A file that was opened and not played is gone after this.
    if (scripts.length) await page.reload();
    return page;
  };
  // A person would choose where a file goes.
  await app.evaluate(({ session }, folder) => {
    globalThis.saved = [];
    session.fromPartition('persist:player').on('will-download', (_, item) => {
      const file = { name: item.getFilename(), path: `${folder}/${Date.now()}` };
      item.setSavePath(file.path);
      item.once('done', (_, state) => globalThis.saved.push({ ...file, state }));
    });
  }, store);
  let isClosed = false;
  return Object.assign(Object.create(own), {
    app,
    first: await ready(await app.firstWindow(), files.length),
    async newPage() {
      const [page] = await Promise.all([
        app.waitForEvent('window'),
        app.evaluate(({ app }) => void app.emit('second-instance', {}, [], '/')),
      ]);
      return ready(page);
    },
    /**
     * Says to the app that a key was pressed, and gives whether the page or the work would still get it. Playwright's own keys
     * don't pass by the app.
     */
    press: (key, more = {}) =>
      app.evaluate(
        ({ BrowserWindow }, input) => {
          let goesOn = true;
          const event = { preventDefault: () => (goesOn = false) };
          BrowserWindow.getAllWindows()[0].webContents.emit('before-input-event', event, input);
          return goesOn;
        },
        { type: 'keyDown', key, alt: false, control: false, meta: false, shift: false, ...more }
      ),
    /** The next file that the app saved: its name, where it is, and how it ended. */
    async saved() {
      for (let left = 200; left; left--) {
        const file = await app.evaluate(() => globalThis.saved.shift());
        if (file) return file;
        await setTimeout(100);
      }
      throw new Error('The app saved no file');
    },
    async close() {
      if (isClosed) return;
      isClosed = true;
      await app.close();
      if (!folder) await rm(store, { recursive: true, force: true });
    },
  });
}

/** The same as the class for browsers in packages/player/tests/player.mjs. */
export const desktopFor = (Player, scripts, far) =>
  class Desktop {
    server = { address: PLAYER };
    #logs = [];
    #people = [];
    static async open({ log = false } = {}) {
      const self = new Desktop();
      self.folder = await mkdtemp(join(tmpdir(), 'ayr-desktop-log-'));
      self.log = log;
      return self;
    }
    async person(options) {
      const log = this.log && join(this.folder, `net-${this.#logs.length}.json`);
      if (log) this.#logs.push(log);
      const args = log ? [`--log-net-log=${log}`] : [];
      const context = await startApp({ ...options, scripts, args });
      this.#people.push(context);
      return context;
    }
    async page(context, address) {
      const page = context.taken ? await context.newPage() : context.first;
      context.taken = true;
      const player = new Player(page);
      player.saved = async (press) => (await press(), context.saved());
      page.on('pageerror', (error) => player.errors.push(error.stack ?? error.message));
      if (address) await page.goto(address);
      return player;
    }
    /** What the app saved as a web page opens in a browser. */
    async outside() {
      this.browser ??= await chromium.launch({
        ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
        args: process.getuid?.() === 0 ? ['--no-sandbox'] : [],
      });
      return this.browser.newPage();
    }
    /** Nothing in the app is on a server. */
    offline = (run) => run();
    async close() {
      await this.browser?.close();
      await Promise.all(this.#people.map((context) => context.close()));
      const logs = await Promise.all(this.#logs.map((log) => readFile(log, 'utf8')));
      await rm(this.folder, { recursive: true, force: true });
      return logs.flatMap((text) => text.split('\n')).filter((line) => far.test(line));
    }
  };
