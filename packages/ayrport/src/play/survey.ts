// Looks at the work's page from inside: what a person can read and press, and what gets in the way. The functions here
// run in the browser, inside the work but in a JavaScript world of their own, where the work can't change what they use.
// Each has all it needs in itself. What they answer comes from a stranger.

declare global {
  /** The controls that `find` found, for the other functions. Only in the world of these functions. */
  var controls: Element[];
  /** What an element is in. From a shadow tree it leads out to the element that has it. */
  var parentOf: (element: Element) => Element | null;
  /** Whether something is there and nobody sees it: cut away on purpose, or waiting beside the screen. */
  var isAway: (element: Element) => boolean;
}

export interface Control {
  name: string;
  /** What it is: `button`, `link`, `field`, `slider`, `choice`, or `other` for what only reacts to a pointer. */
  role: string;
  /** Left, top, width and height in CSS pixels. */
  box: [number, number, number, number];
  /** Why a person can't press it, or `null`. */
  blocked: string | null;
  /** A menu or a dialog is in front of it, so it isn't for now. */
  behind: boolean;
  small: boolean;
  /** It is the chosen one of several already, so pressing it again may change nothing. */
  chosen: boolean;
}

export interface Survey {
  /** Changes when something else is on the screen. */
  signature: string;
  page: string;
  text: string;
  controls: Control[];
  /** How many pixels the page is wider than the screen, and how far it still scrolls down. */
  wider: number;
  /** How many screens it is scrolled down. */
  above: number;
  below: number;
  drawing: boolean;
  media: { name: string; playing: boolean; at: number; seconds: number; failed: boolean }[];
  findings: { kind: string; what: string }[];
}

