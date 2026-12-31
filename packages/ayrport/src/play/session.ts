// One work on one screen: starts it as a player does, does what it is told with real taps, keys and drags, and writes
// down what goes wrong.
import type { Browser, BrowserContext, CDPSession, Frame, Locator, Page } from 'playwright-core';
import { type Preview, type Work, pageOf } from '../work.js';
import { type Eye, type Seen, alike } from './eye.js';
import type { Heard, Progress } from './host.js';
import type { Finished, Kind, Picture, Problem, Run } from './report.js';
import type { Noticed, Server } from './server.js';
import { type Condition, type Step, type Target, say } from './steps.js';
import { type Survey, chooseNext, find, placeOf, skipMedia, survey, traces } from './survey.js';

export interface Screen {
  name: string;
  width: number;
  height: number;
  /** A phone or a tablet: fingers and no keys. */
  touch: boolean;
}

/** How many points of the screen make a pixel, as is usual for its kind. */
export const scaleOf = ({ touch }: Screen) => (touch ? 2 : 1);

export const SCREENS: Record<string, Screen> = {
  wide: { name: 'wide', width: 1280, height: 720, touch: false },
  phone: { name: 'phone', width: 390, height: 780, touch: true },
  sideways: { name: 'sideways', width: 780, height: 360, touch: true },
};

/** A screen by its name, or by its size such as `320x640`. */
export function screenOf(name: string): Screen {
  const known = Object.hasOwn(SCREENS, name) ? SCREENS[name] : undefined;
  if (known) return known;
  const [, width, height] = /^(\d{2,4})x(\d{2,4})$/.exec(name) ?? [];
  if (!width || !height)
    throw new Error(
      `There is no screen ${name}. Use ${Object.keys(SCREENS).join(', ')} or a size such as 320x640.`
    );
  return { name, width: +width, height: +height, touch: Math.min(+width, +height) < 700 };
}

export interface SessionOptions {
  screen: Screen;
  preview?: Preview | null;
  chapter?: string | null;
  progress?: Progress;
  language?: string;
  reducedMotion?: boolean;
  sound?: boolean;
  /** Milliseconds that a work has to say `ready`. */
  startWithin?: number;
  /** Milliseconds that a work may be busy before it counts as stuck. */
  answerWithin?: number;
  /** The most pictures that are taken without being asked for. */
  pictures?: number;
  version: string;
  /** Gets each picture. Its name is in the report. */
  keep?(name: string, png: Buffer): Promise<void>;
}

/** The services of the format, which a work names in `uses` or `requires` (LIST-11). */
const SERVICES = ['saves', 'settings', 'scores', 'achievements', 'person'];

/** The work or the browser doesn't answer, so there is no point in going on. */
class Stuck extends Error {}

interface Point {
  x: number;
  y: number;
}

/** A step can't be done. The message is a part of a sentence. */
class StepError extends Error {}

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

async function within<T>(ms: number, promise: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, failed) => {
    timer = setTimeout(() => failed(new Stuck()), ms);
  });
  promise.catch(() => {});
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

const FIND = 5_000;
const SETTLE = 250;
/** A browser gives no click for a tap that comes sooner than this after a swipe. */
const AFTER_SWIPE = 600;

export class Session {
  readonly problems: Problem[] = [];
  readonly pictures: Picture[] = [];
  // Without a prototype: a work can ask for `toString`.
  readonly requests: Record<string, number> = Object.create(null);
  readonly did: string[] = [];
  finished: Finished | null = null;
  readonly #ends: string[] = [];
  #startedAfter: number | null = null;
  #began = performance.now();
  #actions = 0;
  #greeted = false;
  #loading = false;
  #ready = false;
  #closed = false;
  #stuck = false;
  #seen = new Set<string>();
  /** The controls that were there, and whether they were pressed. */
  readonly #controls = new Map<string, boolean>();
  /** What was found on the screens, by its kind. */
  readonly #found = new Map<string, Set<string>>();
  #last: Seen | null = null;
  #played = false;
  #touch: CDPSession | null = null;
  #swiped = -Infinity;
  #missed = 0;
  #inner: Promise<CDPSession> | null = null;
  #world: Promise<{ session: CDPSession; id: number }> | null = null;
  /** The sound outputs of the work, and whether each ever ran. */
  readonly #sounds = new Map<string, boolean>();

  private constructor(
    readonly work: Work,
    private readonly options: SessionOptions,
    private readonly context: BrowserContext,
    private readonly page: Page,
    private readonly eye: Eye,
    private readonly site: { origin: string; page: string; remove(): void }
  ) {}

