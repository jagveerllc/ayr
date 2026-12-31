// The one place on the page where people get the player as an app: on a phone, on its home screen, and on a computer as a file to
// install. A page that runs as an app already has none of it.
import { GUIDE, desktop, downloads, isApple } from './desktop.js';
import { ask, button, h, icon } from './view.js';

declare const SIGNED: boolean;

/** Chrome and others give a page their own question, once the person has been here for a while. */
interface Offer extends Event {
  prompt(): Promise<unknown>;
}

/** What the person said about it: `later`, or `done` when it is installed. */
const SAID = 'install';
const says = () => localStorage.getItem(SAID);

const isPhone = isApple || /Android/.test(navigator.userAgent);
const isApp = () =>
  Boolean(desktop) ||
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true;

let offer: Offer | null = null;
const installed: (() => void)[] = [];
if (isPhone) {
  addEventListener('beforeinstallprompt', (event) => {
    // The page has a button for it, so the browser needs no bar of its own.
    event.preventDefault();
    offer = event as Offer;
    // It is only asked where the player isn't installed, or not any more.
    if (says() === 'done') localStorage.removeItem(SAID);
  });
  addEventListener('appinstalled', () => {
    localStorage.setItem(SAID, 'done');
    for (const tell of installed.splice(0)) tell();
  });
}

const steps = (): HTMLElement =>
  h(
    'ol',
    { class: 'steps' },
    (isApple
      ? [
          [
            'Tap ',
            icon('share'),
            ' Share. It is in the bar of your browser, or in the menu of that bar.',
          ],
          ['Scroll down, and tap “Add to Home Screen”.'],
          ['When it shows “Open as Web App”, leave that on. Then tap “Add”.'],
        ]
      : [
          [
            'Open the menu of your browser. In Chrome it is the three dots ',
            icon('more'),
            ' at the top.',
          ],
          ['Tap “Add to Home screen”. Some browsers call it “Install”.'],
          ['Tap “Install” or “Add”.'],
        ]
    ).map((step) => h('li', null, step))
  );

async function put() {
  const question = offer;
  // Each one can be asked once.
  offer = null;
  if (question) return question.prompt();
  await ask(
    'Put the player on your home screen',
    [
      steps(),
      isApple &&
        h(
          'p',
          { class: 'small' },
          'The app begins empty. What is in this browser now stays here, and progress comes with you when you save it as a file and open that file in the app.'
        ),
    ],
    {}
  );
}

interface Way {
  title: string;
  text: string;
  actions: Node[];
  more?: Node[];
}

const onPhones = (): Way => ({
  title: 'Put the player on your home screen',
  text: 'It opens like an app, also without a network. Works and progress that you keep in it are safer from being deleted.',
  actions: [button('Add to home screen', put)],
});

const guide = (text: string) => h('a', { href: GUIDE, rel: 'noopener' }, text);

/** What a system says about an app without a signature, and how a person opens it. The words are those of the system. */
const WARNINGS = {
  Mac: {
    says: 'Until it is there, your Mac says that Apple could not verify the app. That means that Apple hasn’t checked it, and not that something is wrong with it.',
    steps: [
      'Open the file that you downloaded, and drag the player into “Applications”.',
      'Open the player there. Your Mac says “Not Opened”. Choose “Done”, and not “Move to Trash”.',
      'Open System Settings, then “Privacy & Security”, and go down to “Security”. Choose “Open Anyway” beside the name of the player. The button is there for about an hour.',
      'Choose “Open Anyway” once more, and confirm it with the password of an administrator of this Mac. From then on it opens like every app, until you get a newer version.',
    ],
    but: 'If your Mac says that the app is damaged or would harm your computer, don’t open it, and get the file again.',
  },
  Windows: {
    says: 'Until it is there, Windows says that it doesn’t recognize the app. That means that Windows doesn’t know it yet, and not that something is wrong with it.',
    steps: [
      'Open the file that you downloaded. If your browser asks first whether you want to keep it, keep it.',
      'Windows says “Windows protected your PC”. Choose “More info”. It names the file, and an unknown publisher.',
      'Choose “Run anyway”.',
    ],
    but: 'Where Smart App Control is on, Windows can block the app without such a button. Leave it on, and use the player in your browser until the signature is there.',
  },
};

/** What people have to know as long as Apple and Microsoft haven’t signed the app. */
function unsigned(system: keyof typeof WARNINGS | 'Linux'): Node[] {
  if (system === 'Linux')
    return [
      h(
        'p',
        { class: 'small' },
        'The files for Mac and Windows have no signature yet. ',
        guide('What that means')
      ),
    ];
  const { says, steps, but } = WARNINGS[system];
  return [
    h(
      'p',
      null,
      h('strong', null, 'The signature is still pending. '),
      says,
      ' You can safely download it here without one: the file comes straight from the releases of this project on GitHub, where everybody can see the code and how it was built.'
    ),
    h(
      'details',
      null,
      h('summary', null, `How to open it on ${system === 'Mac' ? 'a Mac' : system}`),
      h(
        'ol',
        { class: 'steps' },
        steps.map((step) => h('li', null, step))
      ),
      h('p', null, but),
      h('p', null, 'Do this only with a file that you got from here. ', guide('How to check it'))
    ),
  ];
}

function onComputers(): Way | null {
  const files = downloads();
  if (!files) return null;
  // Whoever got it needs this no more, and finds it at the end.
  const get = () => localStorage.setItem(SAID, 'later');
  return {
    title: 'Get the player as an app',
    text: 'It opens .ayr files with a double click, and no work can reach the internet in it. What you keep in this browser stays here: progress comes with you as a file.',
    actions: files.here.map(({ label, address }) =>
      h('a', { class: 'button', href: address, click: get }, `Download for ${label}`)
    ),
    more: [
      ...(SIGNED ? [] : unsigned(files.system)),
      h(
        'p',
        { class: 'small others' },
        'Also for ',
        files.others.flatMap(({ label, address }, n) => [
          n ? ', ' : null,
          h('a', { href: address, click: get }, label),
        ])
      ),
    ],
  };
}

/**
 * What the page says about it, or `null`. It is `first` on the page until the person says “Not now”, and near the end from then
 * on. `again` shows the page anew.
 */
export function install(place: 'first' | 'last', again: () => void): HTMLElement | null {
  if (isApp()) return null;
  const said = says();
  if (said === 'done' || (place === 'last') !== (said === 'later')) return null;
  const way = isPhone ? onPhones() : onComputers();
  if (!way) return null;
  const picture = () => h('img', { src: '/icon.svg', alt: '', width: '48', height: '48' });
  const section = h(
    'section',
    { class: 'install', 'aria-labelledby': 'install' },
    h('div', null, picture(), h('h2', { id: 'install' }, way.title)),
    h('p', null, way.text),
    h(
      'div',
      { class: 'row' },
      way.actions,
      place === 'first' &&
        button(
          'Not now',
          () => {
            localStorage.setItem(SAID, 'later');
            again();
          },
          'quiet'
        )
    ),
    way.more
  );
  installed.push(() => {
    // The button that had the focus is gone. A screen reader reads out what gets it next.
    const said = h('p', { tabindex: '-1' }, 'The player is on your home screen.');
    section.replaceChildren(h('div', null, picture(), said));
    said.focus();
  });
  return section;
}
