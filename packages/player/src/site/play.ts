// The page while a work plays: a bar that the work can't cover, and the work below it.
import type { Achievement } from '@jagveerllc/ayrport-file';
import { type Finished, deviceServices, memoryShelf } from '../messages/index.js';
import { type App, leaveMessage, ownerOf, pictureOf, withoutFile } from './app.js';
import { desktop } from './desktop.js';
import { type Way, lessMotion, startNext } from './details.js';
import type { Opened } from './reader.js';
import { type Running, run } from './run.js';
import { NoWorkers, NotEmpty } from './slots.js';
import { button, h, icon, lines, theirs } from './view.js';
import { BACK, WAY_OUT, scoreOf, wholeOf } from './words.js';

const SILENT = 'silent';

/** Why a work doesn't start, for a person. */
function why(error: unknown): string {
  const { message } = error as Error;
  if (error instanceof NoWorkers)
    return 'This window can’t play works. Private windows of some browsers can’t. Open the player in an ordinary one.';
  if (message === 'all-taken')
    return 'As many works as the player can have are open in other windows. Close one of them.';
  if (error instanceof NotEmpty)
    return 'Other works have left something at every address where this one could run. Close the player’s other windows, and try again. If that doesn’t help, delete the data of this site in the settings of your browser. Works and progress that are kept here are gone then, so save your progress as files before.';
  return 'The addresses where works run don’t answer. Look at your connection, and try again. A filter in your network can keep them away too.';
}

