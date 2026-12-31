// The page of the player: it opens files, shows what they are, and has the list of what is kept on this device.
import { FORMAT, compareVersions } from '@jagveerllc/ayrport-file';
import { type Kept, type Owner, type Shelves, openShelves } from '../messages/index.js';
import { type Called, callWorker } from './calls.js';
import { type Desktop, GUIDE, desktop, downloads } from './desktop.js';
import { details, goOn } from './details.js';
import { install } from './install.js';
import { type KeptWork, type Records, forgetFile, openRecords, tidy } from './kept.js';
import { fromFile, looksLikeProgress, toFile } from './progress.js';
import type { From, OpenError, Opened, ReaderJobs } from './reader.js';
import { emptySlots, prepareSlots } from './slots.js';
import { ask, button, h, icon, inLanguage, nameFor, saveAs, theirs } from './view.js';
import { dayOf, momentOf } from './words.js';

declare const READER: string;
declare const SIGNED: boolean;
declare const VERSION: string;

/** What all parts of the page share. */
export interface App {
  reader: Called<ReaderJobs>;
  /** `null` when the browser keeps nothing here. */
  records: Records | null;
  shelves: Shelves | null;
  /** What the reader has open, with the name of its file. */
  opened: (Opened & { name: string }) | null;
  /** Hears that a part of the file isn't what it should be. */
  onDamaged: (path: string) => void;
  /** Works are prepared for a start without a network until one starts. */
  preparing: AbortController;
  /** Puts something else on the page, under this title. */
  show(title: string, ...parts: (Node | null | false)[]): void;
  /** Goes to the first page, with something to say there. */
  home(message?: string): void;
}

const main = document.querySelector('main')!;

export const ownerOf = ({ contents }: Opened): Owner => ({
  id: contents.id,
  version: contents.version,
  title: contents.title,
  language: contents.language,
  creators: contents.creators.map(({ name }) => name),
});

/** Counts what the page has shown. */
let shown = 0;

const app: App = {
  reader: callWorker<ReaderJobs>(new Worker(READER, { type: 'module' }), (told, about) => {
    if (told === 'damaged') app.onDamaged((about as { path: string }).path);
  }),
  records: null,
  shelves: null,
  opened: null,
  onDamaged: () => {},
  preparing: new AbortController(),
  show(title, ...parts) {
    shown++;
    main.replaceChildren(...parts.filter((part) => part !== null && part !== false));
    document.title = title ? `${title} · Ayrport Player` : 'Ayrport Player';
    scrollTo(0, 0);
    // Whoever doesn't see the page hears where they are now.
    const head = main.querySelector('h1');
    head?.setAttribute('tabindex', '-1');
    head?.focus({ preventScroll: true });
  },
  home(message) {
    if (location.hash || history.state) history.pushState(null, '', '/');
    void home(message);
  },
};

export async function saveProgress(shelves: Shelves, { fingerprint, ...owner }: Kept) {
  const text = toFile(fingerprint, owner, await shelves.values(fingerprint));
  saveAs(new Blob([text], { type: 'application/json' }), nameFor(owner.title, '.progress.json'));
}

/**
 * Takes away what a work, or every work, has left at the address where it ran. Gives what the person hears then: `said`, and
 * that something is still there, when it is.
 */
async function sweep(said: string, fingerprint?: string): Promise<string> {
  const { records, preparing } = app;
  if (!records) return said;
  app.show('One moment', h('p', { class: 'busy', role: 'status' }, 'One moment…'));
  await records.giveUpSlots(fingerprint);
  const done = await Promise.race([
    emptySlots(records, preparing.signal),
    // It goes on. Nobody has to wait for an address that doesn't answer.
    new Promise<false>((late) => setTimeout(late, fingerprint ? 10_000 : 30_000, false)),
  ]);
  return done
    ? said
    : `${said} A part of what works have kept by themselves is still there. The player deletes it as soon as it can, at the latest when it is open the next time.`;
}