/** Finds every control that is there now, in the order of the page. Also what is only styled as one. */
export function find(): void {
  const wanted =
    'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=slider], ' +
    '[role=option], [role=checkbox], [role=radio], [role=switch], [role=tab], [role=menuitem], [contenteditable=true]';
  globalThis.parentOf = (element) =>
    element.parentElement ?? (element.getRootNode() as Partial<ShadowRoot>).host ?? null;
  globalThis.isAway = (element) => {
    const box = element.getBoundingClientRect();
    for (let around: Element | null = element; around; around = parentOf(around)) {
      if (around === document.body) return false;
      const style = getComputedStyle(around);
      if (/^(inset\((50|100)%|circle\(0)/.test(style.clipPath)) return true;
      const { left, top, right, bottom, width, height } = around.getBoundingClientRect();
      // The next page of a book or a gallery.
      if (
        width > innerWidth * 0.9 &&
        height > innerHeight / 2 &&
        (right <= 0 || left >= innerWidth)
      )
        return true;
      if (around === element || !/hidden|clip/.test(style.overflow)) continue;
      const whole = width > innerWidth * 0.9 && height > innerHeight * 0.9;
      const apart =
        box.right <= left || box.left >= right || box.bottom <= top || box.top >= bottom;
      if (width <= 2 || height <= 2 || (apart && !whole)) return true;
    }
    return false;
  };
  const found: Element[] = [];
  const visit = (root: ParentNode, pointed: boolean) => {
    for (const element of root.children) {
      if (element.hasAttribute('inert')) continue;
      const style = getComputedStyle(element);
      const pointer = style.cursor === 'pointer';
      const isControl = element.matches(wanted);
      if (isControl || (pointer && !pointed && !element.closest('label'))) {
        const { width, height } = element.getBoundingClientRect();
        const shown = element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
        const off = element.matches(':disabled, [aria-disabled=true]');
        if (
          shown &&
          width > 0 &&
          height > 0 &&
          style.pointerEvents !== 'none' &&
          !off &&
          !isAway(element)
        )
          found.push(element);
      }
      if (element.shadowRoot) visit(element.shadowRoot, pointed || pointer);
      visit(element, pointed || pointer || isControl);
    }
  };
  if (document.body) visit(document.body, false);
  globalThis.controls = found.slice(0, 300);
}

/** Brings a control onto the screen, and says where to press it. `null` when it is gone. */
export function placeOf(index: number): { x: number; y: number } | null {
  const element = globalThis.controls[index];
  if (!element?.isConnected) return null;
  const place = () => {
    const box = element.getBoundingClientRect();
    const left = Math.max(box.left, 0);
    const top = Math.max(box.top, 0);
    const right = Math.min(box.right, innerWidth);
    const bottom = Math.min(box.bottom, innerHeight);
    const seen = (Math.max(0, right - left) * Math.max(0, bottom - top)) / (box.width * box.height);
    return seen >= 0.5 ? { x: (left + right) / 2, y: (top + bottom) / 2 } : null;
  };
  const now = place();
  // A list that scrolls can hide what is inside the window.
  const top = now && (element.getRootNode() as Document).elementFromPoint(now.x, now.y);
  if (now && (!top || element.contains(top) || top.contains(element))) return now;
  element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  return place() ?? now;
}

/** Takes the next option of a list, as a person does in the list that the browser opens. */
export function chooseNext(index: number): void {
  const list = globalThis.controls[index];
  if (!(list instanceof HTMLSelectElement) || list.options.length < 2) return;
  list.selectedIndex = (list.selectedIndex + 1) % list.options.length;
  for (const event of ['input', 'change']) list.dispatchEvent(new Event(event, { bubbles: true }));
}

/** Goes near the end of what is playing. */
export function skipMedia(): void {
  for (const media of document.querySelectorAll<HTMLMediaElement>('audio, video'))
    if (!media.paused && !media.loop && media.duration - media.currentTime > 3)
      media.currentTime = media.duration - 1.5;
}

/** What is on the screen, with the controls that `find` found. */
export function survey(): Survey {
  const { controls } = globalThis;
  const root = document.scrollingElement ?? document.documentElement;
  const line = (text: string | null | undefined, most = 80) =>
    (text ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
  /** The words of a label without those of what is in it, such as the options of a list. */
  const wordsOf = (label: Element, field: Element) =>
    [...label.childNodes].map((node) => (node.contains(field) ? '' : node.textContent)).join(' ');
  const nameOf = (element: Element): string => {
    const labels = (element.getAttribute('aria-labelledby') ?? '')
      .split(/\s+/)
      .map((id) => id && document.getElementById(id)?.textContent)
      .join(' ');
    const field = element as HTMLInputElement;
    return (
      line(labels) ||
      line(element.getAttribute('aria-label')) ||
      line([...(field.labels ?? [])].map((label) => wordsOf(label, element)).join(' ')) ||
      (element.matches('select') ? '' : line((element as HTMLElement).innerText)) ||
      line([...element.querySelectorAll('img')].map((image) => image.alt).join(' ')) ||
      line(element.querySelector('svg title')?.textContent) ||
      line(element.getAttribute('title')) ||
      line(field.placeholder) ||
      (/^(button|submit)$/.test(field.type) ? line(field.value) : '')
    );
  };
  const describe = (element: Element | null) =>
    element
      ? `${element.localName}${element.id && `#${element.id}`}${[...element.classList].map((name) => `.${name}`).join('')}`.slice(
          0,
          80
        )
      : 'nothing';
  const roleOf = (element: Element) => {
    const role = element.getAttribute('role');
    const type = (element as HTMLInputElement).type;
    if (role === 'slider' || type === 'range') return 'slider';
    if (role === 'link' || element.matches('a[href]')) return 'link';
    if (element.matches('select') || role === 'option' || /^(checkbox|radio)$/.test(type))
      return 'choice';
    if (element.matches('textarea, [contenteditable=true]')) return 'field';
    if (element.matches('input') && !/^(button|submit|image|reset)$/.test(type)) return 'field';
    return role || element.matches('button, summary, input') ? 'button' : 'other';
  };
  const scrolls = (style: CSSStyleDeclaration, name: 'overflowX' | 'overflowY') =>
    /auto|scroll/.test(style[name]);
  const isFixed = (name: 'overflowX' | 'overflowY') =>
    [document.documentElement, document.body].some((element) =>
      /hidden|clip/.test(getComputedStyle(element)[name])
    );
  const fixedPage = isFixed('overflowY');
  /** Whether something around an element scrolls: `null` when it stays where it is on the screen. */
  const inScroller = (element: Element): boolean | null => {
    for (let around: Element | null = element; around; around = parentOf(around)) {
      if (around === document.body || around === document.documentElement) return false;
      const style = getComputedStyle(around);
      if (style.position === 'fixed') return null;
      if (around === element) continue;
      if (scrolls(style, 'overflowY') && around.scrollHeight > around.clientHeight) return true;
      if (scrolls(style, 'overflowX') && around.scrollWidth > around.clientWidth) return true;
    }
    return false;
  };
  /** Whether a person can scroll to an element that isn't on the screen. */
  const canScrollTo = (element: Element, box: DOMRect) => {
    const inside = inScroller(element);
    if (inside !== false) return inside === true;
    const right = box.right + scrollX;
    const bottom = box.bottom + scrollY;
    return !fixedPage && right > 0 && bottom > 0 && box.top + scrollY < root.scrollHeight;
  };
  const topAt = (x: number, y: number) => {
    let top = document.elementFromPoint(x, y);
    while (top?.shadowRoot) {
      const inner = top.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === top) break;
      top = inner;
    }
    return top;
  };
  const isAround = (outer: Node, inner: Node | null) => {
    for (let node = inner; node; node = node.parentNode ?? (node as ShadowRoot).host ?? null)
      if (node === outer) return true;
    return false;
  };
  const onScreen = (box: DOMRect) => {
    const width = Math.min(box.right, innerWidth) - Math.max(box.left, 0);
    const height = Math.min(box.bottom, innerHeight) - Math.max(box.top, 0);
    return width > 0 && height > 0 ? (width * height) / (box.width * box.height) : 0;
  };

  /** How much of an element shows in the box around it that scrolls. The rest is only a scroll away. */
  const insideScroller = (element: Element, box: DOMRect) => {
    let [top, bottom, left, right] = [box.top, box.bottom, box.left, box.right];
    for (let around: Element | null = element; around; around = around.parentElement) {
      if (around === document.body || around === document.documentElement) break;
      const style = getComputedStyle(around);
      if (style.position === 'fixed') break;
      if (around === element) continue;
      if (!scrolls(style, 'overflowY') && !scrolls(style, 'overflowX')) continue;
      const edge = around.getBoundingClientRect();
      top = Math.max(top, edge.top);
      bottom = Math.min(bottom, edge.bottom);
      left = Math.max(left, edge.left);
      right = Math.min(right, edge.right);
    }
    const area = box.width * box.height;
    return area ? (Math.max(0, bottom - top) * Math.max(0, right - left)) / area : 0;
  };

  /** Whether something is a layer over the page with controls of its own, such as a menu or a dialog. */
  const isLayer = (top: Element, below: Element) => {
    let layer = top;
    for (let around: Element | null = top; around; around = parentOf(around)) {
      if (isAround(around, below)) break;
      if (around.matches('dialog, [role=dialog], [role=alertdialog], [aria-modal=true]'))
        return true;
      layer = around;
    }
    return (
      onScreen(layer.getBoundingClientRect()) * layer.clientWidth * layer.clientHeight >
        (innerWidth * innerHeight) / 2 && controls.some((control) => isAround(layer, control))
    );
  };

  const listed = controls.map((element): Control => {
    const box = element.getBoundingClientRect();
    const role = roleOf(element);
    let blocked: string | null = null;
    let behind = false;
    const seen = Math.min(onScreen(box), insideScroller(element, box));
    if (seen < 0.5 && !canScrollTo(element, box))
      blocked = seen ? 'most of it is outside the screen' : 'it is outside the screen';
    else if (seen >= 0.5) {
      const x = (Math.max(box.left, 0) + Math.min(box.right, innerWidth)) / 2;
      const y = (Math.max(box.top, 0) + Math.min(box.bottom, innerHeight)) / 2;
      const top = topAt(x, y);
      const labels = [...((element as HTMLInputElement).labels ?? [])];
      if (
        top &&
        !isAround(element, top) &&
        !isAround(top, element) &&
        !labels.some((label) => isAround(label, top)) &&
        !(behind = isLayer(top, element))
      )
        blocked = `${describe(top)} is on top of it`;
    }
    const inText = role === 'link' && getComputedStyle(element).display === 'inline';
    return {
      name: nameOf(element) || describe(element),
      role,
      box: [box.left, box.top, box.width, box.height].map(Math.round) as Control['box'],
      blocked,
      behind,
      small: !inText && Math.min(box.width, box.height) < 24,
      chosen: element.matches(
        '[aria-pressed=true], [aria-selected=true], [aria-current]:not([aria-current=false])'
      ),
    };
  });

  const findings: Survey['findings'] = [];
  const add = (kind: string, what: string) => {
    if (findings.filter((finding) => finding.kind === kind).length < 5)
      findings.push({ kind, what });
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const checked = new Set<Element>();
  for (let count = 0; walker.nextNode() && count < 5000; count++) {
    const element = walker.currentNode.parentElement;
    const text = line(walker.currentNode.textContent, 60);
    if (
      !element ||
      !text ||
      checked.has(element) ||
      element.matches('script, style, noscript, template')
    )
      continue;
    checked.add(element);
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if (isAway(element)) continue;
    const style = getComputedStyle(element);
    const range = document.createRange();
    range.selectNodeContents(element);
    const box = range.getBoundingClientRect();
    // Words for screen readers only are often kept in a box of one pixel.
    const own = element.getBoundingClientRect();
    if (box.width < 2 || own.width < 2 || own.height < 2) continue;
    const size = parseFloat(style.fontSize);
    // A size of 0 hides the words on purpose.
    if (size > 0 && size < 11) add('tiny', `"${text}" has ${style.fontSize}`);
    if (
      /hidden|clip/.test(style.overflow) &&
      (element.scrollWidth > element.clientWidth + 2 ||
        element.scrollHeight > element.clientHeight + 4) &&
      element.clientWidth > 0
    )
      add('cut', `"${text}"`);
    const beside = box.left < -2 || box.right > innerWidth + 2;
    if (beside && !inScroller(element)) add('outside', `"${text}"`);
  }
  for (const image of document.images) {
    if (image.complete && !image.naturalWidth && image.currentSrc)
      add('broken', line(image.getAttribute('src')));
    if (!image.hasAttribute('alt') && image.checkVisibility())
      add('alt', line(image.getAttribute('src')));
  }
  for (const { name, role } of listed) if (role === 'other') add('pointer', name);

  const text = (document.body?.innerText ?? '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const pictures = [...document.images]
    .filter((image) => image.checkVisibility())
    .map((image) => image.currentSrc);
  const parts = [location.pathname, location.hash, text, listed.map(({ name }) => name), pictures];
  let hash = 0;
  for (const character of JSON.stringify(parts))
    hash = (Math.imul(hash, 31) + character.codePointAt(0)!) | 0;
  return {
    signature: (hash >>> 0).toString(36),
    page: decodeURIComponent(location.pathname.slice(1)) + location.search + location.hash,
    text: text.slice(0, 4000),
    controls: listed,
    wider: isFixed('overflowX') ? 0 : Math.max(0, root.scrollWidth - innerWidth),
    above: Math.round((10 * scrollY) / innerHeight) / 10,
    below: fixedPage ? 0 : Math.max(0, Math.round(root.scrollHeight - innerHeight - scrollY)),
    drawing: [...document.querySelectorAll('canvas')].some(
      (canvas) => canvas.clientWidth * canvas.clientHeight > (innerWidth * innerHeight) / 4
    ),
    media: [...document.querySelectorAll('audio, video')].map((element) => {
      const media = element as HTMLMediaElement;
      return {
        name: line(media.currentSrc.replace(/^https?:\/\/[^/]*\//, '')),
        playing: !media.paused && !media.ended && !media.loop,
        at: media.currentTime,
        seconds: Number.isFinite(media.duration) ? media.duration : 0,
        failed: media.error !== null,
      };
    }),
    findings,
  };
}

/** What the page has used until now that nobody sees. Runs once, at the end: it touches the canvases. */
export function traces() {
  const isWebgl2 = (canvas: HTMLCanvasElement) => {
    try {
      // A canvas has one kind of drawing for good. This is its first when it had none, and `null` when it has another.
      return canvas.getContext('2d') === null && canvas.getContext('webgl2') !== null;
    } catch {
      return false;
    }
  };
  let stored: string[] = [];
  try {
    stored = Object.keys(localStorage);
  } catch {
    // The page has no storage.
  }
  return {
    webgl2: [...document.querySelectorAll('canvas')].some(isWebgl2),
    stored: stored.slice(0, 5).map((name) => name.slice(0, 40)),
    fetched: performance
      .getEntriesByType('resource')
      .map(({ name }) => name)
      .filter((name) => name.startsWith(`${location.origin}/`))
      .map((name) => decodeURIComponent(new URL(name).pathname.slice(1))),
  };
}