export async function play(app: App, work: Opened & { name: string }, way: Way): Promise<void> {
  const { contents, fingerprint } = work;
  const { records, shelves } = app;
  const { title, language } = contents;
  const preview = contents.previews?.find(({ id }) => id === way.preview) ?? null;
  app.preparing.abort();

  const shelf = shelves?.shelf(fingerprint, ownerOf(work)) ?? memoryShelf();
  const services = {
    ...deviceServices(shelf, contents),
    person: { get: () => ({ name: null }) },
  };
  let running: Running | null = null;
  let leaving = false;
  /** How often the person went back in the browser since the work had the last word. */
  let back = 0;
  let silent = localStorage.getItem(SILENT) === 'true';

  // The bar
  const label = (picture: Parameters<typeof icon>[0], text: string) => [
    icon(picture),
    h('span', null, text),
  ];
  const close = button(label('close', 'Close'), () => leave(), 'quiet');
  const pause = button(label('pause', 'Pause'), () => cover(), 'quiet');
  const sound = button('', () => changeSound(), 'quiet');
  const full = button(
    label('full', 'Full screen'),
    () => stage.requestFullscreen({ navigationUI: 'hide' }).then(() => running?.frame.focus()),
    'quiet'
  );
  full.hidden = !document.fullscreenEnabled;
  const showSound = () =>
    sound.replaceChildren(
      ...label(silent ? 'silent' : 'sound', silent ? 'Sound is off' : 'Sound is on')
    );
  const changeSound = () => {
    silent = !silent;
    localStorage.setItem(SILENT, String(silent));
    if (running) running.host.sound = !silent;
    showSound();
  };
  showSound();

  // What lies over the work
  const progress = h('progress', { max: '1', 'aria-label': 'Loading' });
  const patience = h('p', { class: 'small' });
  const loading = h(
    'div',
    { class: 'over loading' },
    pictureOf(work.cover),
    h('p', { role: 'status' }, 'Loading ', theirs(title, language, 120)),
    progress,
    patience,
    contents.display?.layout === 'wide' &&
      matchMedia('(orientation: portrait) and (max-width: 40rem)').matches &&
      h('p', { class: 'small' }, 'It is made for a wide screen. Turn your phone.')
  );
  const over = h('div', { class: 'over', role: 'region', 'aria-label': 'Paused', hidden: true });
  const said = h('div', { class: 'said', role: 'status' });
  const stage = h('div', { class: 'stage' }, loading, over, said);

  const timers = [
    setTimeout(() => (patience.textContent = 'The first time can take a while.'), 5000),
    setTimeout(
      () =>
        (patience.textContent =
          'This takes long. You can go on waiting, or close it with the button above.'),
      40_000
    ),
  ];
  const isLoading = (yes: boolean) => {
    loading.hidden = !yes;
    if (!yes) timers.forEach(clearTimeout);
  };

  // A work can take the focus while it waits, also from an inert frame. Its keys would go there, and nobody could answer.
  let last: HTMLElement | null = null;
  let since = 0;
  let times = 0;
  /** The work takes the focus as fast as the player does. */
  let stubborn = false;
  const takeBack = () => {
    // When the page still has the focus, it is in a frame, and not in another window or in the browser's own bar.
    if (over.hidden || leaving || stubborn || !running || !document.hasFocus()) return;
    // Firefox gives a frame that nobody sees no focus at all. It isn't seen below this anyway.
    running.frame.style.visibility = 'hidden';
    (last?.isConnected ? last : over.querySelector('button'))?.focus();
    // In others it goes on. More often than a screen draws, and half of the keys would be lost.
    if (performance.now() - since > 1000) [since, times] = [performance.now(), 0];
    if (++times < 300) return;
    stubborn = true;
    over.append(
      h(
        'p',
        { role: 'alert' },
        'This work doesn’t let go of the keyboard. To close it without a mouse, ',
        BACK ? `press ${BACK}.` : 'go to another tab and come back.'
      )
    );
  };
  /** When the work itself fills the screen, nobody sees what the player says. */
  const showPlayer = () => {
    if (document.fullscreenElement && document.fullscreenElement !== stage)
      void document.exitFullscreen().catch(() => {});
  };
  /** Something of the player's over the work, which stops as long as it is there. */
  const lay = (name: string, ...parts: (Node | string | null | undefined | false)[]) => {
    over.setAttribute('aria-label', name);
    over.replaceChildren(
      ...parts.filter((part) => part !== null && part !== undefined && part !== false)
    );
    over.hidden = false;
    showPlayer();
    pause.disabled = true;
    running?.host.pause();
    // Keys and taps don't reach what is below.
    if (running) running.frame.inert = true;
    last = null;
    desktop?.covers(true);
    over.querySelector('button')?.focus();
    if (document.activeElement === running?.frame) takeBack();
  };
  const goOn = () => {
    over.hidden = true;
    pause.disabled = false;
    if (running) {
      running.frame.inert = false;
      running.frame.style.visibility = '';
      stubborn = false;
      desktop?.covers(false);
      running.host.resume();
      // Firefox only notices a moment later that the frame isn't inert any more.
      const { frame } = running;
      setTimeout(() => frame.focus());
    }
    // The way back leads to this question again. Browsers count only an entry that comes from a press of a button.
    if (back) history.pushState({ playing: true }, '');
    back = 0;
  };
  const cover = async () => {
    if (!over.hidden || leaving) return;
    lay(
      'Paused',
      h('h2', null, 'Paused'),
      h(
        'div',
        { class: 'row' },
        button('Go on', goOn, 'main'),
        button('Close', () => leave())
      ),
      contents.display?.howTo && h('p', null, lines(contents.display.howTo, language)),
      h('p', { class: 'small' }, WAY_OUT)
    );
    if (!preview) over.append(...(await results(contents.boards, contents.achievements)));
  };

  async function results(
    boards = [] as NonNullable<typeof contents.boards>,
    achievements = [] as Achievement[]
  ) {
    const parts: Node[] = [];
    const scores = await Promise.all(
      boards.map(async (board) => ({ board, ...(await services.scores!.mine(board)) }))
    );
    const best = scores.filter(({ best }) => best !== null);
    if (best.length)
      parts.push(
        h('h3', null, 'Your best'),
        h(
          'dl',
          null,
          best.map(({ board, best }) =>
            h(
              'div',
              null,
              h('dt', null, theirs(board.title, language, 60)),
              h('dd', null, scoreOf(board, best!))
            )
          )
        )
      );
    if (achievements.length) {
      const unlocked = new Set((await services.achievements!.list()).map(({ id }) => id));
      const seen = achievements.filter(({ id, hidden }) => unlocked.has(id) || !hidden);
      const more = achievements.length - seen.length;
      parts.push(
        h('h3', null, `Achievements: ${unlocked.size} of ${achievements.length}`),
        h(
          'ul',
          { class: 'achievements' },
          seen.map(({ id, title, description }) =>
            h(
              'li',
              { class: unlocked.has(id) ? 'got' : '' },
              h('strong', null, theirs(title, language, 80)),
              unlocked.has(id) ? ' (unlocked) ' : ' ',
              theirs(description, language, 200)
            )
          ),
          more > 0 &&
            h('li', null, more === 1 ? 'One more is a secret.' : `${more} more are secrets.`)
        )
      );
    }
    return parts;
  }

  /** A browser says this itself. Without it, a work in the full screen could look like anything on this computer. */
  const wayOut = h('p', { class: 'way-out', popover: 'manual', role: 'status' });
  let hiding: ReturnType<typeof setTimeout>;
  function sayWayOut(isFull: boolean) {
    clearTimeout(hiding);
    wayOut.hidePopover();
    wayOut.textContent = '';
    if (!isFull) return;
    // It comes to lie above what fills the screen.
    wayOut.showPopover();
    wayOut.textContent = 'Esc leaves the full screen';
    hiding = setTimeout(() => wayOut.hidePopover(), 5000);
  }

  const say = (...parts: (Node | string)[]) => {
    const line = h('p', null, parts);
    said.append(line);
    setTimeout(() => line.remove(), 6000);
  };

  app.show(
    title,
    h('h1', { class: 'unseen' }, theirs(title, language, 200)),
    h(
      'div',
      { class: 'bar' },
      close,
      h('p', { class: 'name', 'aria-hidden': 'true' }, theirs(title, language, 120)),
      pause,
      sound,
      full
    ),
    stage,
    desktop ? wayOut : null
  );
  document.body.classList.add('playing');
  // A question before it had an entry of its own.
  if (history.state?.asks) history.replaceState({ playing: true }, '');
  else history.pushState({ playing: true }, '');

  // The way back asks first, because in some browsers a work can press it too.
  const goBack = () => void (over.hidden ? cover() : leave());
  addEventListener('popstate', () => {
    if (leaving) return;
    back++;
    goBack();
  });
  desktop?.onBack(goBack);

  // A work can keep all keys for itself. Whoever goes to another tab and comes back, or leaves the full screen, finds a way out
  // with the keyboard (ACC-7).
  const goesOn = [contents.uses, contents.requires].some((all) =>
    all?.includes('background-sound')
  );
  document.addEventListener('visibilitychange', () => {
    if (!loading.hidden) return;
    // Nothing may stop a work that has sound for a locked screen (MSG-30).
    if (stubborn && !over.hidden) {
      // Not every screen reader says the alert.
      leaveMessage('The work was closed because it didn’t let go of the keyboard.');
      void leave();
    } else if (document.hidden) goesOn || void cover();
    else if (over.hidden) pause.focus();
    else over.querySelector('button')?.focus();
  });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && loading.hidden) void cover();
    // A work that is paused can take it again. It may leave by itself: when both do at once, it never gets it any more.
    setTimeout(() => over.hidden || showPlayer(), 500);
    if (desktop) sayWayOut(Boolean(document.fullscreenElement));
  });
  document.addEventListener('focusin', ({ target }) => {
    if (target !== running?.frame) last = target as HTMLElement;
  });
  addEventListener('blur', () => setTimeout(takeBack));

  /** Puts the file into the store, so that it is there the next time and without a network. */
  const keep = async (): Promise<boolean> => {
    if (!records) return false;
    const usedAt = new Date().toISOString();
    const before = await records.work(fingerprint);
    if (before) {
      await records.putWork({ ...before, usedAt });
      return true;
    }
    const { quota = Infinity, usage = 0 } = (await navigator.storage?.estimate?.()) ?? {};
    if (quota - usage < work.size * 1.2 + 2 ** 24) return false;
    const picture = await app.reader.keep();
    const { id, version, title, language, creators } = ownerOf(work);
    const { name, size } = work;
    const about = { fingerprint, name, size, id, version, title, language, creators };
    await records.putWork({ ...about, picture, usedAt });
    return true;
  };
  /** Nothing is kept before the work has started. */
  let keeping: Promise<boolean> | null = null;

  /** Ends the work and goes to a new page: one page of the player is for one work. `next` says what starts there. */
  async function leave(next?: Partial<Way>) {
    if (leaving) return;
    leaving = true;
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    lay('Closing', h('p', { role: 'status' }, 'One moment, the work saves…'));
    // Some works only save with their next picture.
    over.classList.add('closing');
    if (running) running.frame.style.visibility = '';
    await running?.end();
    // To the entry of the work's page, which is before this one. Whoever went back twice is one too far.
    const way = [-1, 0, 1][back];
    if (way) {
      const there = new Promise((done) => addEventListener('popstate', done, { once: true }));
      history.go(way);
      await Promise.race([there, new Promise((done) => setTimeout(done, 500))]);
    }
    const kept = keeping
      ? await keeping
      : Boolean(await records?.work(fingerprint).catch(() => undefined));
    history.replaceState(null, '', kept ? `/#work=${fingerprint}` : '/');
    if (kept && next) startNext(fingerprint, next);
    if (!kept) {
      const reason = !records
        ? 'This window keeps nothing.'
        : keeping
          ? 'There was no room to keep this file.'
          : 'The player keeps a file only when its work has started.';
      leaveMessage(await withoutFile(app, fingerprint, `${reason} Open it again to go on.`));
    }
    location.reload();
  }

  const stop = (title: string, text: string) => {
    isLoading(false);
    lay(
      title,
      h('h2', null, title),
      h('p', { role: 'alert' }, text),
      button('Close', () => leave(), 'main')
    );
  };
  app.onDamaged = () =>
    stop(
      'This file is damaged',
      'A part of it isn’t what its list says, so the player stopped. Get the file again from where you have it.'
    );

  try {
    running = await run({
      work,
      reader: app.reader,
      records,
      place: stage,
      preview: way.preview,
      chapter: way.chapter,
      services,
      language: navigator.language,
      sound: !silent,
      reducedMotion: lessMotion(),
      on: {
        loading(part) {
          isLoading(true);
          progress.value = part;
        },
        ready: () => isLoading(false),
        unlocked(id) {
          const found = contents.achievements?.find((one) => one.id === id);
          if (found) say('Unlocked: ', theirs(found.title, language, 80));
        },
        finished({ result }) {
          if (preview) end(result);
        },
      },
    });
  } catch (error) {
    // For whoever looks for the reason.
    console.error(error);
    return stop('This work doesn’t start', why(error));
  }
  keeping = keep().catch(() => false);

  /** Without a `result`, the preview hasn't said that it is over. Only then there can be more of it to see. */
  function end(result?: Finished['result']) {
    const lost = result === 'lost';
    const whole = button(
      wholeOf(contents),
      () => leave({ chapter: preview!.continueAt ?? null }),
      lost ? 'plain' : 'main'
    );
    const more = result
      ? button(
          lost ? 'Try again' : 'Start the preview again',
          () => leave({ preview: preview!.id }),
          lost ? 'main' : 'plain'
        )
      : button('Go on with the preview', goOn);
    lay(
      'End of the preview',
      h(
        'h2',
        null,
        lost ? 'Not this time' : result === 'won' ? 'You made it' : 'That was the preview'
      ),
      lost && h('p', null, theirs(preview!.objective ?? '', language, 200)),
      h('div', { class: 'row' }, lost ? [more, whole] : [whole, more])
    );
  }
  // A preview says how long it takes. One that takes much longer isn't one any more (PRE-7).
  if (preview) setTimeout(() => over.hidden && end(), (preview.seconds * 3 + 60) * 1000);
}
