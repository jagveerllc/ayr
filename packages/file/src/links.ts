// What a page, a style sheet or a module loads by itself, as far as its text shows it. What else a script asks for only shows when
// it runs.

import { isObject, member } from './contents.js';

export interface Links {
  /** The addresses as they stand there, from the folder of the file or from the `<base>` of the page. */
  addresses: string[];
  /** The `href` of a `<base>`. */
  base: string;
  /** The scripts that are in the page itself, without its data. */
  scripts: string[];
}

/** The attributes with an address, by the names of the elements. */
const LOADS: Record<string, string[]> = {
  audio: ['src'],
  body: ['background'],
  embed: ['src'],
  feimage: ['href', 'xlink:href'],
  frame: ['src'],
  iframe: ['src'],
  image: ['href', 'xlink:href', 'src'],
  img: ['src', 'srcset'],
  input: ['src'],
  link: ['href', 'imagesrcset'],
  object: ['data'],
  script: ['src', 'href', 'xlink:href'],
  source: ['src', 'srcset'],
  table: ['background'],
  td: ['background'],
  th: ['background'],
  track: ['src'],
  use: ['href', 'xlink:href'],
  video: ['src', 'poster'],
};
/** Other links are for people and for search engines. */
const LINKS =
  /(^|\s)(stylesheet|icon|apple-touch-icon|(module)?preload|prefetch|preconnect|dns-prefetch)(\s|$)/i;
/** Elements whose content is text up to their end. A player has scripts, so what is there for others isn't loaded. */
const TEXT = /^(script|style|textarea|title|iframe|noscript|noembed|noframes|xmp)$/;
/** The types of a script that runs. With another one it is data. */
const RUNS = /^(module|(text|application)\/(x-)?(java|ecma)script)?$/i;

/** `isInside` is for a page in an attribute of another. One in that isn't read, or a page could be made that takes very long. */
export function linksOfPage(html: string, isInside = false): Links {
  const links: Links = { addresses: [], base: '', scripts: [] };
  const add = (addresses: Iterable<string>) => {
    for (const address of addresses) links.addresses.push(address);
  };
  let hasBase = false;
  for (const { name, attributes, text } of elements(html)) {
    add(linksOfStyle(attributes.get('style') ?? ''));
    if (name === 'style') add(linksOfStyle(text));
    if (name === 'base' && attributes.has('href') && !hasBase) {
      links.base = attributes.get('href')!;
      hasBase = true;
    }
    if (name === 'script') {
      const type = attributes.get('type')?.trim() ?? '';
      if (type.toLowerCase() === 'importmap') add(linksOfMap(text));
      if (!RUNS.test(type) || attributes.has('nomodule')) continue;
      if (!attributes.has('src')) {
        links.scripts.push(text);
        add(linksOfScript(text));
      }
    }
    if (name === 'link' && !LINKS.test(attributes.get('rel') ?? '')) continue;
    if (name === 'iframe' && attributes.get('srcdoc')) {
      if (isInside) continue;
      const { addresses, scripts } = linksOfPage(attributes.get('srcdoc')!, true);
      add(addresses);
      for (const script of scripts) links.scripts.push(script);
      continue;
    }
    for (const attribute of LOADS[name] ?? []) {
      const value = attributes.get(attribute)?.trim();
      if (value) add(attribute.endsWith('srcset') ? addressesOf(value) : [value]);
    }
  }
  return links;
}

/** The addresses in a `srcset`. Each can have a width behind it, and commas of its own. */
function* addressesOf(srcset: string): Generator<string> {
  const next = /[\s,]*([^\s,]\S*)/y;
  for (let found; (found = next.exec(srcset));) {
    const address = found[1]!;
    let end = address.length;
    while (address[end - 1] === ',') end--;
    yield address.slice(0, end);
    if (end < address.length) continue;
    const comma = srcset.indexOf(',', next.lastIndex);
    if (comma < 0) return;
    next.lastIndex = comma;
  }
}

/**
 * Comments and texts are in there too, so that nothing inside of them is taken for an address, and escaped quotes in names, which
 * begin no text. A text without an end is taken in pieces, because an expression can only repeat something so often.
 */
