// What a work is, before anything of it runs (RUN-1): all of it is what the maker says. From here it starts, as a whole, at a
// chapter or as a preview.
import {
  type Contents,
  type License,
  type ListedFile,
  type Preview,
  compareVersions,
} from '@jagveerllc/ayrport-file';
import type { Kept, Owner } from '../messages/index.js';
import {
  type App,
  deleteProgress,
  forget,
  leaveMessage,
  ownerOf,
  pictureOf,
  saveProgress,
} from './app.js';
import { desktop } from './desktop.js';
import { missingFor } from './missing.js';
import { play } from './play.js';
import type { Opened } from './reader.js';
import { ask, button, h, lines, nameFor, saveAs, theirs } from './view.js';
import {
  NOT_STATED,
  WAY_OUT,
  actionOf,
  audienceOf,
  dayOf,
  kindsOf,
  lengthOf,
  momentOf,
  nameOf,
  sizeOf,
  soundOf,
  titleIn,
  wordsOf,
} from './words.js';

type Work = Opened & { name: string };

export interface Way {
  preview: string | null;
  chapter: string | null;
}
const WHOLE: Way = { preview: null, chapter: null };

const LESS_MOTION = 'less-motion';
const systemWantsLess = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** What the person chose for all works, or what the system says. */
export const lessMotion = (): boolean =>
  (localStorage.getItem(LESS_MOTION) ?? String(systemWantsLess())) === 'true';
/** A choice that is the same as the system's isn't kept, so that the player follows the system again. */
const chooseMotion = (less: boolean) =>
  less === systemWantsLess()
    ? localStorage.removeItem(LESS_MOTION)
    : localStorage.setItem(LESS_MOTION, String(less));

/** Only Chromium has the header that closes every way out (SEC-4). */
function closesTheNetwork(): boolean {
  const { userAgentData } = navigator as {
    userAgentData?: { brands: { brand: string; version: string }[] };
  };
  const chromium = userAgentData?.brands.find(({ brand }) => brand === 'Chromium');
  return Number(chromium?.version ?? 0) >= 152;
}

const makersOf = (creators: Contents['creators'], language: string) =>
  creators.flatMap(({ name, role }, n) => [
    n > 0 && ', ',
    theirs(name, null, 100),
    role && h('span', { class: 'small' }, ' (', theirs(role, language, 60), ')'),
  ]);