  /** The browser has to be started with the scale of the screen (`scaleOf`). */
  static async start(
    browser: Browser,
    server: Server,
    eye: Eye,
    work: Work,
    options: SessionOptions
  ) {
    const { screen, preview } = options;
    const context = await browser.newContext({
      viewport: { width: screen.width, height: screen.height },
      isMobile: screen.touch,
      hasTouch: screen.touch,
      deviceScaleFactor: scaleOf(screen),
      reducedMotion: options.reducedMotion ? 'reduce' : 'no-preference',
      locale: options.language ?? 'en',
    });
    const page = await context.newPage();
    const held: { session?: Session } = {};
    const chapter = work.contents.chapters?.find(({ id }) => id === options.chapter);
    const site = server.add({
      work,
      ...(preview?.files && { only: new Set(preview.files) }),
      start: {
        entry: preview?.entry ?? chapter?.entry ?? work.contents.entry,
        contents: work.contents,
        progress: options.progress ?? {},
        preview: preview?.id ?? null,
        chapter: chapter?.id ?? null,
        language: options.language ?? 'en',
        sound: options.sound ?? true,
        reducedMotion: options.reducedMotion ?? false,
        version: options.version,
      },
      heard: (heard) => held.session?.hear(heard),
      notice: (noticed) => held.session?.notice(noticed),
    });
    const session = new Session(work, options, context, page, eye, site);
    held.session = session;
    await session.#open(pageOf(preview?.entry ?? chapter?.entry ?? work.contents.entry));
    return session;
  }

  /** Milliseconds since the start. */
  get at() {
    return Math.round(performance.now() - this.#began);
  }

  get stuck() {
    return this.#stuck;
  }

  get touch() {
    return this.options.screen.touch;
  }

  get frame(): Frame {
    const frame = this.page.frames().find((one) => one.parentFrame() === this.page.mainFrame());
    if (!frame) throw new Stuck();
    return frame;
  }

  problem(kind: Kind, text: string, more: Partial<Problem> = {}) {
    const clean = text.replace(/\s+/g, ' ').trim().slice(0, 500);
    // A page that is too wide on one screen often is on the next one too, by a few pixels more or less.
    const width = / \d+ pixels wider /;
    const like = clean.replace(width, '');
    const same = this.problems.find(
      (one) =>
        one.kind === kind &&
        one.text.replace(width, '') === like &&
        one.file === more.file &&
        one.line === more.line
    );
    if (same) {
      same.times++;
      if (Number(/\d+/.exec(clean)) > Number(/\d+/.exec(same.text)) && width.test(clean))
        same.text = clean;
    } else if (this.problems.length < 100)
      this.problems.push({ kind, severity: 'error', text: clean, ...more, at: this.at, times: 1 });
  }

  get #most() {
    return this.options.answerWithin ?? 15_000;
  }

  #answer<T>(promise: Promise<T>): Promise<T> {
    return within(this.#most, promise);
  }

  /** Does something with the work. When it gets stuck, that is a problem in the report and the answer is `undefined`. */
  async attempt<T>(what: () => Promise<T>): Promise<T | undefined> {
    try {
      return this.#stuck ? undefined : await what();
    } catch (error) {
      if (!(error instanceof Stuck)) throw error;
      this.#hangs('go on');
      return undefined;
    }
  }

  // --- What the browser and the player notice ---

  async #open(first: string) {
    const { page } = this;
    page.setDefaultTimeout(this.#most);
    page.on('pageerror', (error) => {
      const place = this.#placeIn(error.stack ?? '');
      this.problem('script', `${error.name}: ${error.message}`, place);
    });
    page.on('console', (message) => {
      if (message.type() === 'error') this.#console(message.text(), message.location());
    });
    page.on('crash', () => {
      this.#stuck = true;
      this.problem('script', 'The page of the work crashed.');
    });
    if (!this.work.types.has(first)) {
      this.problem('start', `The page to start with, ${first}, isn't there.`, { rule: 'LIST-5' });
      this.#stuck = true;
      return;
    }
    this.#began = performance.now();
    // In place of the empty page, not after it: a swipe that the work doesn't take would go back there.
    await page.evaluate((to) => location.replace(to), this.site.page);
    await page.waitForURL(this.site.page);
    try {
      await this.#waitForStart();
    } catch (error) {
      if (!(error instanceof Stuck)) throw error;
      this.#hangs('start');
    }
  }

