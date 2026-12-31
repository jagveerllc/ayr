// What a work is, before anything of it runs (RUN-1): all of it is what the maker says. From here it starts, as a whole, at a
// chapter or as a preview.
import { type Contents, type Preview, compareVersions } from '@jagveerllc/ayrport-file';
import type { Kept } from '../messages/index.js';
import { type App, deleteProgress, forget, ownerOf, pictureOf, saveProgress, sure } from './app.js';
import { missingFor } from './missing.js';
import { play } from './play.js';
import type { Opened } from './reader.js';
import { ask, button, h, nameFor, saveAs, theirs } from './view.js';
import {
  NOT_STATED,
  actionOf,
  audienceOf,
  dayOf,
  lengthOf,
  licenseOf,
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
/** What the person chose for all works, or what the system says. */
export const lessMotion = (): boolean =>
  (localStorage.getItem(LESS_MOTION) ??
    String(matchMedia('(prefers-reduced-motion: reduce)').matches)) === 'true';

/** Only Chromium has the header that closes every way out (SEC-4). */
function closesTheNetwork(): boolean {
  const { userAgentData } = navigator as {
    userAgentData?: { brands: { brand: string; version: string }[] };
  };
  const chromium = userAgentData?.brands.find(({ brand }) => brand === 'Chromium');
  return Number(chromium?.version ?? 0) >= 152;
}

const makersOf = (creators: Contents['creators']) =>
  creators.flatMap(({ name, role }, n) => [
    n > 0 && ', ',
    theirs(name, null, 100),
    role && h('span', { class: 'small' }, ' (', theirs(role, null, 60), ')'),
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

function statements(contents: Contents): HTMLElement {
  const {
    content,
    accessibility: access,
    display,
    requires = [],
    license,
    basedOn = [],
  } = contents;
  const rows: [string, (Node | string | null | false | undefined)[]][] = [
    ['For', [audienceOf(contents)]],
    [
      'Good to know',
      content.notes.length > 0 &&
        content.notes.flatMap((note, n) => [n > 0 && ' · ', theirs(note)]),
    ],
    ['Risks', [wordsOf(access.hazards)]],
    ['Can be used with', [display?.inputs?.length ? wordsOf(display.inputs) : NOT_STATED]],
    ['Controls', [wordsOf(access.controls)]],
    ['Access', [wordsOf(access.features)]],
    ['About access', [access.summary && theirs(access.summary)]],
    ['Sound', [soundOf(contents)]],
    ['How to', [display?.howTo && theirs(display.howTo)]],
    ['Needs', [requires.length > 0 && wordsOf(requires)]],
    [
      'License',
      [
        // Without one, nobody may do anything with it that the law doesn't allow anyway (LIST-10).
        licenseOf(license) ? theirs(licenseOf(license), null, 200) : NOT_STATED,
      ],
    ],
    ['Copyright', [contents.copyright && theirs(contents.copyright, null, 300)]],
    [
      'Made from',
      basedOn.length > 0 &&
        basedOn.flatMap(({ title, creators }, n) => [
          n > 0 && ' · ',
          theirs(title, null, 200),
          ' by ',
          ...makersOf(creators),
        ]),
    ],
    [
      'Version',
      [
        theirs(contents.version, null, 60),
        contents.date && `, ${dayOf(contents.date)}`,
        contents.changes && h('span', null, ': ', theirs(contents.changes)),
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

export async function details(app: App, work: Work): Promise<void> {
  const { contents, fingerprint } = work;
  const { title, description, language } = titleIn(contents, navigator.languages);
  const missing = missingFor(contents, app.shelves !== null);
  const [{ own, others }, kept] = await Promise.all([
    progressOf(app, work),
    app.records?.work(fingerprint).catch(() => undefined),
  ]);
  const again = () => details(app, work);
  const start = (way: Way) => () => begin(app, work, way);

  const previews = contents.previews ?? [];
  const chapters = contents.chapters ?? [];
  const progress = progressPart(app, work, own, others, again);
  const motion = h('input', {
    type: 'checkbox',
    id: 'motion',
    change: () => localStorage.setItem(LESS_MOTION, String(motion.checked)),
  });
  motion.checked = lessMotion();

  app.show(
    title,
    h('p', { class: 'top' }, h('a', { href: '#' }, 'Open another file')),
    h(
      'div',
      { class: 'work' },
      h('div', { class: 'cover' }, pictureOf(work.cover, contents.cover.alt.slice(0, 500))),
      h(
        'div',
        { class: 'intro' },
        h('h1', null, theirs(title, language, 200)),
        title !== contents.title && h('p', null, theirs(contents.title, contents.language, 200)),
        h('p', { class: 'makers' }, makersOf(contents.creators)),
        h('p', null, theirs(description, language)),
        missing.length > 0
          ? h(
              'div',
              { class: 'message', role: 'alert' },
              h(
                'p',
                null,
                'This work can’t start here. It needs what this browser or this player doesn’t have:'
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
              button(actionOf(contents), start(WHOLE), 'main', { id: 'start' }),
              previews.map((preview) =>
                button(
                  ['Try: ', theirs(preview.title, null, 120)],
                  start({ ...WHOLE, preview: preview.id }),
                  'plain',
                  {
                    'aria-describedby': `preview-${preview.id}`,
                    'data-preview': preview.id,
                  }
                )
              )
            ),
        !missing.length && previews.map((preview) => aboutPreview(preview)),
        h('p', { class: 'check' }, motion, h('label', { for: 'motion' }, 'Less motion')),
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
                theirs(chapter.title, null, 120),
                start({ ...WHOLE, chapter: chapter.id }),
                'plain',
                { 'data-chapter': chapter.id }
              )
            )
          )
        )
      ),
    progress,
    statements(contents),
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
}

const aboutPreview = (preview: Preview) =>
  h(
    'p',
    { class: 'small', id: `preview-${preview.id}` },
    theirs(preview.title, null, 120),
    `: ${preview.mode === 'challenge' ? 'a challenge' : 'an excerpt'}, about ${lengthOf(preview)}.`,
    preview.objective && [' ', theirs(preview.objective, null, 200)],
    ' Nothing of it is kept.'
  );

function progressPart(
  app: App,
  work: Work,
  own: Kept | undefined,
  others: Kept[],
  again: () => Promise<void>
) {
  const { shelves } = app;
  if (!shelves || (!own && !others.length)) return null;
  const { fingerprint } = work;
  return h(
    'section',
    { 'aria-labelledby': 'progress' },
    h('h2', { id: 'progress' }, 'Your progress'),
    own
      ? h('p', null, `There is progress of ${dayOf(own.savedAt)}.`)
      : h('p', null, 'There is none for this version yet.'),
    h(
      'div',
      { class: 'row' },
      own && button('Save it as a file', () => saveProgress(shelves, fingerprint, own)),
      own &&
        button('Delete it', async () => {
          if (await deleteProgress(shelves, fingerprint)) await again();
        }),
      others.map((other) =>
        button(`Take over that of version ${other.version}`, async () => {
          const yes =
            !own ||
            (await sure(
              'Replace the progress of this version?',
              `Version ${other.version} keeps its own. What there is for this version is gone then.`,
              'Replace it'
            ));
          if (!yes) return;
          await shelves.copy(other.fingerprint, fingerprint, ownerOf(work));
          await again();
        })
      )
    )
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

/** Shows a question of the player's own on the whole page, and is done with the answer. `null` means back. */
function question<Answer extends string>(
  app: App,
  title: string,
  text: (Node | null | false)[],
  answers: Record<Answer, string>
): Promise<Answer | null> {
  return new Promise((done) => {
    app.show(
      title,
      h(
        'div',
        { class: 'question' },
        h('h1', null, title),
        ...text,
        h(
          'div',
          { class: 'row' },
          (Object.entries(answers) as [Answer, string][]).map(([name, label]) =>
            button(label, () => done(name), 'plain', { 'data-answer': name })
          )
        ),
        h(
          'p',
          null,
          button('Back', () => done(null), 'quiet')
        )
      )
    );
  });
}

async function begin(app: App, work: Work, way: Way): Promise<void> {
  const { contents, fingerprint } = work;
  const back = () => details(app, work);
  // The browser may ask the person, so nothing waits for it (ID-14).
  void navigator.storage?.persist?.().catch(() => false);

  const mature = contents.content.audience === 'mature';
  const flashing = contents.accessibility.hazards.includes('flashing');
  if (mature || flashing) {
    const answer = await question(
      app,
      'Before it starts',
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
            contents.content.notes.map((note) => h('li', null, theirs(note)))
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
    if (!answer) return back();
  }

  const { shelves } = app;
  if (!way.preview && shelves && !(await shelves.began(fingerprint))) {
    const [other] = (await progressOf(app, work)).others;
    if (other) {
      const newer = compareVersions(other.version, contents.version) > 0;
      const about = (
        head: string,
        { title, language, creators, version }: Omit<Kept, 'id' | 'savedAt' | 'fingerprint'>,
        more?: string
      ) =>
        h(
          'div',
          null,
          h('h2', null, head),
          h('p', null, h('strong', null, theirs(title, language, 200))),
          h('p', null, theirs(creators.join(', '), null, 300)),
          h('p', null, 'Version ', theirs(version, null, 60)),
          more && h('p', null, more)
        );
      const answer = await question(
        app,
        'Go on with your progress?',
        [
          h(
            'p',
            { 'data-asks': 'progress' },
            'There is progress of another file that says it is the same work.'
          ),
          h(
            'div',
            { class: 'both' },
            about('Your progress', other, `Last used on ${dayOf(other.savedAt)}`),
            about('This file', ownerOf(work))
          ),
          newer &&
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
        ],
        { yes: 'Go on with a copy', no: 'Start fresh' }
      );
      if (!answer) return back();
      if (answer === 'yes') await shelves.copy(other.fingerprint, fingerprint, ownerOf(work));
      else await shelves.begin(fingerprint, ownerOf(work));
    }
  }
  await play(app, work, way);
}