/** A link that a stranger wrote opens only when somebody wants it, and is what it looks like (SEC-14). */
function linkTo(address: string | undefined): Node | null {
  let url: URL;
  try {
    url = new URL(address ?? '');
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  return h(
    'a',
    { href: url.href, target: '_blank', rel: 'noopener noreferrer nofollow' },
    theirs(url.href, null, 200)
  );
}

/** A license by its name, with the way to its text: in the file itself, or where the names of SPDX come from. */
function licenseParts(
  app: App,
  license: License | undefined,
  language: string
): (Node | string | false)[] {
  const { name, file, spdx } = license ?? {};
  return [
    ...(name ? [theirs(name, language, 200), ' '] : []),
    file && button('Read it', () => showText(app, name ?? 'License', file), 'quiet'),
    ...(spdx ?? '').split(/([\s()]+)/).map((word) =>
      /^(|AND|OR|WITH|[\s()]+)$/.test(word)
        ? word
        : h(
            'a',
            {
              href: `https://spdx.org/licenses/${encodeURIComponent(word.replace(/\+$/, ''))}.html`,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
            word
          )
    ),
  ].filter((part) => part !== undefined);
}

async function showText(app: App, title: string, path: string) {
  const text = await app.reader.text(path).catch(() => 'This part of the file can’t be read.');
  await ask(
    title.slice(0, 200),
    [h('div', { class: 'long', tabindex: '0' }, theirs(text, null, 2 ** 18))],
    {}
  );
}

/** The names of files, for whoever wants to know them, with the addresses they were taken from. */
function names(files: ListedFile[]): HTMLElement {
  const most = 200;
  return h(
    'details',
    null,
    h('summary', null, 'Show the files'),
    h(
      'ul',
      null,
      files.slice(0, most).map(({ path, origin }) => {
        const address = linkTo(origin);
        return h('li', null, theirs(path, null, 200), address && [', from ', address]);
      }),
      files.length > most && h('li', null, `and ${files.length - most} more`)
    )
  );
}

/** The files of which the maker says that a model made them, by the words of the IPTC. No word is no answer, so nothing is said then. */
function madeWith(files: ListedFile[], words: string[]) {
  const found = files.filter(({ digitalSourceType: word }) => word && words.includes(word));
  return found.length > 0 && [kindsOf(found), names(found)];
}

/** Whose single files are, when they aren't of those who made the work. Files with the same answer are together. */
function credits(app: App, { files, language }: Contents) {
  const groups = new Map<string, ListedFile[]>();
  for (const file of files) {
    const { creators, copyright, license, origin } = file;
    if (!creators && !copyright && !license && !origin) continue;
    const key = JSON.stringify([creators, copyright, license]);
    const group = groups.get(key);
    if (group) group.push(file);
    else groups.set(key, [file]);
  }
  const all = [...groups.values()];
  const most = 50;
  return (
    all.length > 0 && [
      h(
        'ul',
        null,
        all.slice(0, most).map((group) => {
          const { creators, copyright, license } = group[0]!;
          return h(
            'li',
            null,
            kindsOf(group),
            creators && h('span', null, ' by ', makersOf(creators, language)),
            copyright && h('div', null, theirs(copyright, language, 300)),
            license && h('div', null, 'License: ', licenseParts(app, license, language)),
            names(group)
          );
        }),
        all.length > most && h('li', null, `and ${all.length - most} more in ayr.json`)
      ),
    ]
  );
}

function statements(app: App, contents: Contents): HTMLElement {
  const {
    content,
    accessibility: access,
    display,
    requires = [],
    license,
    basedOn = [],
    files,
    language,
  } = contents;
  const rows: [string, (Node | string | null | false | undefined)[]][] = [
    ['For', [audienceOf(contents)]],
    [
      'Good to know',
      content.notes.length > 0 && [
        h(
          'ul',
          null,
          content.notes.map((note) => h('li', null, theirs(note, language)))
        ),
      ],
    ],
    ['Risks', [wordsOf(access.hazards)]],
    ['Can be used with', [display?.inputs?.length ? wordsOf(display.inputs) : NOT_STATED]],
    ['Controls', [wordsOf(access.controls, 'none of them is enough alone')]],
    ['Access', [wordsOf(access.features, 'no special features')]],
    ['About access', [access.summary && lines(access.summary, language)]],
    ['Sound', [soundOf(contents)]],
    ['How to', [display?.howTo && lines(display.howTo, language)]],
    ['Needs', [requires.length > 0 && wordsOf(requires)]],
    [
      'License',
      [
        // Without one, nobody may do anything with it that the law doesn't allow anyway (LIST-10).
        ...(license ? licenseParts(app, license, language) : [NOT_STATED]),
      ],
    ],
    ['Copyright', [contents.copyright && theirs(contents.copyright, language, 300)]],
    ['Single files', credits(app, contents)],
    ['Made with AI', madeWith(files, ['trainedAlgorithmicMedia'])],
    [
      'Partly made with AI',
      madeWith(files, ['compositeWithTrainedAlgorithmicMedia', 'compositeSynthetic']),
    ],
    [
      'Made from',
      basedOn.length > 0 && [
        h(
          'ul',
          null,
          basedOn.map(({ title, creators, license, homepage }) => {
            const address = linkTo(homepage);
            return h(
              'li',
              null,
              theirs(title, null, 200),
              ' by ',
              makersOf(creators, language),
              license && h('div', null, 'License: ', licenseParts(app, license, language)),
              address && h('div', null, address)
            );
          })
        ),
      ],
    ],
    [
      'Version',
      [
        theirs(contents.version, null, 60),
        contents.date && `, ${dayOf(contents.date)}`,
        contents.changes && h('div', null, lines(contents.changes, language)),
      ],
    ],
    ['Page', [linkTo(contents.homepage)]],
  ].map(([name, parts]) => [name, parts || []] as [string, (Node | string)[]]);
  return h(
    'section',
    { 'aria-labelledby': 'said' },
    h('h2', { id: 'said' }, 'What the maker says'),
    h('p', { class: 'small' }, 'The file says this. Nobody has checked it.'),
    h(
      'dl',
      null,
      rows
        .filter(([, parts]) => parts.some(Boolean))
        .map(([name, parts]) => h('div', null, h('dt', null, name), h('dd', null, parts)))
    )
  );
}

/** Which progress this work could go on with, and what there is of its own. */
async function progressOf(app: App, { contents, fingerprint }: Work) {
  const all = (await app.shelves?.list().catch(() => [])) ?? [];
  return {
    own: all.find((one) => one.fingerprint === fingerprint),
    others: all.filter((one) => one.id === contents.id && one.fingerprint !== fingerprint),
  };
}

/** Shows the page of a work. `said` is what has just happened there. */
export async function details(app: App, work: Work, said?: string): Promise<void> {
  const { contents, fingerprint } = work;
  const { title, description, language } = titleIn(contents, navigator.languages);
  // The language of everything else in the contents list
  const main = contents.language;
  const missing = missingFor(contents, app.shelves !== null);
  const [{ own, others }, kept] = await Promise.all([
    progressOf(app, work),
    app.records?.work(fingerprint).catch(() => undefined),
  ]);
  const again = (said: string) => details(app, work, said);
  // A question or a work that was here before is over.
  if (history.state) history.replaceState(null, '');
  const start = (way: Way) => () => begin(app, work, way);

  const previews = contents.previews ?? [];
  const chapters = contents.chapters ?? [];
  // It gets the focus, and that is what a screen reader reads out: a status that is there from the start says nothing.
  const told = said ? h('p', { class: 'message', tabindex: '-1' }, said) : null;
  const progress = progressPart(app, work, own, others, told, again);
  const motion = h('input', {
    type: 'checkbox',
    id: 'motion',
    'aria-describedby': 'motion-more',
    change: () => chooseMotion(motion.checked),
  });
  motion.checked = lessMotion();

  app.show(
    title,
    h('p', { class: 'top' }, h('a', { href: '#' }, 'Open another file')),
    h(
      'div',
      { class: 'work' },
      h('div', { class: 'cover' }, pictureOf(work.cover, contents.cover.alt.slice(0, 500), main)),
      h(
        'div',
        { class: 'intro' },
        h('h1', null, theirs(title, language, 200)),
        title !== contents.title && h('p', null, theirs(contents.title, main, 200)),
        h('p', { class: 'makers' }, makersOf(contents.creators, main)),
        h('p', null, lines(description, language)),
        missing.length > 0
          ? h(
              'div',
              { class: 'message', role: 'alert' },
              h(
                'p',
                null,
                `This work can’t start here. It needs what ${desktop ? 'this player' : 'this browser or this player'} doesn’t have:`
              ),
              h(
                'ul',
                null,
                missing.map((name) => h('li', null, theirs(nameOf(name), null, 100)))
              )
            )
          : h(
              'div',
              { class: 'row' },
              button(actionOf(contents), start(WHOLE), 'main', {
                id: 'start',
                'aria-describedby': 'way-out',
              }),
              previews.map((preview) =>
                button(
                  h('span', null, 'Try: ', theirs(preview.title, main, 120)),
                  start({ ...WHOLE, preview: preview.id }),
                  'plain',
                  {
                    'aria-describedby': `preview-${preview.id} way-out`,
                    'data-preview': preview.id,
                  }
                )
              )
            ),
        !missing.length && previews.map((preview) => aboutPreview(preview, main)),
        !missing.length && h('p', { class: 'small', id: 'way-out' }, WAY_OUT),
        h(
          'p',
          { class: 'check' },
          motion,
          h('label', { for: 'motion' }, 'Less motion in all works')
        ),
        h(
          'p',
          { class: 'small', id: 'motion-more' },
          `Some works only follow the setting of your ${desktop ? '' : 'browser or your '}system.`
        ),
        !closesTheNetwork() &&
          h(
            'p',
            { class: 'small' },
            'This browser can’t fully keep a work from the internet: it could send something to another computer.'
          )
      )
    ),
    !missing.length &&
      chapters.length > 0 &&
      h(
        'section',
        { 'aria-labelledby': 'chapters' },
        h('h2', { id: 'chapters' }, 'Chapters'),
        h(
          'ul',
          { class: 'chapters' },
          chapters.map((chapter) =>
            h(
              'li',
              null,
              button(
                theirs(chapter.title, main, 120),
                start({ ...WHOLE, chapter: chapter.id }),
                'plain',
                { 'data-chapter': chapter.id }
              )
            )
          )
        )
      ),
    progress,
    statements(app, contents),
    h(
      'section',
      { 'aria-labelledby': 'file-part' },
      h('h2', { id: 'file-part' }, 'The file'),
      h('p', { class: 'small' }, theirs(work.name, null, 120), `, ${sizeOf(work.size)}`),
      h(
        'div',
        { class: 'row' },
        button('Save as a web page', () => saveAsPage(app, work, title)),
        kept &&
          button('Save the .ayr file', async () =>
            saveAs(
              await app.reader.file(),
              work.name.endsWith('.ayr') ? work.name : `${work.name}.ayr`
            )
          ),
        kept && button('Remove from this device', () => forget(work, Boolean(own)))
      )
    )
  );
  // Instead of the title, whoever did something hears what became of it.
  told?.focus();
}

const aboutPreview = (preview: Preview, language: string) =>
  h(
    'p',
    { class: 'small', id: `preview-${preview.id}` },
    theirs(preview.title, language, 120),
    `: ${preview.mode === 'challenge' ? 'a challenge' : 'an excerpt'}, about ${lengthOf(preview)}.`,
    preview.objective && [' ', theirs(preview.objective, language, 200)],
    ' Nothing of it is kept.'
  );

function progressPart(
  app: App,
  work: Work,
  own: Kept | undefined,
  others: Kept[],
  told: HTMLElement | null,
  again: (said: string) => Promise<void>
) {
  const { shelves } = app;
  if (!shelves || (!own && !others.length)) return told;
  const { fingerprint } = work;
  return h(
    'section',
    { 'aria-labelledby': 'progress' },
    h('h2', { id: 'progress' }, 'Your progress'),
    told,
    own
      ? h('p', null, `There is progress of ${momentOf(own.savedAt)}.`)
      : h('p', null, 'There is none for this version yet.'),
    own &&
      h(
        'div',
        { class: 'row' },
        button('Save it as a file', () => saveProgress(shelves, own)),
        button('Delete it', async () => {
          const said = await deleteProgress(shelves, fingerprint);
          if (said) await again(said);
        })
      ),
    others.length > 0 && [
      h('h3', null, 'Of other files that say they are the same work'),
      h(
        'ul',
        { class: 'lines' },
        others.map((other, n) =>
          h(
            'li',
            { class: 'line' },
            h(
              'div',
              { id: `other-${n}` },
              h('span', null, 'Version ', theirs(other.version, null, 60)),
              h(
                'span',
                { class: 'small' },
                theirs(other.creators.join(', '), null, 120),
                `, ${momentOf(other.savedAt)}`
              )
            ),
            button(
              'Take it over',
              async () => {
                await askAbout(app, work, other, own);
                await shelves.copy(other.fingerprint, fingerprint, ownerOf(work));
                leaveMessage(
                  `This version has a copy of the progress of version ${other.version}.`
                );
                history.back();
              },
              'plain',
              { 'aria-describedby': `other-${n}` }
            )
          )
        )
      ),
    ]
  );
}

async function saveAsPage(app: App, work: Work, title: string) {
  const large = work.size > 100 * 2 ** 20;
  const pages = work.contents.files.filter(({ type }) => type === 'text/html').length > 1;
  const answer = await ask(
    'Save this work as a web page?',
    [
      h(
        'p',
        null,
        'You get one HTML file that opens in every browser, without a player. It is about a third larger than the .ayr file.'
      ),
      h(
        'p',
        null,
        'Such a page has no player around it. Nothing keeps the work in it apart from other pages, or from the internet. Progress may stay in the browser, and doesn’t come back here. Save only works that you trust.'
      ),
      pages &&
        h('p', null, 'This work has several pages. Some ways from one to the other may not work.'),
      large && h('p', null, 'It is a large one: many browsers will be slow with it, or give up.'),
    ],
    { yes: 'Save the page' }
  );
  if (answer !== 'yes') return;
  const status = h('p', { class: 'message', role: 'status' }, 'Making the page…');
  document.querySelector('#file-part')?.after(status);
  try {
    saveAs(await app.reader.page(), nameFor(title, '.html'));
    status.remove();
  } catch (error) {
    status.textContent = `The page couldn’t be made. ${(error as Error).message}`;
  }
}

/**
 * Shows a question of the player's own on the whole page, and is done with the answer. The way back, also the browser's own, leads
 * to the page of the work, and then there is no answer.
 */
function question<Answer extends string>(
  app: App,
  title: string,
  text: (Node | null | false)[],
  answers: Record<Answer, string>
): Promise<Answer> {
  if (!history.state?.asks) history.pushState({ asks: true }, '');
  const more = { 'aria-describedby': 'asks' };
  return new Promise((done) => {
    app.show(
      title,
      h(
        'div',
        { class: 'question' },
        h('h1', more, title),
        h('div', { id: 'asks' }, text),
        h(
          'div',
          { class: 'row' },
          (Object.entries(answers) as [Answer, string][]).map(([name, label]) =>
            button(label, () => done(name), 'plain', { 'data-answer': name, ...more })
          )
        ),
        h(
          'p',
          null,
          button('Back', () => history.back(), 'quiet')
        )
      )
    );
  });
}

/**
 * Asks whether this file gets a copy of the progress of another one, of which nobody knows who made it (ID-8, ID-11). Only when
 * the work `starts` after it, there is a “no” besides the way back.
 */
function askAbout(
  app: App,
  work: Work,
  other: Kept,
  own?: Kept,
  starts = false
): Promise<'yes' | 'no'> {
  const about = (head: string, { title, language, creators, version }: Owner, more?: string) =>
    h(
      'div',
      null,
      h('h2', null, head),
      h('p', null, h('strong', null, theirs(title, language, 200))),
      h('p', null, theirs(creators.join(', '), null, 300)),
      h('p', null, 'Version ', theirs(version, null, 60)),
      more && h('p', null, more)
    );
  return question(
    app,
    own ? 'Replace the progress of this file?' : 'Go on with your progress?',
    [
      h(
        'p',
        { 'data-asks': 'progress' },
        'There is progress of another file that says it is the same work.'
      ),
      h(
        'div',
        { class: 'both' },
        about('Your progress', other, `Last used on ${momentOf(other.savedAt)}`),
        about('This file', ownerOf(work), own && `Its own is of ${momentOf(own.savedAt)}`)
      ),
      compareVersions(other.version, work.contents.version) > 0 &&
        h(
          'p',
          { 'data-newer': true },
          'The progress is from a newer version than this file. This one may not understand it.'
        ),
      h(
        'p',
        null,
        'Nobody has checked whether both are by the same maker. If you go on, this file gets a copy, and the other one keeps its own.'
      ),
      own ? h('p', null, h('strong', null, 'What this file has of its own is gone then.')) : null,
    ],
    {
      yes: own ? 'Replace it with a copy' : 'Go on with a copy',
      ...(starts && { no: 'Start fresh' }),
    } as Record<'yes' | 'no', string>
  );
}

/** A start that the person has asked for already, on the page before this one. */
const NEXT = 'next';
export const startNext = (fingerprint: string, way: Partial<Way>) =>
  sessionStorage.setItem(NEXT, JSON.stringify({ fingerprint, way }));

/** Shows the page of a work that was opened just now, or starts it when that was the wish. */
export async function goOn(app: App, work: Work, said?: string): Promise<void> {
  const next = JSON.parse(sessionStorage.getItem(NEXT) ?? 'null');
  sessionStorage.removeItem(NEXT);
  if (next?.fingerprint !== work.fingerprint) return details(app, work, said);
  return begin(app, work, { ...WHOLE, ...next.way }, true);
}

/** `agreed`: the person has said yes to what is in it a moment ago, before a preview. */
async function begin(app: App, work: Work, way: Way, agreed = false): Promise<void> {
  const { contents, fingerprint } = work;
  // The browser may ask the person, so nothing waits for it (ID-14).
  void navigator.storage?.persist?.().catch(() => false);

  const mature = contents.content.audience === 'mature';
  const flashing = contents.accessibility.hazards.includes('flashing');
  if ((mature || flashing) && !agreed)
    await question(
      app,
      mature ? `This work is for adults${flashing ? ', and it flashes' : ''}` : 'This work flashes',
      [
        mature &&
          h(
            'p',
            { 'data-asks': 'mature' },
            'The maker says that this work is for adults (mature).'
          ),
        mature &&
          contents.content.notes.length > 0 &&
          h(
            'ul',
            null,
            contents.content.notes.map((note) => h('li', null, theirs(note, contents.language)))
          ),
        flashing &&
          h(
            'p',
            { 'data-asks': 'flashing' },
            'The maker says that this work flashes. That can cause a seizure in people with photosensitive epilepsy.'
          ),
      ],
      { yes: mature ? 'I am an adult, start it' : 'Start it' }
    );

  const { shelves } = app;
  if (!way.preview && shelves && !(await shelves.began(fingerprint))) {
    const [other] = (await progressOf(app, work)).others;
    if (other) {
      if ((await askAbout(app, work, other, undefined, true)) === 'yes')
        await shelves.copy(other.fingerprint, fingerprint, ownerOf(work));
      else await shelves.begin(fingerprint, ownerOf(work));
    }
  }
  await play(app, work, way);
}