/** Asks, and gives what came of it, or `null` when the person wants to keep the progress. */
export async function deleteProgress(
  shelves: Shelves,
  fingerprint: string
): Promise<string | null> {
  const answer = await ask(
    'Delete this progress?',
    [
      h(
        'p',
        null,
        'Saves, settings, scores and achievements of this version are gone then, and all else that it has kept here. You can save the progress as a file before.'
      ),
    ],
    { yes: 'Delete progress' },
    true
  );
  if (!answer) return null;
  await shelves.delete(fingerprint);
  return sweep('The progress is deleted.', fingerprint);
}

/** Says that a file isn't here, and that its progress is, when there is some. */
export async function withoutFile({ shelves }: App, fingerprint: string, text: string) {
  const all = (await shelves?.list().catch(() => [])) ?? [];
  return all.some((one) => one.fingerprint === fingerprint)
    ? `${text} Your progress is still here.`
    : text;
}

const AGAIN = 'Get it again from where you have it.';

/** Why a file doesn't open, for a person. */
async function why(error: OpenError, from: From): Promise<string> {
  const { answer, format, problems: [first] = [], message } = error;
  const said = (first?.message ?? '').replace(/(\w)'(\w)/g, '$1’$2');
  if (answer === 'damaged') return `This file is damaged. ${AGAIN}`;
  if (answer === 'version')
    return format && compareVersions(format, FORMAT) < 0
      ? 'This file follows an older draft of the format, and players don’t open those. Ask its maker for a new one.'
      : 'This file follows a later version of the format than this player knows. A newer player opens it.';
  if (answer === 'size') return said || 'This file is too large for this player.';
  if (message === 'gone')
    return withoutFile(
      app,
      (from as { kept: string }).kept,
      'The browser has deleted this file to make room. Open it again from where you have it.'
    );
  if (message === 'unreachable') return 'This file can’t be reached. Look at your connection.';
  if (!answer) return 'The player can’t read this file.';
  if (/^ZIP-/.test(first?.rule ?? ''))
    return said.startsWith('This isn’t')
      ? said
      : `This isn’t a right .ayr file. ${said} ${first!.rule === 'ZIP-6' ? AGAIN : ''}`;
  return `This .ayr file breaks a rule of the format, so the player doesn’t open it. ${said}`;
}

/** Opens a file and shows what it is. */
async function openWork(from: From, name: string) {
  app.show(
    'Opening',
    h('p', { class: 'busy', role: 'status' }, 'Opening ', theirs(name, null, 100), '…')
  );
  try {
    app.opened = null;
    app.opened = { ...(await app.reader.open(from)), name };
  } catch (error) {
    return app.home(await why(error as OpenError, from));
  }
  const address = `#work=${app.opened.fingerprint}`;
  // An address that opens a file would do so again on the way back.
  if (/^#open=/.test(location.hash)) {
    // In a window that began with it, the way back leads to the first page.
    if (history.length === 1) {
      history.replaceState(null, '', '/');
      history.pushState(null, '', address);
    } else history.replaceState(null, '', address);
  } else if (location.hash !== address) history.pushState(null, '', address);
  await goOn(app, app.opened, takeMessage());
}

/** A file that the person chose, dropped or opened with the player. */
async function openChosen(file: File) {
  const start = await file
    .slice(0, 200)
    .text()
    .catch(() => null);
  if (start === null) return app.home('The player can’t read this file.');
  if (looksLikeProgress(start)) return bringProgress(file);
  await openWork({ blob: file }, file.name);
}

async function bringProgress(file: File) {
  const { shelves } = app;
  if (!shelves) return home('This window can’t keep progress.');
  const found = file.size < 64 * 2 ** 20 && fromFile(await file.text());
  if (!found) return home('This file with progress isn’t right, so nothing of it was taken.');
  const { fingerprint, work, values, savedAt } = found;
  const there = (await shelves.list()).find((one) => one.fingerprint === fingerprint);
  const older = there && savedAt && savedAt < there.savedAt;
  const answer = await ask(
    'Bring in this progress?',
    [
      h(
        'p',
        null,
        'It says that it is for ',
        theirs(work.title, work.language, 200),
        ` ${work.version}`,
        savedAt && `, and from ${momentOf(savedAt)}`,
        '.'
      ),
      there &&
        h(
          'p',
          null,
          `There is progress for this version here already, from ${momentOf(there.savedAt)}. It would be replaced.`
        ),
      older &&
        h(
          'p',
          { 'data-older': true },
          h('strong', null, 'The one in the file is older than the one here.')
        ),
    ],
    { yes: older ? 'Replace it with the older one' : there ? 'Replace it' : 'Bring it in' },
    Boolean(there)
  );
  if (!answer) return;
  await shelves.replace(fingerprint, work, values, savedAt ?? undefined);
  await home('The progress is here. Open the same version of the work to go on.');
}

const chooser = h('input', {
  type: 'file',
  accept: '.ayr,application/vnd.ayrport.ayr+zip,.json,application/json',
  class: 'unseen',
  id: 'file',
  change: () => {
    const [file] = chooser.files ?? [];
    chooser.value = '';
    if (file) void openChosen(file);
  },
});

interface Example {
  file: string;
  picture: string;
  title: string;
  makers: string;
  text: string;
}

/** Pictures are for the page as long as it is there. */
export function pictureOf(
  picture: KeptWork['picture'] | undefined,
  alt = '',
  language?: string
): HTMLElement {
  if (!picture) return h('div', { class: 'picture none' }, icon('file'));
  const address = URL.createObjectURL(new Blob([picture.bytes], { type: picture.type }));
  return h('img', { class: 'picture', src: address, alt, ...inLanguage(language) });
}

const card = (address: string, picture: HTMLElement, lines: (Node | null)[]) =>
  h('li', null, h('a', { class: 'card', href: address }, picture, h('div', null, lines)));

function keptCard(work: KeptWork, progress: Kept | undefined) {
  const about = [`Version ${work.version}`, progress && `progress of ${dayOf(progress.savedAt)}`];
  return card(`#work=${work.fingerprint}`, pictureOf(work.picture), [
    h('strong', null, theirs(work.title, work.language, 120)),
    h('span', null, theirs(work.creators.join(', '), null, 120)),
    h('span', { class: 'small' }, about.filter(Boolean).join(', ')),
  ]);
}

/** Progress of a work whose file isn't here. */
function progressRow(progress: Kept, shelves: Shelves) {
  const { fingerprint } = progress;
  return h(
    'li',
    { class: 'line' },
    h(
      'div',
      null,
      h('strong', null, theirs(progress.title, progress.language, 120)),
      h(
        'span',
        { class: 'small' },
        theirs(progress.creators.join(', '), null, 120),
        `, version ${progress.version}, progress of ${dayOf(progress.savedAt)}`
      )
    ),
    h(
      'div',
      { class: 'row' },
      button('Save as a file', () => saveProgress(shelves, progress), 'quiet'),
      button(
        'Delete',
        async () => {
          const said = await deleteProgress(shelves, fingerprint);
          if (said) await home(said);
        },
        'quiet'
      )
    )
  );
}

export async function forget(work: { fingerprint: string }, hasProgress: boolean) {
  const answer = await ask<'file' | 'all'>(
    'Remove this work from this device?',
    [
      h(
        'p',
        null,
        `The player deletes its copy of the file${hasProgress ? '' : ' and what the work has kept here'}. The file that you opened stays where it is.`
      ),
    ],
    hasProgress
      ? { file: 'Remove the file, keep progress', all: 'Remove both' }
      : { file: 'Remove the file' },
    true
  );
  if (!answer) return;
  const { fingerprint } = work;
  await app.records?.deleteWork(fingerprint);
  await forgetFile(fingerprint);
  const said = 'The work is removed.';
  // What it has kept by itself is progress too.
  if (hasProgress && answer === 'file') return app.home(said);
  await app.shelves?.delete(fingerprint);
  app.home(await sweep(said, fingerprint));
}

/** Leaves the player as it was on the first day. */
async function forgetAll(records: Records, shelves: Shelves) {
  const answer = await ask(
    'Remove everything from this device?',
    [
      h(
        'p',
        null,
        'All works and all progress that the player keeps here are gone then, and what you have set in it. Files that you opened stay where they are. You can save progress as a file before.'
      ),
    ],
    { yes: 'Remove everything' },
    true
  );
  if (!answer) return;
  for (const { fingerprint } of await records.works()) await records.deleteWork(fingerprint);
  await tidy(records);
  await shelves.clear();
  localStorage.clear();
  app.home(await sweep('Everything is removed.'));
}

/** What this browser can't do, as far as one can know it before. */
async function limits(): Promise<string[]> {
  const all: string[] = [];
  if (!navigator.serviceWorker)
    all.push(
      'This window can’t play works. Private windows of some browsers can’t. Open the player in an ordinary one.'
    );
  if (!app.records || !app.shelves)
    all.push('This window keeps nothing: neither works nor progress will be here the next time.');
  else if (!(await navigator.storage?.persisted?.().catch(() => false)))
    all.push(
      'This browser doesn’t promise to keep works and progress for good: it may delete them when space runs out, or when you don’t come back for a while. Save progress that matters to you as a file.'
    );
  return all;
}

/** The app looks for newer versions of itself. That is the only thing it asks a computer elsewhere, so a person can turn it off. */
function updates({ looks }: Desktop) {
  const box = h('input', { type: 'checkbox', change: () => void looks(box.checked) });
  void looks().then((answer) => (box.checked = answer));
  return h(
    'div',
    null,
    h('label', { class: 'check' }, box, 'Look for newer versions'),
    h(
      'p',
      { class: 'small' },
      'Once a day the app asks GitHub, where its code is, for the newest version. GitHub sees the internet address of this computer then, as every website does, and nothing about you or your files.'
    )
  );
}

/** Says that there is a newer version of the app, as soon as the app knows. */
function newer({ newer }: Desktop) {
  const place = h('p', { role: 'status' });
  void newer().then(({ version, address }) => {
    place.className = 'message';
    if (address)
      place.append(
        `Version ${version} of the player is there. `,
        h('a', { href: address }, 'Get it'),
        ...(SIGNED || downloads()?.system === 'Linux'
          ? []
          : ['. Your system warns about it again. ', h('a', { href: GUIDE }, 'How to open it')])
      );
    else
      place.append(`Version ${version} of the player is ready. It begins when you open it again.`);
  });
  return place;
}

const about = () =>
  h(
    'details',
    { class: 'about' },
    h('summary', null, 'About this player'),
    h(
      'p',
      null,
      `The files that you open stay on this device, with your progress, and nobody learns which ones they are. There is no sign-in, and the player sets no cookies. ${
        desktop
          ? 'It works without a network, and asks other computers only for newer versions of itself.'
          : 'After your first visit it also works without a network.'
      }`
    ),
    !desktop &&
      h(
        'p',
        null,
        'The player asks only the server that this page comes from: for the page itself and its updates, for the examples, and at the start and the end of each work for an answer that clears the browser. Like every website, that server sees the internet address of this device then. It never gets the name of a file of yours, or anything in it.'
      ),
    h(
      'p',
      null,
      `A work runs at an address of its own. It can’t see your other works, their progress, this page or your files. ${
        desktop
          ? 'It can’t reach the internet either.'
          : 'In Chrome and Edge from version 152 on it can’t reach the internet either. Firefox and Safari leave ways open that no player can close, so there a work could send something to another computer.'
      }`
    ),
    h(
      'p',
      null,
      desktop
        ? 'Not tested yet: screen readers and real gamepads.'
        : 'Tested on a computer in Chrome, Edge, Firefox and the engine of Safari, and with one screen reader: Orca in Chrome. Not tested yet: Safari itself, phones and tablets, other screen readers, and real gamepads.'
    ),
    desktop &&
      h(
        'p',
        null,
        `${desktop.isMac ? '⌘ with + or −' : 'Ctrl with + or −'} makes everything larger or smaller, the work too. If the work keeps these keys for itself, pause it first.`
      ),
    desktop && updates(desktop),
    h(
      'p',
      { class: 'small' },
      `Ayrport Player ${VERSION}. Its code is open, under the Apache License 2.0: `,
      h(
        'a',
        { href: 'https://github.com/jagveerllc/ayr', rel: 'noopener' },
        'github.com/jagveerllc/ayr'
      )
    ),
    desktop && button('Licenses of what is in it', desktop.licenses, 'quiet'),
    app.records &&
      app.shelves &&
      button('Remove everything from this device', () => forgetAll(app.records!, app.shelves!))
  );

/** An address that whoever hosts the player has put into the page (README.md, “Put it on a server”). */
const hosts = (what: string) => document.querySelector<HTMLLinkElement>(`link[rel=${what}]`)?.href;

/** What whoever hosts the player has to say, and what others made of it. */
const more = () =>
  h(
    'ul',
    { class: 'more' },
    [
      ['Privacy Policy', hosts('privacy-policy')],
      ['Terms', hosts('terms-of-service')],
      ['Licenses', desktop ? '' : '/licenses.txt'],
    ].map(
      ([name, address]) =>
        address && h('li', null, h('a', { href: address, target: '_blank', rel: 'noopener' }, name))
    )
  );

async function home(message?: string) {
  const { records, shelves } = app;
  app.opened = null;
  const before = ++shown;
  const [works, progress, notes, examples] = await Promise.all([
    records?.works().catch(() => []) ?? [],
    shelves?.list().catch(() => []) ?? [],
    limits(),
    fetch('/examples/index.json')
      .then((answer): Promise<Example[]> | [] => (answer.ok ? answer.json() : []))
      .catch((): Example[] => []),
  ]);
  // A file was opened in the meantime.
  if (shown !== before) return;
  works.sort((a, b) => (a.usedAt < b.usedAt ? 1 : -1));
  const kept = new Set(works.map(({ fingerprint }) => fingerprint));
  const others = progress.filter(({ fingerprint }) => !kept.has(fingerprint));
  app.show(
    '',
    h(
      'div',
      { class: 'hero' },
      h('p', { class: 'mark' }, 'Ayrport Player'),
      h('h1', null, 'Open an .ayr file'),
      h(
        'p',
        { class: 'lead' },
        'A game, a story, a picture or music, in one file. It stays on this device.'
      ),
      message && h('p', { class: 'message', role: 'alert' }, message),
      desktop && newer(desktop),
      h(
        'div',
        { class: 'row' },
        chooser,
        h('label', { class: 'button main', for: 'file' }, 'Choose a file'),
        h('span', { class: 'small drop' }, 'or drop it anywhere on this page')
      ),
      h('p', { class: 'small' }, 'Progress that you saved as a file comes back in the same way.')
    ),
    install('first', () => void home()),
    works.length > 0 &&
      h(
        'section',
        { 'aria-labelledby': 'here' },
        h('h2', { id: 'here' }, 'On this device'),
        h(
          'ul',
          { class: 'cards' },
          works.map((work) =>
            keptCard(
              work,
              progress.find(({ fingerprint }) => fingerprint === work.fingerprint)
            )
          )
        )
      ),
    others.length > 0 &&
      h(
        'section',
        { 'aria-labelledby': 'others' },
        h('h2', { id: 'others' }, 'Progress of works whose file isn’t here'),
        h('p', { class: 'small' }, 'Open the file again to go on.'),
        h(
          'ul',
          { class: 'lines' },
          others.map((one) => progressRow(one, shelves!))
        )
      ),
    examples.length > 0 &&
      h(
        'section',
        { 'aria-labelledby': 'examples' },
        h('h2', { id: 'examples' }, 'Try one'),
        h(
          'ul',
          { class: 'cards' },
          examples.map(({ file, picture, title, makers, text }) =>
            card(
              `#open=/examples/${file}`,
              h('img', { class: 'picture', src: `/examples/${picture}`, alt: '', loading: 'lazy' }),
              [
                h('strong', null, title),
                h('span', null, makers),
                h('span', { class: 'small' }, text),
              ]
            )
          )
        )
      ),
    install('last', () => void home()),
    h(
      'section',
      { class: 'notes' },
      notes.map((note) => h('p', { class: 'small' }, note)),
      about(),
      more()
    )
  );
}

/** Shows what the address says. */
async function route() {
  const [, kept] = /^#work=([0-9a-f]{64})$/.exec(location.hash) ?? [];
  const [, address] = /^#open=(\/[\w./%-]+)$/.exec(location.hash) ?? [];
  if (kept) {
    if (app.opened?.fingerprint === kept) return details(app, app.opened, takeMessage());
    const work = await app.records?.work(kept).catch(() => undefined);
    if (work) return openWork({ kept, size: work.size }, work.name);
    history.replaceState(null, '', '/');
    return home(
      await withoutFile(
        app,
        kept,
        'The player has no copy of this file. Open it from where you have it.'
      )
    );
  }
  // Only from this site, and never from another one: `//` would begin the name of a host.
  if (address && !address.startsWith('//'))
    return openWork({ address }, decodeURIComponent(address.slice(address.lastIndexOf('/') + 1)));
  return home(takeMessage());
}

/** A message for the page after this one. */
const MESSAGE = 'message';
export const leaveMessage = (text: string) => sessionStorage.setItem(MESSAGE, text);
function takeMessage() {
  const text = sessionStorage.getItem(MESSAGE) ?? undefined;
  sessionStorage.removeItem(MESSAGE);
  return text;
}

/** Whether a work plays. Then the address and dropped files have to wait. */
export const isPlaying = () => document.body.classList.contains('playing');

async function begin() {
  [app.records, app.shelves] = await Promise.all([
    openRecords().catch(() => null),
    openShelves().catch(() => null),
  ]);
  addEventListener('popstate', () => {
    if (!isPlaying()) void route();
  });
  // A page that comes back as it was has lost its addresses and workers.
  addEventListener('pageshow', ({ persisted }) => persisted && location.reload());
  addEventListener('dragover', (event) => event.preventDefault());
  addEventListener('drop', (event) => {
    event.preventDefault();
    if (isPlaying()) return;
    const { files, items } = event.dataTransfer!;
    const [file, more] = files;
    if (items[0]?.webkitGetAsEntry?.()?.isDirectory)
      app.home('This is a folder. The player opens one .ayr file at a time.');
    else if (more) app.home('The player opens one file at a time. Drop only one.');
    else if (file) void openChosen(file);
  });
  desktop?.onBack(() => history.back());
  await route();
  // A file that the system opened with the player.
  const { launchQueue } = window as unknown as {
    launchQueue?: {
      setConsumer(take: (launch: { files: FileSystemFileHandle[] }) => void): void;
    };
  };
  launchQueue?.setConsumer(async ({ files: [first] }) => {
    if (first && !isPlaying()) await openChosen(await first.getFile());
  });
  navigator.serviceWorker?.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
  if (app.records) {
    const { records, preparing } = app;
    await tidy(records).catch(() => {});
    if (!navigator.serviceWorker) return;
    // What a preview has left, and works that are gone
    await emptySlots(records, preparing.signal).catch(() => false);
    if (navigator.onLine) await prepareSlots(records, preparing.signal).catch(() => {});
  }
}

void begin();
