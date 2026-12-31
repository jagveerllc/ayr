// Uses the player as a person does, for tests: in a browser of its own, with the page that is served on this computer.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as playwright from 'playwright-core';
import { servePlayer } from '../dist/serve.js';

// With PLAYER, it is a player at another address, such as https://player.example/. ARGS are more for Chromium.
const { CHROME, BROWSER = 'chromium', PLAYER, HTTPS_PROXY, ARGS = '' } = process.env;
export { BROWSER };
/** The app for the desktop, instead of a browser. */
export const isDesktop = BROWSER === 'desktop';
export const skip = CHROME || BROWSER !== 'chromium' ? false : 'CHROME is not set';

/** Nobody has these addresses. The works of the test collection try to reach them. */
const FAR = /ayr-tests\.example|192\.0\.2\.1/;

/** Keeps what the work says at its end, which the page itself shows only of a preview. */
export const LISTEN = () => {
  if (window !== top) return;
  window.finished = [];
  const Plain = MessageChannel;
  window.MessageChannel = class extends Plain {
    constructor() {
      super();
      this.port1.addEventListener('message', ({ data }) => {
        // One of the conversations ends with a word that doesn't exist.
        if (data?.event === 'finished' && data.with?.result !== 'maybe')
          window.finished.push(data.with);
      });
    }
  };
};

const WITHOUT = [
  'AvoidUnnecessaryBeforeUnloadCheckSync',
  'DestroyProfileOnBrowserClose',
  'HttpsUpgrades',
  'HttpsFirstBalancedModeAutoEnable',
  'MediaRouter',
  'PaintHolding',
  'SuppressFullscreenFromUnfocusedView',
  'OptimizationHints',
  'NetworkTimeServiceQuerying',
  'AimEnabled',
  'PreconnectToSearch',
];

class OfPlaywright {
  static async open({ log = false } = {}) {
    const self = new OfPlaywright();
    self.folder = await mkdtemp(join(tmpdir(), 'ayr-player-'));
    self.log = log && join(self.folder, 'net.json');
    self.server = PLAYER ? { address: PLAYER, close() {} } : await servePlayer();
    self.browser = await playwright[BROWSER].launch({
      headless: !process.env.SHOW,
      ...(PLAYER && HTTPS_PROXY && { proxy: { server: HTTPS_PROXY } }),
      ...(BROWSER === 'firefox' && { firefoxUserPrefs: { 'webgl.force-enabled': true } }),
      ...(BROWSER === 'chromium' && {
        executablePath: CHROME,
        args: [
          ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
          ...(self.log ? [`--log-net-log=${self.log}`] : []),
          '--autoplay-policy=document-user-activation-required',
          // The list of Playwright, without the one that keeps storage in frames undivided: people have it divided.
          `--disable-features=${WITHOUT}`,
          ...ARGS.split(' ').filter(Boolean),
        ],
      }),
    });
    return self;
  }

  /** A page outside of the player, for what a person saved. */
  outside = (context) => context.newPage();

  /** The server goes and comes back at the same address. */
  async offline(run) {
    const { port } = new URL(this.server.address);
    await this.server.close();
    try {
      await run();
    } finally {
      this.server = await servePlayer({ port: Number(port) });
    }
  }

  /** A person who was never here. */
  async person(options = {}) {
    const context = await this.browser.newContext({
      viewport: { width: 1000, height: 760 },
      ...options,
    });
    context.setDefaultTimeout(20_000);
    await context.addInitScript(LISTEN);
    return context;
  }

  async page(context, address = this.server.address) {
    const page = await context.newPage();
    const player = new Player(page);
    page.on('pageerror', (error) => player.errors.push(error.stack ?? error.message));
    await page.goto(address);
    return player;
  }

  /** Ends the browser, and gives the lines of its network log about computers that nobody should have reached. */
  async close() {
    await this.browser.close();
    await this.server.close();
    const lines = this.log ? (await readFile(this.log, 'utf8')).split('\n') : [];
    await rm(this.folder, { recursive: true, force: true });
    return lines.filter((line) => FAR.test(line));
  }
}

export class Player {
  errors = [];
  constructor(page) {
    this.page = page;
  }

  /** Closes what plays, and goes to the first page. */
  async close() {
    const { page } = this;
    if (await page.locator('.bar').count()) {
      await page.getByRole('button', { name: 'Close' }).first().click();
      await page.locator('.bar').waitFor({ state: 'detached' });
    }
    await page.locator('#start, #file, [role=alert]').first().waitFor({ state: 'attached' });
    if (!(await page.locator('#file').count())) await page.getByText('Open another file').click();
    await page.locator('#file').waitFor({ state: 'attached' });
  }

  /** Chooses a file, and is done when the page shows what it is. */
  async choose(path) {
    await this.close();
    // What it said about the last file
    await this.page.evaluate(() => document.querySelector('.message')?.remove());
    await this.page.setInputFiles('#file', path);
    await this.page.locator('#said, .message').first().waitFor();
  }

  async start({ preview, chapter } = {}) {
    const which = preview
      ? `[data-preview="${preview}"]`
      : chapter
        ? `[data-chapter="${chapter}"]`
        : '#start';
    await this.page.locator(which).click();
  }

  /** What the page gives the person as a file after this: its name and where it is. */
  async saved(press) {
    const [file] = await Promise.all([this.page.waitForEvent('download'), press()]);
    return { name: file.suggestedFilename(), path: await file.path() };
  }

  /** The page of the work. */
  get work() {
    return this.page.locator('.stage iframe').contentFrame();
  }

  /** What the work says at its end. */
  async result(timeout = 90_000) {
    const { page } = this;
    await page
      .waitForFunction(
        () => window.finished?.length || document.querySelector('.over [role=alert]'),
        null,
        { timeout }
      )
      .catch(() => {});
    const found = await page.evaluate(
      () =>
        window.finished?.at(-1) ?? {
          text: (document.querySelector('.over:not([hidden])') ?? document.body).innerText,
        }
    );
    // Where it stopped
    if (!found.result)
      found.text += await this.work
        .locator('body')
        .innerText({ timeout: 2000 })
        .catch(() => '');
    return found;
  }
}

export const Browser = isDesktop
  ? (await import('../../../apps/desktop/tests/desktop.mjs')).desktopFor(Player, [LISTEN], FAR)
  : OfPlaywright;
