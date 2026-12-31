// The script of a page that was made of a work. It makes an address for each file and brings the page of the work there,
// with everything that asks for a file by its name going to those addresses.
import type { Saved } from './save-page.js';

declare const AYR: Saved;

/** What a worker of the work needs of it. It runs there alone, so it uses nothing of this file. */
function inWorker(base: string, urls: Record<string, string>) {
  const scope = self as unknown as { importScripts(...addresses: string[]): void };
  const local = (address: unknown) => {
    try {
      const { href } = new URL(String(address), base);
      return href.startsWith(base)
        ? (urls[decodeURIComponent(href.slice(base.length).replace(/[?#].*/, ''))] ?? href)
        : String(address);
    } catch {
      return String(address);
    }
  };
  const ask = self.fetch;
  self.fetch = (what, more) =>
    ask(typeof what === 'string' || what instanceof URL ? local(what) : what, more);
  const open = XMLHttpRequest.prototype.open as (...given: unknown[]) => void;
  XMLHttpRequest.prototype.open = function (
    this: XMLHttpRequest,
    method: string,
    address: unknown,
    ...more: unknown[]
  ) {
    return open.call(this, method, local(address), ...more);
  } as typeof XMLHttpRequest.prototype.open;
  const load = scope.importScripts;
  if (load) scope.importScripts = (...addresses) => load.apply(self, addresses.map(local));
}

async function begin() {
  const { base, entry, files } = AYR;
  const root = new URL(base);
  const here = new URL('.', location.href);
  /** The page of the work that is there. */
  let page = '';

  const letters = [...document.querySelectorAll('script[data-ayr]')];
  const all = new Blob(
    letters.map(({ textContent }) =>
      Uint8Array.from(atob(textContent), (sign) => sign.charCodeAt(0))
    )
  );
  const blobs = new Map<string, Blob>();
  const texts = new Map<string, string>();
  let at = 0;
  for (const [path, type, size, packed] of files) {
    const part = all.slice(at, (at += size));
    const stream = packed && part.stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const bytes = await (stream ? new Response(stream) : part).arrayBuffer();
    blobs.set(path, new Blob([bytes], { type }));
    if (/^text\/(html|css|javascript)$/.test(type))
      texts.set(path, new TextDecoder().decode(bytes));
  }

  /** The name of the file that an address means, or `null`. */
  const pathOf = (address: string, from = page): string | null => {
    if (!address || /^(#|(data|blob|about|javascript|mailto):)/i.test(address)) return null;
    try {
      const url = new URL(address, base + from);
      let path = '';
      if (url.href.startsWith(base)) path = url.pathname.slice(root.pathname.length);
      else if (url.origin === root.origin) path = url.pathname.slice(1);
      // A script that asked the browser where the page is.
      else if (url.href.startsWith(here.href)) path = url.pathname.slice(here.pathname.length);
      const name = decodeURIComponent(path);
      return blobs.has(name) ? name : null;
    } catch {
      return null;
    }
  };
  const addressOf = (path: string) => base + path.split('/').map(encodeURIComponent).join('/');

  const urls = new Map<string, string>();
  const names = new Map<string, string>();
  const urlOf = (path: string): string => {
    let url = urls.get(path);
    if (!url) {
      url = URL.createObjectURL(blobs.get(path)!);
      urls.set(path, url);
      names.set(url, addressOf(path));
    }
    return url;
  };
  const local = (address: string, from?: string) => {
    const path = pathOf(address, from);
    return path === null ? address : urlOf(path);
  };

  // Styles name pictures, fonts and other styles, which come first.
  const css = (text: string, from?: string) =>
    text
      .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (_, _sign, url) => `url("${local(url, from)}")`)
      .replace(/@import\s+(['"])([^'"]+)\1/g, (_, _sign, url) => `@import "${local(url, from)}"`);
  const waiting = new Set(files.filter(([, type]) => type === 'text/css').map(([path]) => path));
  const style = (path: string) => {
    if (!waiting.delete(path)) return;
    const text = texts.get(path)!;
    for (const [, , name] of text.matchAll(/@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]+)\1/g)) {
      const other = pathOf(name!, path);
      if (other) style(other);
    }
    blobs.set(path, new Blob([css(text, path)], { type: 'text/css' }));
  };
  for (const path of [...waiting]) style(path);

  const scriptUrl = (text: string) =>
    URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
  /** A module for a place without a list of addresses, with the ones that it imports. */
  const module = (path: string, way: string[] = []): string => {
    let text = texts.get(path) ?? '';
    for (const address of new Set(text.match(/(?<=["'])https:\/\/work\.invalid\/[^"']+/g))) {
      const other = pathOf(address);
      if (other && texts.has(other) && ![...way, path].includes(other))
        text = text
          .replaceAll(`"${address}"`, `"${module(other, [...way, path])}"`)
          .replaceAll(`'${address}'`, `'${module(other, [...way, path])}'`);
    }
    return scriptUrl(text);
  };

  // What scripts ask for by its name
  const ask = window.fetch;
  window.fetch = (what, more) => {
    if (typeof what === 'string' || what instanceof URL) return ask(local(String(what)), more);
    const path = pathOf(what.url);
    return ask(path === null ? what : urlOf(path), more);
  };
  const open = XMLHttpRequest.prototype.open as (...given: unknown[]) => void;
  XMLHttpRequest.prototype.open = function (
    this: XMLHttpRequest,
    method: string,
    address: unknown,
    ...more: unknown[]
  ) {
    return open.call(this, method, local(String(address)), ...more);
  } as typeof XMLHttpRequest.prototype.open;
  Object.assign(window, {
    ayrModule: (address: unknown, from: string) => {
      const path = pathOf(String(address), from.slice(base.length));
      return path === null ? address : urlOf(path);
    },
  });
  const PlainWorker = window.Worker;
  window.Worker = class extends PlainWorker {
    constructor(address: string | URL, options: WorkerOptions = {}) {
      const path = pathOf(String(address));
      const every = () => Object.fromEntries(files.map(([name]) => [name, urlOf(name)]));
      const start = () => `(${inWorker})(${JSON.stringify(base)}, ${JSON.stringify(every())});\n`;
      super(
        path === null
          ? address
          : options.type === 'module'
            ? scriptUrl(`import "${scriptUrl(start())}";\nimport "${module(path)}";`)
            : scriptUrl(`${start()}importScripts(${JSON.stringify(urlOf(path))});`),
        options
      );
    }
  };
  if (window.AudioWorklet) {
    const add = AudioWorklet.prototype.addModule;
    AudioWorklet.prototype.addModule = function (address, options) {
      const path = pathOf(String(address));
      // In a page from a folder, it takes no address of a Blob.
      const code =
        path !== null &&
        `data:text/javascript;base64,${btoa(unescape(encodeURIComponent(texts.get(path) ?? '')))}`;
      return add.call(this, code || address, options);
    };
  }

  // What the page asks for by its name
  const list = (text: string) =>
    text.replace(/(^|,)(\s*)([^\s,]+)/g, (_, comma, space, url) => comma + space + local(url));
  const RIGHT: Record<string, (value: string) => string> = {
    src: (value) => local(value),
    href: (value) => local(value),
    poster: (value) => local(value),
    'xlink:href': (value) => local(value),
    srcset: list,
    style: (value) => (value.includes('url(') ? css(value) : value),
  };
  const isLink = (element: Element) => /^(a|area)$/i.test(element.localName);
  const set = Element.prototype.setAttribute;
  const correct = (element: Element) => {
    for (const [name, right] of Object.entries(RIGHT)) {
      const value = element.getAttribute(name);
      if (value === null || isLink(element)) continue;
      const next = right(value);
      if (next !== value) set.call(element, name, next);
    }
  };
  Element.prototype.setAttribute = function (name, value) {
    const right = !isLink(this) && RIGHT[name.toLowerCase()];
    return set.call(this, name, right ? right(String(value)) : value);
  };
  // Texts that become elements have right addresses before the browser asks for anything.
  const inner = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML')!;
  const correctIn = (place: Element | null, text: unknown) => {
    const html = String(text);
    if (!(place instanceof HTMLElement) || !/\b(src|srcset|href|poster|style)\s*=/i.test(html))
      return html;
    const template = document.createElement('template');
    inner.set!.call(template, html);
    template.content.querySelectorAll('*').forEach(correct);
    return inner.get!.call(template) as string;
  };
  Object.defineProperty(Element.prototype, 'innerHTML', {
    ...inner,
    set(html) {
      inner.set!.call(this, this.localName === 'template' ? html : correctIn(this, html ?? ''));
    },
  });
  const insert = Element.prototype.insertAdjacentHTML;
  Element.prototype.insertAdjacentHTML = function (where, html) {
    insert.call(this, where, correctIn(this, html));
  };
  for (const [kind, name] of [
    [HTMLImageElement, 'src'],
    [HTMLMediaElement, 'src'],
    [HTMLSourceElement, 'src'],
    [HTMLTrackElement, 'src'],
    [HTMLScriptElement, 'src'],
    [HTMLLinkElement, 'href'],
  ] as const) {
    const own = Object.getOwnPropertyDescriptor(kind.prototype, name)!;
    Object.defineProperty(kind.prototype, name, {
      ...own,
      // A script that asks where it came from hears an address that others can be found from.
      get() {
        const value = own.get!.call(this) as string;
        return names.get(value) ?? value;
      },
      set(value) {
        own.set!.call(this, local(String(value)));
      },
    });
  }
  const PlainAudio = window.Audio;
  window.Audio = new Proxy(PlainAudio, {
    construct: (kind, [src]) => new kind(src === undefined ? undefined : local(String(src))),
  });
  const PlainFont = window.FontFace;
  window.FontFace = new Proxy(PlainFont, {
    construct: (kind, [family, source, more]) =>
      new kind(family, typeof source === 'string' ? css(source) : source, more),
  });

  const show = (path: string) => {
    page = path;
    const next = new DOMParser().parseFromString(texts.get(path)!, 'text/html');
    next.querySelectorAll('*').forEach(correct);
    for (const element of next.querySelectorAll('style'))
      element.textContent = css(element.textContent);
    const map = document.createElement('script');
    map.type = 'importmap';
    const own = next.querySelector('script[type="importmap"]');
    const imports: Record<string, string> = own ? JSON.parse(own.textContent).imports : {};
    for (const name of Object.keys(imports)) imports[name] = local(imports[name]!);
    own?.remove();
    for (const [name, type] of files)
      if (/javascript$|json$|css$/.test(type)) imports[addressOf(name)] = urlOf(name);
    map.textContent = JSON.stringify({ imports });
    next.head.prepend(map);
    // This keeps the window, so all of the above stays.
    document.open();
    document.write(`<!doctype html>${next.documentElement.outerHTML}`);
    document.close();
    new MutationObserver((changes) => {
      for (const { type, target, addedNodes } of changes) {
        if (type === 'attributes') correct(target as Element);
        for (const node of addedNodes)
          if (node instanceof Element) [node, ...node.querySelectorAll('*')].forEach(correct);
      }
    }).observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: Object.keys(RIGHT),
    });
    document.addEventListener('click', (event) => {
      const link = (event.target as Element | null)?.closest?.('a[href]');
      const other = link && pathOf(link.getAttribute('href')!);
      if (!other || event.defaultPrevented || !texts.has(other)) return;
      event.preventDefault();
      show(other);
    });
  };

  const query = entry.slice(entry.search(/[?#]|$/));
  try {
    if (query) history.replaceState(null, '', query);
  } catch {
    // A page from a folder can't change its address.
  }
  show(entry.slice(0, entry.length - query.length));
}

begin().catch((error) => {
  document.body.textContent = `This work can’t start here: ${(error as Error).message}`;
});