const STYLE =
  /\\[^]|\/\*[^]*?(?:\*\/|$)|@namespace[^;]*|(?:\burl\(\s*|@import\s*|\bimage-set\(\s*)(?:"([^"\n]*)"|'([^'\n]*)')|\burl\(\s*([^\s"')]+)|"(?:[^"\\\n]|\\[^]){0,99999}"?|'(?:[^'\\\n]|\\[^]){0,99999}'?/gi;

export function* linksOfStyle(css: string): Generator<string> {
  for (const [, double, single, bare] of css.matchAll(STYLE)) {
    const address = double ?? single ?? bare;
    if (address !== undefined) yield address;
  }
}

/** Comments at the start of a line are in there too, because they often show how to load something. */
const IMPORT =
  /^[ \t]*(?:\/\/.*|\/\*[^]*?(?:\*\/|(?![^])))|\b(?:from\s*|import(?:Scripts)?\s*(?:\(\s*(?:\/\*[^*]*\*\/\s*)?)?)(["'`])((?:https?:)?\/\/[^"'`\s]+)\1/gm;

/** What a script imports from the internet. Its other imports can be names that only a tool knows. */
export function* linksOfScript(script: string): Generator<string> {
  for (const [, , address] of script.matchAll(IMPORT)) if (address) yield address;
}

function* linksOfMap(text: string): Generator<string> {
  let map: unknown;
  try {
    map = JSON.parse(text);
  } catch {
    return;
  }
  const scopes = member(map, 'scopes');
  for (const names of [member(map, 'imports'), ...(isObject(scopes) ? Object.values(scopes) : [])])
    for (const address of isObject(names) ? Object.values(names) : [])
      // One that ends with "/" stands for a folder, so there is no file with this name to look for.
      if (
        typeof address === 'string' &&
        (!address.endsWith('/') || /^(https?:)?\/\//i.test(address))
      )
        yield address;
}

interface Element {
  name: string;
  attributes: Map<string, string>;
  text: string;
}

/**
 * The elements of a page one after the other, as a browser reads them, also when something is wrong. It only goes forward, so a
 * strange page doesn't take longer than another.
 */
function* elements(html: string): Generator<Element> {
  const start = /<(?:(!--)|(\/svg(?=[\s/>]))|[!?/]|([a-z][^\s/>]*))/gi;
  const comment = /-?>|[^]*?--!?>/y;
  const attribute =
    /[\s/]*(?:(>)|(=[^\s/>=]*|[^\s/>=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|["'][^]*|(?=>)|([^\s>"'][^\s>]*)))?)/y;
  // Only there an element without content can end itself with "/>".
  let inSvg = false;
  for (let found; (found = start.exec(html));) {
    if (found[1]) {
      comment.lastIndex = start.lastIndex;
      if (!comment.test(html)) return;
      start.lastIndex = comment.lastIndex;
      continue;
    }
    if (found[2]) inSvg = false;
    if (!found[3]) {
      const end = html.indexOf('>', start.lastIndex);
      if (end < 0) return;
      start.lastIndex = end;
      continue;
    }
    const name = found[3].toLowerCase();
    const attributes = new Map<string, string>();
    attribute.lastIndex = start.lastIndex;
    let isClosed = false;
    for (;;) {
      const next = attribute.exec(html);
      if (!next) return;
      const [, end, key, double, single, bare] = next;
      if (end) {
        isClosed = inSvg && next[0].endsWith('/>');
        break;
      }
      const is = key!.toLowerCase();
      if (!attributes.has(is)) attributes.set(is, decode(double ?? single ?? bare ?? ''));
    }
    let at = attribute.lastIndex;
    let text = '';
    if (name === 'svg') inSvg = true;
    if (TEXT.test(name) && !isClosed) {
      const end = new RegExp(`</${name}(?=[\\s/>])`, 'gi');
      end.lastIndex = at;
      const to = end.exec(html)?.index ?? html.length;
      text = html.slice(at, to);
      at = to;
    }
    start.lastIndex = at;
    yield { name, attributes, text };
  }
}

const NAMES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
/** The characters that a program writes in another way in an address. */
const decode = (text: string) =>
  text.replace(
    /&(?:#(?:x([\da-f]{1,6})|(\d{1,7}));?|(amp|quot|apos|lt|gt);)/gi,
    (all, hex?: string, decimal?: string, name?: string) => {
      if (name) return NAMES[name.toLowerCase()]!;
      const code = hex ? parseInt(hex, 16) : Number(decimal);
      return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    }
  );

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
  if (/\$\{|\{\{|\\|&[a-z]\w*;/i.test(address)) return null;
  const root = 'https://work.invalid/';
  let url: URL;
  try {
    const page = new URL(from.split('/').map(encodeURIComponent).join('/'), root);
    url = new URL(address, new URL(base, page));
  } catch {
    return null;
  }
  if (!/^(https?|wss?):$/.test(url.protocol)) return null;
  if (url.origin + '/' !== root) return { url: url.href };
  try {
    return { name: decodeURIComponent(url.pathname.slice(1)) };
  } catch {
    return null;
  }
}
