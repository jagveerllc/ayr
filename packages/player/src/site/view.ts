// Small helpers to build the page. Texts of a file only ever become text (SEC-13).

type Child = Node | string | null | undefined | false;
type Given = Record<string, string | boolean | null | undefined | ((event: Event) => void)>;

/** Makes an element. A function is a listener for the event of that name, and `true` is an attribute without a value. */
export function h<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  given: Given | null,
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[Tag] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(given ?? {}))
    if (typeof value === 'function') element.addEventListener(name, value);
    else if (value === true) element.setAttribute(name, '');
    else if (value !== null && value !== undefined && value !== false)
      element.setAttribute(name, value);
  for (const child of children.flat())
    if (child !== null && child !== undefined && child !== false) element.append(child);
  return element;
}

/** What says the language of a text, so that it is read out with the right voice. A work without words, `zxx`, says nothing about it. */
export const inLanguage = (language?: string | null) =>
  language && language !== 'zxx' ? { lang: language } : {};

/**
 * A text that a stranger wrote. It keeps its own direction, says its language, and has a length that a page can take. What
 * `ayr.json` says is in the main language of the work. Only of names and of other works nobody knows it: that is `null`.
 */
export function theirs(text: string, language: string | null, most = 2000): HTMLElement {
  const signs = [...text.slice(0, most * 4)];
  return h(
    'bdi',
    { class: 'theirs', ...inLanguage(language) },
    signs.length > most ? `${signs.slice(0, most).join('')}…` : text
  );
}

/** A longer text of a stranger. It keeps its lines, but not a hundred empty ones. */
export function lines(text: string, language: string | null): HTMLElement {
  const element = theirs(text.trim().replace(/\s*\n\s*\n\s*/g, '\n\n'), language);
  element.classList.add('written');
  return element;
}

const PATHS = {
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6L6 18',
  pause: 'M8 5v14M16 5v14',
  play: 'M8 5l11 7-11 7z',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  silent: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  file: 'M7 3h7l4 4v14H7zM14 3v4h4',
  share: 'M12 15V3M8 6.5l4-4 4 4M8 10H5.5v11h13V10H16',
  more: 'M12 4.5v1M12 11.5v1M12 18.5v1',
};

export function icon(name: keyof typeof PATHS): SVGSVGElement {
  const space = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(space, 'svg');
  for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', 'aria-hidden': 'true' }))
    svg.setAttribute(key, value);
  const path = document.createElementNS(space, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}

export const button = (
  label: Child | Child[],
  click: () => unknown,
  kind: 'main' | 'plain' | 'quiet' = 'plain',
  more: Given = {}
) => h('button', { type: 'button', class: kind, click: () => void click(), ...more }, label);

/**
 * Asks in a dialog of the page. The answer is the name of the button, or `null` when the person closed it. When something can
 * be gone for good after it, `careful` begins at the button that changes nothing. Without answers, it only says something.
 */
export function ask<Answer extends string>(
  title: string,
  text: Child[],
  answers: Partial<Record<Answer, string>>,
  careful = false
): Promise<Answer | null> {
  return new Promise((done) => {
    const dialog = h('dialog', { 'aria-labelledby': 'asked', 'aria-describedby': 'asked-more' });
    dialog.append(
      h('h2', { id: 'asked' }, title),
      h('div', { id: 'asked-more' }, text),
      h(
        'div',
        { class: 'row' },
        (Object.entries(answers) as [Answer, string][]).map(([name, label]) =>
          button(label, () => dialog.close(name))
        ),
        Object.keys(answers).length
          ? button('Cancel', () => dialog.close(''), 'quiet', { autofocus: careful })
          : button('Close', () => dialog.close(''))
      )
    );
    dialog.addEventListener('close', () => {
      dialog.remove();
      done((dialog.returnValue || null) as Answer | null);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** Lets the person save something as a file. */
export function saveAs(blob: Blob, name: string) {
  const address = URL.createObjectURL(blob);
  const link = h('a', { href: address, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

/** A name for a file, made of a title. */
export const nameFor = (title: string, end: string) =>
  `${
    title
      .normalize('NFC')
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .toLowerCase() || 'work'
  }${end}`;
