// What a page or a style sheet loads by itself, as far as its text shows it. What a script asks for only shows when it runs.

export interface Links {
  /** The addresses as they stand there, from the folder of the file or from the `<base>` of the page. */
  addresses: string[];
  /** The `href` of a `<base>`. */
  base: string;
  /** The scripts that are in the page itself. */
  scripts: string[];
}

/** The attributes with an address, by the names of the elements. */
const LOADS: Record<string, string[]> = {
  audio: ['src'],
  embed: ['src'],
  iframe: ['src'],
  image: ['href', 'xlink:href'],
  img: ['src', 'srcset'],
  input: ['src'],
  link: ['href', 'imagesrcset'],
  object: ['data'],
  script: ['src'],
  source: ['src', 'srcset'],
  track: ['src'],
  use: ['href', 'xlink:href'],
  video: ['src', 'poster'],
};
/** Other links are for people and for search engines. */
const LINKS =
  /(^|\s)(stylesheet|icon|apple-touch-icon|(module)?preload|prefetch|preconnect|dns-prefetch|manifest)(\s|$)/i;
/** Elements whose content is text up to their end. */
const TEXT = ['script', 'style', 'textarea', 'title'];

export function linksOfPage(html: string): Links {
  const links: Links = { addresses: [], base: '', scripts: [] };
  const add = (addresses: string[]) => {
    for (const address of addresses) links.addresses.push(address);
  };
  for (const { name, attributes, text } of elements(html)) {
    add(linksOfStyle(attributes.get('style') ?? ''));
    if (name === 'style') add(linksOfStyle(text));
    if (name === 'script' && !attributes.has('src')) links.scripts.push(text);
    if (name === 'base') links.base ||= attributes.get('href') ?? '';
    if (name === 'link' && !LINKS.test(attributes.get('rel') ?? '')) continue;
    for (const attribute of LOADS[name] ?? []) {
      const value = attributes.get(attribute)?.trim();
      if (!value) continue;
      if (!attribute.endsWith('srcset')) add([value]);
      // Each address in there can have a width behind it. One with the picture in it has commas of its own.
      else if (!value.includes('data:'))
        add(value.split(',').map((one) => one.trim().split(/\s/, 1)[0]!));
    }
  }
  return links;
}

export function linksOfStyle(css: string): string[] {
  const text = css.replace(/\/\*[^]*?(\*\/|$)/g, ' ').replace(/@namespace[^;]*/gi, '');
  const found = text.matchAll(
    /(?:\burl\(\s*|@import\s+)(?:"([^"\n]*)"|'([^'\n]*)')|\burl\(\s*([^\s"')]+)/gi
  );
  return [...found].map(([, double, single, bare]) => double ?? single ?? bare!);
}

interface Element {
  name: string;
  attributes: Map<string, string>;
  text: string;
}

/** The elements of a page one after the other. It only goes forward, so a strange page doesn't take longer than another. */
function* elements(html: string): Generator<Element> {
  const start = /<(?:!--|([a-z][^\s/>]*))/gi;
  const attribute =
    /[\s/]*(?:(>)|([^\s/>=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"'][^\s>]*)))?)/y;
  for (let found; (found = start.exec(html));) {
    if (!found[1]) {
      const end = html.indexOf('-->', start.lastIndex);
      if (end < 0) return;
      start.lastIndex = end;
      continue;
    }
    const name = found[1].toLowerCase();
    const attributes = new Map<string, string>();
    attribute.lastIndex = start.lastIndex;
    for (;;) {
      const next = attribute.exec(html);
      if (!next) return;
      const [, end, key, double, single, bare] = next;
      if (end) break;
      const is = key!.toLowerCase();
      if (!attributes.has(is)) attributes.set(is, decode(double ?? single ?? bare ?? ''));
    }
    let at = attribute.lastIndex;
    let text = '';
    if (TEXT.includes(name)) {
      const end = new RegExp(`</${name}`, 'gi');
      end.lastIndex = at;
      const to = end.exec(html)?.index ?? html.length;
      text = html.slice(at, to);
      at = to;
    }
    start.lastIndex = at;
    yield { name, attributes, text };
  }
}

const NAMES: Record<string, string> = {
  amp: '&',
  quot: '"',
  apos: "'",
  '#39': "'",
  lt: '<',
  gt: '>',
};
/** The few characters that a program writes with a name in an address. */
const decode = (text: string) =>
  text.replace(/&(amp|quot|apos|#39|lt|gt);/g, (_, name: string) => NAMES[name]!);

/** Whether a script asks for something and stops the page until the answer is there (RUN-24). In a worker it may. */
export const isWaiting = (script: string): boolean =>
  /\.open\(\s*["'`](?:GET|HEAD|POST)["'`]\s*,(?:[^;()]|\([^()]*\)){0,300}?,\s*(?:false|!1)\s*[,)]/.test(
    script
  ) && !/importScripts|WorkerGlobalScope/.test(script);

/** Where an address leads from a file of the work: to a name in it, or to `null` for what is in the page itself. */
export function target(
  address: string,
  from: string,
  base = ''
): { name?: string; url?: string } | null {
  // Something that a script fills in, or an address that only a browser can read.
  if (/\$\{|\{\{|\\/.test(address)) return null;
  const root = 'https://work.invalid/';
  let url: URL;
  try {
    const page = new URL(from.split('/').map(encodeURIComponent).join('/'), root);
    url = new URL(address, new URL(base, page));
  } catch {
    return null;
  }
  if (!/^(https?|wss?):$/.test(url.protocol)) return null;
  if (url.origin + '/' !== root) return { url: address };
  try {
    return { name: decodeURIComponent(url.pathname.slice(1)) };
  } catch {
    return null;
  }
}