  async #waitForStart() {
    const most = this.options.startWithin ?? 30_000;
    const loaded = async () => {
      while (this.page.frames().length < 2) await wait(20);
      await this.frame.waitForURL((url) => url.origin === this.site.origin, { timeout: 0 });
    };
    await within(most, loaded());
    this.#inner ??= this.#attach();
    const loadedAt = this.at;
    // What the work said while it loaded can still be on its way here.
    await wait(SETTLE);
    // Not when the frame loads: a browser with a lot to do then sometimes sends the keys nowhere, although both pages say that
    // the frame has the focus.
    await this.page.evaluate(() => document.querySelector('iframe')!.focus());
    // Its page has loaded, and that is all there is when it said neither `loading` nor `ready` (RUN-20). One that has
    // greeted the player gets a moment more.
    const waiting = () =>
      !this.#ready && this.at < (this.#loading ? most : this.#greeted ? loadedAt + 1000 : 0);
    const waited = waiting();
    while (waiting()) await wait(50);
    if (this.#loading && !this.#ready)
      this.problem('start', 'The work said that it is loading, and never that it is ready.', {
        rule: 'MSG-28',
      });
    this.#startedAfter = waited ? this.at : loadedAt;
    if (waited) await wait(SETTLE);
  }

  /** A connection to the work's own page, for what Playwright has no way to do. */
  async #attach(): Promise<CDPSession> {
    const session = await this.context.newCDPSession(this.frame);
    const note = ({
      context,
    }: {
      context: { contextId: string; contextType: string; contextState: string };
    }) => {
      const { contextId: id, contextType, contextState } = context;
      if (contextType === 'realtime')
        this.#sounds.set(id, this.#sounds.get(id) || contextState === 'running');
    };
    session.on('WebAudio.contextCreated', note);
    session.on('WebAudio.contextChanged', note);
    await session.send('WebAudio.enable');
    return session;
  }

  /**
   * Runs a function inside the work, in a world of its own. Playwright's `evaluate` would do it among the work's own
   * variables, and would count as a click.
   */
  async #inside<G, T>(run: (given: G) => T, given?: G): Promise<T> {
    const open = async () => {
      const session = await (this.#inner ??= this.#attach());
      const { frameTree } = await session.send('Page.getFrameTree');
      const world = { frameId: frameTree.frame.id, worldName: 'ayrport' };
      return {
        session,
        id: (await session.send('Page.createIsolatedWorld', world)).executionContextId,
      };
    };
    for (let attempt = 0; ; attempt++)
      try {
        const { session, id } = await this.#answer((this.#world ??= open()));
        const expression = `(${String(run)})(${JSON.stringify(given)})`;
        const { result, exceptionDetails } = await this.#answer(
          session.send('Runtime.evaluate', { expression, contextId: id, returnByValue: true })
        );
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
        return result.value as T;
      } catch (error) {
        // The work can go to another of its pages in between, and then its old world is gone.
        this.#world = null;
        if (error instanceof Stuck) throw error;
        if (attempt === 3) throw this.page.isClosed() ? new Stuck() : error;
        await wait(SETTLE);
      }
  }

  hear(heard: Heard) {
    if (heard.type === 'greeting') this.#greeted = true;
    else if (heard.type === 'missed') this.#missed++;
    else if (heard.type === 'wrong') this.problem('message', heard.text, { rule: heard.rule });
    else if (heard.type === 'request') {
      this.requests[heard.request] = (this.requests[heard.request] ?? 0) + 1;
      if (heard.error && !['conflict', 'unavailable'].includes(heard.error))
        this.problem('message', `The player refused ${heard.request}: ${heard.error}.`, {
          // A mistake in the request loses what it was to keep. The others can happen to every work.
          severity: ['invalid', 'not-found', 'too-large'].includes(heard.error)
            ? 'error'
            : 'warning',
        });
    } else if (heard.type === 'ready') this.#ready = true;
    else if (heard.type === 'loading') this.#loading = true;
    else if (heard.type === 'closed') this.#closed = true;
    else if (heard.type === 'finished') {
      this.#ends.push(heard.end.result);
      this.finished = { ...heard.end, at: this.at, actions: this.#actions };
    } else if (heard.type === 'error') {
      const { kind, file, line } = heard.error;
      this.problem('script', `The work reported an error: ${kind}.`, {
        ...(file && { file: file.slice(0, 200), line }),
      });
    }
  }

  notice(noticed: Noticed) {
    if (noticed.type === 'missing')
      this.problem('file', `The work asks for ${noticed.path}, which isn't in it.`, {
        ...(noticed.path.startsWith('/__ayr/') && { rule: 'SEC-10' }),
      });
    else if (noticed.type === 'damaged') this.problem('file', noticed.text);
    else {
      const { directive, file, line } = noticed;
      const what = noticed.what.replace(`${this.site.origin}/`, '');
      const place = { ...(file && { file }), ...(line && { line }) };
      if (directive === 'worker')
        this.problem('blocked', `The work tried to start a ${what}.`, { rule: 'SEC-25', ...place });
      else if (directive === 'frame-src')
        this.problem('blocked', `The work tried to show ${what} in a frame.`, {
          rule: /^https?:/.test(what) ? 'SEC-5' : 'SEC-25',
          ...place,
        });
      else if (what === 'eval')
        this.problem('blocked', 'The work tried to make code from text (eval).', {
          rule: 'SEC-25',
          ...place,
        });
      else if (/^(https?|wss?):/.test(what))
        this.problem('blocked', `The work tried to reach ${what}.`, { rule: 'SEC-5', ...place });
      else
        this.problem('blocked', `The browser refused ${what} (${directive}).`, {
          rule: 'SEC-25',
          ...place,
        });
    }
  }

  #console(text: string, { url, lineNumber }: { url: string; lineNumber: number }) {
    // The work's address reports these with more detail.
    if (/Failed to load resource|Content Security Policy|bad HTTP response code/.test(text)) return;
    // Chromium says this about a dialog that opens before the first tap. The work did nothing wrong.
    if (text.includes('focus-without-user-activation')) return;
    const place = url.startsWith(this.site.origin)
      ? { file: url.slice(this.site.origin.length + 1), line: lineNumber + 1 }
      : {};
    if (text.includes('Synchronous requests are disabled'))
      this.problem('blocked', 'A page of the work used a synchronous XMLHttpRequest.', {
        rule: 'RUN-24',
        ...place,
      });
    else if (/sandbox|Permissions policy|Connection-Allowlist|service ?worker/i.test(text))
      this.problem('blocked', text, { rule: 'SEC-25', ...place });
    else this.problem('script', text, place);
  }

  /** The first place in the work's own files that a stack names. */
  #placeIn(stack: string): { file?: string; line?: number } {
    for (const [, url, line] of stack.matchAll(/((?:https?|blob):[^\s)]+):(\d+):\d+/g))
      if (url!.startsWith(this.site.origin))
        return { file: url!.slice(this.site.origin.length + 1), line: Number(line) };
    return {};
  }

  // --- Looking ---

  /** What is on the screen. */
  async look(): Promise<Survey> {
    await this.#inside(find);
    const screen = await this.#inside(survey);
    this.#played ||= screen.media.some(({ playing }) => playing);
    for (const { name, behind } of screen.controls)
      if (!behind && !this.#controls.has(name)) this.#controls.set(name, false);
    return screen;
  }

  /** Looks, and takes a picture when something new is on the screen. */
  async visit(): Promise<Survey> {
    const screen = await this.look();
    const place = `${screen.signature} ${screen.above}`;
    if (!this.#seen.has(place)) {
      this.#seen.add(place);
      const most = this.options.pictures ?? 12;
      const name = `screen ${this.#seen.size}`;
      const known = this.problems.length;
      if (this.pictures.length < most) await this.picture(name, screen);
      else this.#judge(screen);
      // An error is worth one picture more.
      const errors = this.problems.slice(known).filter(({ severity }) => severity === 'error');
      if (errors.some(({ picture }) => !picture) && this.pictures.length < most * 2) {
        const taken = await this.picture(name, screen);
        if (taken) for (const error of errors) error.picture ??= this.pictures.at(-1)!.file;
      }
    }
    return screen;
  }

  async picture(name: string, given?: Survey): Promise<Seen | null> {
    let screen = given ?? (await this.look());
    const shoot = async (tries = 3): Promise<Buffer> => {
      try {
        return await this.#answer(this.page.screenshot({ scale: 'css', timeout: this.#most * 2 }));
      } catch (error) {
        // A browser that opens many pages at once sometimes says that it can't. A moment later it can.
        if (tries === 1 || error instanceof Stuck) throw error;
        await wait(SETTLE);
        return shoot(tries - 1);
      }
    };
    let png: Buffer;
    try {
      png = await shoot();
      this.#last = await this.eye.look(png);
      // A work that waits for its save or a large file draws a moment later, perhaps just before the picture.
      const early = this.#last.empty || (!screen.text && !screen.controls.length);
      for (let times = 0; this.#last.empty && times < 8; times++) {
        await wait(SETTLE);
        png = await shoot();
        this.#last = await this.eye.look(png);
      }
      if (early && !this.#last.empty) screen = await this.look();
    } catch {
      this.problem('picture', `No picture could be made of ${name}.`);
      return null;
    }
    const { preview, progress } = this.options;
    const which = preview ? `${preview.id}-` : progress ? 'again-' : '';
    const count = String(this.pictures.length + 1).padStart(2, '0');
    const file = `${this.options.screen.name}-${which}${count}-${name.replace(/[^\w-]+/g, '-')}.png`;
    await this.options.keep?.(file, png);
    const { page, text, controls } = screen;
    this.pictures.push({ name, file, at: this.at, page, text, controls });
    this.#judge(screen, file);
    if (this.#last!.empty) this.problem('picture', 'The screen is empty.', { picture: file });
    return this.#last;
  }

  /** The screen, or a part of it in CSS pixels, in a form to compare with `alike`. */
  async see(clip?: { x: number; y: number; width: number; height: number }): Promise<Seen> {
    const shot = this.page.screenshot({ scale: 'css', ...(clip && { clip }) });
    return this.eye.look(await this.#answer(shot));
  }

  /** Whether the screen looks the same as in the last picture. */
  async looksTheSame(): Promise<boolean> {
    return this.#last !== null && alike(this.#last, await this.see());
  }

  /** The faults of a screen that a script can see. */
  #judge(screen: Survey, picture?: string) {
    const add = (text: string, more: Partial<Problem> = {}) =>
      this.problem('layout', text, { ...(picture && { picture }), ...more });
    const warning = { severity: 'warning' } as const;
    const fits = { rule: 'ACC-10' };
    if (screen.wider > 1) add(`The page is ${screen.wider} pixels wider than the screen.`, fits);
    for (const { name, blocked, small } of screen.controls) {
      if (blocked) add(`"${name}" can't be pressed: ${blocked}.`);
      if (small && this.touch) add(`"${name}" is smaller than 24 pixels.`, warning);
    }
    for (const { kind, what } of screen.findings) {
      // A few of a kind are enough to find the others.
      const known = this.#found.get(kind) ?? new Set();
      this.#found.set(kind, known);
      if (known.size === 3 && !known.has(what)) continue;
      known.add(what);
      if (kind === 'outside') add(`Words are outside the screen: ${what}.`, fits);
      if (kind === 'cut') add(`Words are cut off: ${what}.`, warning);
      if (kind === 'tiny') add(`Words are very small: ${what}.`, warning);
      if (kind === 'broken') add(`The picture ${what} can't be shown.`);
      if (kind === 'alt')
        add(`The picture ${what} has no alt text.`, { ...warning, rule: 'ACC-10' });
      if (kind === 'pointer')
        add(`"${what}" looks like a button and isn't one, so the keyboard doesn't reach it.`, {
          ...warning,
          rule: 'ACC-10',
        });
    }
    for (const { name, failed } of screen.media)
      if (failed) add(`${name || 'A sound or film'} can't be played.`);
  }

  // --- Doing ---

  /** Does a step. Says why when it can't be done. */
  async do(step: Step): Promise<string | null> {
    if (step.on && step.on !== this.options.screen.name) return null;
    try {
      await this.#act(step);
      this.did.push(say(step));
      return null;
    } catch (error) {
      if (error instanceof StepError) return error.message;
      if (error instanceof Stuck) {
        this.#hangs('go on');
        return 'the work no longer answers';
      }
      return (error as Error).message.split('\n')[0]!;
    }
  }

  async #act(step: Step): Promise<void> {
    const { page } = this;
    if ('tap' in step) await this.#tap(step.tap);
    else if ('press' in step) {
      if (this.touch) throw new StepError('a phone has no keys');
      for (let i = 0; i < (step.times ?? 1); i++) {
        this.#actions++;
        await this.#answer(page.keyboard.press(step.press, { delay: step.hold ?? 0 })).catch(
          (error) => {
            if (error instanceof Stuck) throw error;
            throw new StepError(`there is no key ${step.press}`);
          }
        );
        if (step.times) await wait(30);
      }
      await wait(SETTLE);
    } else if ('type' in step) {
      if (step.into) {
        const field = await this.#find(step.into);
        const isList = await this.#answer(
          field.evaluate((element) => element.localName === 'select')
        );
        this.#actions++;
        if (isList) {
          const chosen = field.selectOption({ label: step.type }, { timeout: FIND });
          await this.#answer(chosen).catch((error) => {
            if (error instanceof Stuck) throw error;
            throw new StepError(`${say(step.into!)} has no option "${step.type}"`);
          });
          return wait(SETTLE);
        }
        await this.tapOn(field, say(step.into));
      }
      this.#actions++;
      await this.#answer(page.keyboard.insertText(step.type));
      await wait(SETTLE);
    } else if ('drag' in step) {
      const from = await this.#point(step.drag);
      const { width, height } = this.options.screen;
      const to = step.to
        ? await this.#point(step.to)
        : { x: from.x + (step.by![0] / 100) * width, y: from.y + (step.by![1] / 100) * height };
      await this.#drag(from, to);
    } else if ('scroll' in step) await this.#scroll(step.scroll);
    else if ('wait' in step) {
      if (typeof step.wait === 'number') return wait(step.wait);
      const until = performance.now() + (this.options.startWithin ?? 30_000);
      while (!(await this.is(step.wait))) {
        if (performance.now() > until) throw new StepError(`${say(step.wait)} didn't happen`);
        await wait(100);
      }
    } else if ('repeat' in step) {
      for (let i = 0; !(await this.is(step.until)); i++) {
        if (i === (step.atMost ?? 100))
          throw new StepError(`${say(step.until)} didn't happen in ${i} rounds`);
        for (const inner of step.repeat)
          if (!inner.on || inner.on === this.options.screen.name) await this.#act(inner);
      }
    } else if ('expect' in step) {
      if (!(await this.is(step.expect))) throw new StepError('it isn’t so');
    } else if ('picture' in step) await this.picture(step.picture);
    else if (step.player.startsWith('sound'))
      await this.send('sound', { on: step.player === 'sound on' });
    else await this.send(step.player, {});
  }

  /** Sends an event of the player to the work. */
  async send(event: string, given: object): Promise<void> {
    await this.#answer(
      this.page.evaluate(([name, values]) => window.play.send(name, values), [
        event,
        given,
      ] as const)
    );
    await wait(SETTLE);
  }

  async is(condition: Condition): Promise<boolean> {
    if ('finished' in condition)
      return condition.finished === true
        ? this.#ends.length > 0
        : this.#ends.includes(condition.finished);
    const shown = async (text: string) =>
      (await this.#answer(this.frame.getByText(text).filter({ visible: true }).count())) > 0;
    if ('text' in condition) return shown(condition.text);
    if ('gone' in condition) return !(await shown(condition.gone));
    const value = await this.#answer(
      (await this.#find(condition.value)).evaluate((element) => {
        const text =
          element.getAttribute('aria-valuenow') ??
          (element as HTMLInputElement).value ??
          element.textContent ??
          '';
        return parseFloat(/-?\d+(\.\d+)?/.exec(String(text))?.[0] ?? 'NaN');
      })
    );
    return value >= (condition.atLeast ?? -Infinity) && value <= (condition.atMost ?? Infinity);
  }

  /** The thing that a target names. The most exact match wins. */
  async #find(target: Target): Promise<Locator> {
    const { frame } = this;
    if (typeof target === 'object' && 'at' in target) return frame.locator('body');
    const ways =
      typeof target === 'object'
        ? [frame.locator(target.css)]
        : [true, false].flatMap((exact) => [
            frame.getByRole('button', { name: target, exact }),
            frame.getByRole('link', { name: target, exact }),
            frame.getByLabel(target, { exact }),
            frame.getByText(target, { exact }),
            frame.getByPlaceholder(target, { exact }),
            frame.getByAltText(target, { exact }),
          ]);
    const until = performance.now() + FIND;
    do {
      for (const way of ways) {
        const shown = way.filter({ visible: true });
        const count = await this.#answer(shown.count()).catch((error) => {
          if (error instanceof Stuck) throw error;
          if (/selector/i.test(String(error)))
            throw new StepError(`${say(target)} isn't a selector`);
          return 0;
        });
        if (count) return shown.first();
      }
      await wait(100);
    } while (performance.now() < until);
    throw new StepError(`${say(target)} isn't on the screen`);
  }

  async #point(target: Target): Promise<{ x: number; y: number }> {
    if (typeof target === 'object' && 'at' in target) {
      const { width, height } = this.options.screen;
      return { x: (target.at[0] / 100) * width, y: (target.at[1] / 100) * height };
    }
    const found = await this.#find(target);
    await this.#answer(found.scrollIntoViewIfNeeded()).catch(() => {});
    const box = await this.#answer(found.boundingBox());
    if (!box) throw new StepError(`${say(target)} isn't on the screen`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  async #tap(target: Target) {
    if (typeof target === 'object' && 'at' in target) return this.tapAt(await this.#point(target));
    await this.tapOn(await this.#find(target), say(target));
    if (typeof target === 'string') this.pressed(target);
  }

  async tapAt({ x, y }: { x: number; y: number }) {
    const { page } = this;
    this.#actions++;
    await this.#reach(async () => {
      await this.#afterSwipe();
      await this.#answer(this.touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
    });
  }

  /** Does something with a finger or the mouse, and once more when it didn't reach the work. */
  async #reach(act: () => Promise<void>) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const missed = this.#missed;
      await act();
      await wait(SETTLE);
      if (this.#missed === missed) return;
    }
  }

  /** Presses an element as a person does: only where nothing is on top of it. */
  async tapOn(element: Locator, name: string) {
    this.#actions++;
    try {
      await this.#reach(async () => {
        await this.#afterSwipe();
        const how = { timeout: FIND };
        await this.#answer(this.touch ? element.tap(how) : element.click(how));
      });
    } catch (error) {
      if (error instanceof Stuck) throw error;
      const [, over] = /(<[^>]+>).*intercepts pointer events/.exec(String(error)) ?? [];
      throw new StepError(
        `${name} can't be pressed${over ? `, because ${over} is on top of it` : ''}`
      );
    }
  }

  /** Presses a control of the last look, by its place in the list. */
  async pressControl(index: number, { name, role }: Survey['controls'][number]): Promise<boolean> {
    this.did.push(`${role} "${name}"`);
    this.#controls.set(name, true);
    const place = await this.#inside(placeOf, index);
    if (!place) return false;
    await wait(50);
    await this.tapAt(place);
    if (role === 'choice') await this.#inside(chooseNext, index);
    if (role === 'field') await this.do({ type: 'Test' });
    if (role === 'slider' && !this.touch) await this.do({ press: 'ArrowRight', times: 3 });
    return true;
  }

  /** Goes near the end of the sound or film that plays, as a person can with its bar. */
  skipMedia(): Promise<void> {
    return this.#inside(skipMedia);
  }

  /** Remembers that a control was pressed, by its name or a part of it. */
  pressed(target: string) {
    const names = [...this.#controls.keys()];
    const like = (test: (name: string) => boolean) =>
      names.find((name) => test(name.toLowerCase()));
    const word = target.toLowerCase();
    const name = like((one) => one === word) ?? like((one) => one.includes(word));
    if (name !== undefined) this.#controls.set(name, true);
  }

  #afterSwipe(): Promise<void> {
    return wait(Math.max(0, this.#swiped + AFTER_SWIPE - performance.now()));
  }

  async #drag(from: Point, to: Point, { stops = false } = {}) {
    this.#actions++;
    await this.#reach(() => this.#move(from, to, stops));
  }

  async #move(from: Point, to: Point, stops: boolean) {
    const steps = 8;
    const between = (i: number) => ({
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
    });
    if (this.touch) {
      this.#touch ??= await this.context.newCDPSession(this.page);
      const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Point[]) =>
        this.#answer(this.#touch!.send('Input.dispatchTouchEvent', { type, touchPoints }));
      await send('touchStart', [from]);
      for (let i = 1; i <= steps; i++) {
        await send('touchMove', [between(i)]);
        await wait(16);
      }
      if (stops) {
        // A finger that rests at the end doesn't throw the page further.
        await wait(100);
        await send('touchMove', [to]);
      }
      await send('touchEnd', []);
      this.#swiped = performance.now();
    } else {
      const { mouse } = this.page;
      await this.#answer(mouse.move(from.x, from.y));
      await this.#answer(mouse.down());
      for (let i = 1; i <= steps; i++) {
        await this.#answer(mouse.move(between(i).x, between(i).y));
        await wait(16);
      }
      await this.#answer(mouse.up());
    }
  }

  /** Scrolls with a finger or the wheel, from the middle of the screen. */
  async #scroll(screens: number) {
    const { width, height } = this.options.screen;
    const middle = { x: width / 2, y: height / 2 };
    for (let left = Math.abs(screens); left > 0.01; left -= 0.7) {
      const by = Math.sign(screens) * Math.min(left, 0.7) * height;
      if (this.touch)
        await this.#drag(
          { ...middle, y: middle.y + by / 2 },
          { ...middle, y: middle.y - by / 2 },
          { stops: true }
        );
      else {
        this.#actions++;
        await this.#answer(this.page.mouse.move(middle.x, middle.y));
        await this.#answer(this.page.mouse.wheel(0, by));
        await wait(SETTLE);
      }
    }
  }

  // --- The end ---

  #hangs(what: string) {
    if (!this.#stuck)
      this.problem(
        what === 'start' ? 'start' : 'script',
        `The work doesn't ${what}: its page no longer answers.`
      );
    this.#stuck = true;
  }

  /** Tells the work that it is about to be closed, and answers with what it has saved (MSG-22). */
  async close(): Promise<Progress> {
    if (this.#greeted) {
      await this.send('closing', {});
      const saves = Object.keys(this.requests).some((request) => /^(saves|settings)/.test(request));
      const until = this.at + 2000;
      while (saves && !this.#closed && this.at < until) await wait(50);
      if (saves && !this.#closed)
        this.problem('message', 'The work never answered closing with closed.', {
          severity: 'warning',
          rule: 'MSG-23',
        });
    }
    return this.#answer(this.page.evaluate(() => window.play.progress()));
  }

  /** Whether everything that the work uses is in its contents list (LIST-11), and what it leaves in the browser. */
  async #checkUses() {
    const { requires = [], uses = [] } = this.work.contents;
    const named = new Set([...requires, ...uses]);
    const { webgl2, stored, fetched } = await this.#inside(traces);
    const wasm = fetched.some((name) => this.work.types.get(name) === 'application/wasm');
    for (const [feature, used] of Object.entries({ webgl2, wasm }))
      if (used && !named.has(feature))
        this.problem('script', `The work uses ${feature}, which isn't in uses or requires.`, {
          rule: 'LIST-11',
        });
    if (stored.length && !this.requests['saves.save'] && !this.requests['settings.update'])
      this.problem(
        'message',
        `The work keeps ${stored.join(', ')} only in the browser, where it can be gone at the next start.`,
        { severity: 'warning', rule: 'RUN-11' }
      );
    for (const service of new Set(
      Object.keys(this.requests).map((request) => request.split('.')[0]!)
    ))
      if (SERVICES.includes(service) && !named.has(service))
        this.problem('message', `The work uses ${service}, which isn't in uses or requires.`, {
          rule: 'LIST-11',
        });
  }

  /** Closes the work and sums it up. */
  async end(played: Run['played'], mustFinish: boolean): Promise<Run> {
    const { screen, preview } = this.options;
    if (!this.#stuck) {
      await this.attempt(() => this.#checkUses());
      if (this.#actions && this.#sounds.size && ![...this.#sounds.values()].includes(true))
        this.problem(
          'script',
          'The sound was started before the first tap and never again after it, so nobody hears it.',
          {
            severity: 'warning',
            rule: 'RUN-3',
          }
        );
      const cookies = await this.context.cookies().catch(() => []);
      if (cookies.length)
        this.problem(
          'message',
          `The work left cookies: ${cookies.map(({ name }) => name).join(', ')}.`,
          { rule: 'RUN-12' }
        );
    }
    if (mustFinish && !this.finished)
      this.problem('end', 'The work never said that it is finished.', {
        rule: preview ? 'PRE-6' : 'MSG-25',
      });
    if (preview && this.finished) {
      const wanted = preview.mode === 'challenge' ? ['won', 'lost'] : ['completed'];
      if (!wanted.includes(this.finished.result))
        this.problem(
          'end',
          `The preview ended with ${this.finished.result}, not with ${wanted.join(' or ')}.`,
          { rule: 'PRE-6' }
        );
    }
    const seconds = this.at / 1000;
    this.site.remove();
    await this.#answer(this.context.close()).catch(() => {});
    const started =
      this.#startedAfter !== null && !this.problems.some(({ kind }) => kind === 'start');
    return {
      screen: screen.name,
      width: screen.width,
      height: screen.height,
      preview: preview?.id ?? null,
      played,
      ok: !this.problems.some(({ severity }) => severity === 'error'),
      started,
      startedAfter: this.#startedAfter,
      finished: this.finished,
      did: this.did,
      problems: this.problems,
      pictures: this.pictures,
      untried: [...this.#controls].filter(([, pressed]) => !pressed).map(([name]) => name),
      requests: this.requests,
      sound: this.#played || [...this.#sounds.values()].includes(true),
      seconds,
    };
  }
}
