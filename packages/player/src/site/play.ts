// The page while a work plays: a bar that the work can't cover, and the work below it.
import type { Achievement } from '@jagveerllc/ayrport-file';
import { deviceServices, memoryShelf } from '../messages/index.js';
import { type App, leaveMessage, ownerOf, pictureOf } from './app.js';
import { type Way, lessMotion } from './details.js';
import type { Opened } from './reader.js';
import { type Running, run } from './run.js';
import { NoWorkers } from './slots.js';
import { button, h, icon, theirs } from './view.js';
import { scoreOf } from './words.js';

const SILENT = 'silent';

/** Why a work doesn't start, for a person. */
function why(error: unknown): string {
  const { message } = error as Error;
  if (error instanceof NoWorkers)
    return 'This window can’t play works. Private windows of some browsers can’t. Open the player in an ordinary one.';
  if (message === 'all-taken')
    return 'As many works as the player can have are open in other windows. Close one of them.';
  if (message === 'not-alone' || message.startsWith('left:'))
    return 'The player found no empty place for this work. Close its other windows, and try again.';
  return 'The address where works run doesn’t answer. Look at your connection, and try again.';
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
  let silent = localStorage.getItem(SILENT) === 'true';

  // The bar
  const label = (picture: Parameters<typeof icon>[0], text: string) => [
    icon(picture),
    h('span', null, text),
  ];
  const close = button(label('close', 'Close'), () => leave(), 'quiet');
  const pause = button(label('pause', 'Pause'), () => cover(true), 'quiet');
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

  /** Something of the player's over the work, which stops as long as it is there. */
  const lay = (name: string, ...parts: (Node | string | null | undefined | false)[]) => {
    over.setAttribute('aria-label', name);
    over.replaceChildren(
      ...parts.filter((part) => part !== null && part !== undefined && part !== false)
    );
    over.hidden = false;
    pause.disabled = true;
    running?.host.pause();
    // Keys and taps don't reach what is below.
    if (running) running.frame.inert = true;
    over.querySelector('button')?.focus();
  };
  const goOn = () => {
    over.hidden = true;
    pause.disabled = false;
    if (running) {
      running.frame.inert = false;
      running.host.resume();
      // Firefox only notices a moment later that the frame isn't inert any more.
      const { frame } = running;
      setTimeout(() => frame.focus());
    }
    // The way back leads to this question again.
    if (!history.state?.playing) history.pushState({ playing: true }, '');
  };
  const cover = async (focus: boolean) => {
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
      contents.display?.howTo && h('p', null, theirs(contents.display.howTo)),
      h(
        'p',
        { class: 'small' },
        'With the keyboard, Shift+Tab leads from the work to the buttons above. If the work keeps that key for itself, press Ctrl+L (on a Mac ⌘L), and then Tab.'
      )
    );
    if (!focus) return;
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
              h('dt', null, theirs(board.title, null, 60)),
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
              h('strong', null, theirs(title, null, 80)),
              unlocked.has(id) ? ' (unlocked) ' : ' ',
              theirs(description, null, 200)
            )
          ),
          more > 0 &&
            h('li', null, more === 1 ? 'One more is a secret.' : `${more} more are secrets.`)
        )
      );
    }
    return parts;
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
    stage
  );
  document.body.classList.add('playing');
  history.pushState({ playing: true }, '');

  // The way back asks first, because in some browsers a work can press it too.
  const onBack = () => {
    if (leaving) return;
    if (over.hidden) void cover(true);
    else void leave();
  };
  addEventListener('popstate', onBack);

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
  let keeping: Promise<boolean> = Promise.resolve(false);

  /** Ends the work and goes to a new page: one page of the player is for one work. */
  async function leave(message?: string) {
    if (leaving) return;
    leaving = true;
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    lay('Closing', h('p', { role: 'status' }, 'One moment, the work saves…'));
    await running?.end();
    if (history.state?.playing) {
      const back = new Promise((done) => addEventListener('popstate', done, { once: true }));
      history.back();
      await Promise.race([back, new Promise((done) => setTimeout(done, 500))]);
    }
    const kept = await keeping;
    history.replaceState(null, '', kept ? `/#work=${fingerprint}` : '/');
    if (message) leaveMessage(message);
    else if (!kept)
      leaveMessage(
        'The browser had no room to keep this file. Open it again to go on. Progress is still here.'
      );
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
          if (found) say('Unlocked: ', theirs(found.title, null, 80));
        },
        finished() {
          if (preview) end();
        },
      },
    });
  } catch (error) {
    // For whoever looks for the reason.
    console.error(error);
    return stop('This work doesn’t start', why(error));
  }
  keeping = keep().catch(() => false);

  function end() {
    lay(
      'End of the preview',
      h('h2', null, 'That was the preview'),
      h(
        'div',
        { class: 'row' },
        button('To the whole work', () => leave(), 'main'),
        button('Go on with the preview', goOn)
      )
    );
  }
  // A preview says how long it takes. One that takes much longer isn't one any more (PRE-7).
  if (preview) setTimeout(() => over.hidden && end(), (preview.seconds * 3 + 60) * 1000);
}
