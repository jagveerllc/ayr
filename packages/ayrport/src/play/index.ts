// Plays a work as a player would, on several screens, and reports what went wrong, what it looked like and whether it came
// to its end.
//
//   const report = await testWork('four-moons.ayr', { out: 'report' });
//
// A test runs a stranger's code in a browser on this computer, under the rules that every player has (spec/security.md).
// The browser keeps its own sandbox on.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser } from 'playwright-core';
import { type Preview, type Work, openWork } from '../work.js';
import { playAlone } from './alone.js';
import { Eye } from './eye.js';
import type { Progress } from './host.js';
import type { Report, Run } from './report.js';
import { type Server, serve } from './server.js';
import {
  SCREENS,
  type Screen,
  Session,
  type SessionOptions,
  scaleOf,
  screenOf,
} from './session.js';
import { type Step, say } from './steps.js';

export { WorkError, openWork } from '../work.js';
export type { Contents, Preview, Work } from '../work.js';
export { summary } from './report.js';
export { alike } from './eye.js';
export type { Seen } from './eye.js';
export type { Finished, Kind, Picture, Problem, Report, Run } from './report.js';
export { SCREENS, Session, screenOf } from './session.js';
export type { Screen } from './session.js';
export type { Progress } from './host.js';
export { readRoute } from './steps.js';
export type { Condition, Step, Target } from './steps.js';

export interface TestOptions {
  /** Names or sizes of screens. Without them a computer and a phone, which is turned for a work that is made wide. */
  screens?: string[];
  /** What to do. Without it, the script presses what it finds. */
  route?: Step[];
  /** The previews to play: their IDs, or `true` for all. */
  previews?: string[] | boolean;
  /** Leaves out the work as a whole, for its previews alone. */
  onlyPreviews?: boolean;
  /** Fails when the work doesn't come to its end. A route and a preview always have to. */
  toTheEnd?: boolean;
  /** Presses everything once, also after the end. */
  everything?: boolean;
  /** Only opens the work and looks at it. */
  onlyStart?: boolean;
  /** Seconds that the script plays alone on each screen. A preview gets more when it needs that. */
  seconds?: number;
  /** Seconds that the work has to start. */
  startWithin?: number;
  /** Seconds that the work may be busy before it counts as stuck. */
  answerWithin?: number;
  /** The folder for the report and the pictures. */
  out?: string;
}

export interface BrowserOptions {
  /** The path of a Chromium, Chrome or Edge. Without it, the one of Playwright or an installed one. */
  browser?: string;
  /** Shows the browser. */
  show?: boolean;
  /** Turns off the browser's own sandbox. Only for a container, where it can't start as root. */
  noSandbox?: boolean;
}

/** A browser with the player in it. It can test many works, one after the other or at the same time. */
export class Tester {
  readonly #browsers = new Map<number, Promise<Browser>>();

  private constructor(
    first: Browser,
    private readonly options: BrowserOptions,
    private readonly server: Server,
    private readonly eye: Eye,
    private readonly version: string
  ) {
    this.#browsers.set(1, Promise.resolve(first));
  }

  static async open(options: BrowserOptions = {}): Promise<Tester> {
    const { version } = JSON.parse(
      await readFile(new URL('../../package.json', import.meta.url), 'utf8')
    );
    const browser = await launch(options, 1);
    return new Tester(browser, options, await serve(), await Eye.open(browser), version);
  }

  /**
   * The browser for a screen. Playwright can set another scale than the browser's own, but then a page of another origin in
   * a frame gets the wrong size, so each scale has a browser.
   */
  #browserFor(screen: Screen): Promise<Browser> {
    const scale = scaleOf(screen);
    const browser = this.#browsers.get(scale) ?? launch(this.options, scale);
    this.#browsers.set(scale, browser);
    return browser;
  }

  /** Starts a work on one screen, for a program that decides itself what to do next. */
  async play(work: Work, options: Omit<SessionOptions, 'version'>): Promise<Session> {
    const browser = await this.#browserFor(options.screen);
    return Session.start(browser, this.server, this.eye, work, {
      ...options,
      version: this.version,
    });
  }

  async test(path: string, options: TestOptions = {}): Promise<Report> {
    const work = await openWork(path);
    try {
      return await this.#test(work, options);
    } finally {
      await work.close();
    }
  }

  async #test(work: Work, options: TestOptions): Promise<Report> {
    const { contents } = work;
    const screens = screensFor(work, options.screens);
    const previews = (contents.previews ?? []).filter(
      ({ id }) => options.previews === true || (options.previews || []).includes(id)
    );
    if (Array.isArray(options.previews))
      for (const id of options.previews)
        if (!previews.some((preview) => preview.id === id))
          throw new Error(`There is no preview ${id} in ayr.json.`);
    if (options.out) await mkdir(options.out, { recursive: true });

    const runs: Run[] = [];
    for (const preview of [...(options.onlyPreviews ? [] : [null]), ...previews])
      for (const screen of screens) {
        const { run, progress } = await this.#run(work, screen, preview, options);
        runs.push(run);
        // What was saved has to be of use at the next start.
        const first = screen === screens[0] && !preview && run.started;
        if (first && Object.keys(progress ?? {}).some((name) => name.startsWith('save/')))
          runs.push((await this.#run(work, screen, null, options, progress)).run);
      }
    const report: Report = {
      work: {
        name: work.name,
        title: String(contents.title ?? work.name).slice(0, 200),
        version: contents.version ?? null,
        fingerprint: work.fingerprint,
      },
      tested: {
        by: `ayrport ${this.version}`,
        browser: `Chromium ${(await this.#browserFor(screens[0]!)).version()}`,
        on: new Date().toISOString(),
      },
      ok: runs.every(({ ok }) => ok),
      runs,
    };
    if (options.out)
      await writeFile(join(options.out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    return report;
  }

  async #run(
    work: Work,
    screen: Screen,
    preview: Preview | null,
    options: TestOptions,
    progress?: Progress
  ) {
    const session = await this.play(work, {
      screen,
      preview,
      ...(progress && { progress }),
      ...(options.startWithin && { startWithin: options.startWithin * 1000 }),
      ...(options.answerWithin && { answerWithin: options.answerWithin * 1000 }),
      ...(options.out && { keep: (name, png) => writeFile(join(options.out!, name), png) }),
    });
    const again = progress !== undefined;
    const route = again || preview ? undefined : options.route;
    await session.attempt(async () => {
      await session.visit();
      if (again || options.onlyStart) return;
      if (route) await follow(session, route);
      else {
        // A 3D game on a computer without a graphics card is drawn so slowly that its time passes slowly too.
        const given = (options.seconds ?? (preview ? 0 : 60)) * 1000;
        const most = preview ? Math.max(preview.seconds * 5000 + 10_000, given) : given;
        await playAlone(session, {
          most,
          ends: preview !== null,
          ...(options.everything && { everything: true }),
        });
      }
      await session.picture(session.finished ? 'the end' : 'where it stopped');
    });
    const kept = again ? undefined : await session.attempt(() => session.close());
    const mustFinish =
      !again && !options.onlyStart && Boolean(route || preview || options.toTheEnd);
    const played = again ? 'again' : route ? 'route' : 'alone';
    return { run: await session.end(played, mustFinish), progress: kept };
  }

  async close(): Promise<void> {
    for (const browser of this.#browsers.values()) await (await browser).close();
    await this.server.close();
  }
}

/** Does the steps of a route until one can't be done. */
async function follow(session: Session, route: Step[]) {
  for (const [index, step] of route.entries()) {
    const failed = await session.do(step);
    if (failed) {
      session.problem('step', `Step ${index + 1}, ${say(step)}: ${failed}.`);
      return;
    }
    if (session.stuck) return;
    await session.visit();
  }
}

function screensFor(work: Work, names?: string[]): Screen[] {
  if (names?.length) return names.map(screenOf);
  const phone = work.contents.display?.layout === 'wide' ? 'sideways' : 'phone';
  return [SCREENS['wide']!, SCREENS[phone]!];
}

async function launch(
  { browser: path, show, noSandbox }: BrowserOptions,
  scale: number
): Promise<Browser> {
  let chromium;
  try {
    ({ chromium } = await import('playwright-core'));
  } catch {
    throw new Error(
      'A test needs a browser and the package that drives it: npm install playwright-core'
    );
  }
  const options = {
    headless: !show,
    // Playwright turns the browser's sandbox off by default. What runs here is a stranger's code.
    chromiumSandbox: !noSandbox,
    args: [
      // As on a phone: no sound before the first tap.
      '--autoplay-policy=document-user-activation-required',
      // Draws WebGL without a graphics card, and the same everywhere.
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      // Nothing outside of this computer has an address.
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE *.localhost',
      '--no-proxy-server',
      `--force-device-scale-factor=${scale}`,
    ],
  };
  const failures: string[] = [];
  const ways = path
    ? [{ executablePath: path }]
    : [{}, { channel: 'chrome' }, { channel: 'msedge' }];
  for (const way of ways)
    try {
      return await chromium.launch({ ...options, ...way });
    } catch (error) {
      failures.push(String(error));
    }
  if (failures.some((text) => text.includes('no-sandbox')))
    throw new Error(
      "The browser can't use its own sandbox here, as is so for root in a container. In a container that has nothing else in it, --no-sandbox goes without."
    );
  throw new Error(
    `No browser started. "npx playwright-core install chromium" installs one, and --browser names one. (${failures[0]!.split('\n')[0]})`
  );
}

/** Tests one work. For many of them, open a `Tester` once. */
export async function testWork(
  path: string,
  options: TestOptions & BrowserOptions = {}
): Promise<Report> {
  const tester = await Tester.open(options);
  try {
    return await tester.test(path, options);
  } finally {
    await tester.close();
  }
}
