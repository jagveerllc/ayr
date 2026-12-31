// Makes one HTML page of a work, which plays without a player, also from a folder. Every browser opens such a page, and
// nothing keeps the work in it apart from the rest of the browser: whoever saves one is told so.
import type { AyrFile, Contents, License } from '@jagveerllc/ayrport-file';
import { parse } from 'es-module-lexer/minimal/js';

/** The script of the page, which the build puts in here. */
declare const PAGE_LOADER: string;

/** What the script of the page finds in it. */
export interface Saved {
  /** An address that nobody has. The files of the work are below it, for scripts that ask where they are. */
  base: string;
  entry: string;
  /** Name, type, size in the page, and whether it is compressed there. Their bytes follow each other in this order. */
  files: [path: string, type: string, size: number, packed: boolean][];
}

/** Bytes in one element of the page. Three bytes are four letters, so each can be read alone. */
const CHUNK = 3 * 2 ** 20;

/**
 * A page can't load a module by its name, because its files have no address. So every import names an address below `base`,
 * and the page has a list of what is there.
 */
export function moved(script: string, path: string, base: string): string {
  let imports;
  try {
    [imports] = parse(script);
  } catch {
    // Not a script that a browser would run.
    return script;
  }
  let [text, at] = ['', 0];
  const here = base + path.split('/').map(encodeURIComponent).join('/');
  for (const { n: name, s: from, e: to, d: kind } of imports) {
    let instead: string;
    if (kind === -2)
      instead = `(Object.assign(Object.create(import.meta), { url: ${JSON.stringify(here)} }))`;
    else if (kind > -1)
      instead = `(globalThis.ayrModule?.(${script.slice(from, to)}, ${JSON.stringify(here)}) ?? (${script.slice(from, to)}))`;
    else if (name && /^(\.{0,2}\/)/.test(name))
      instead = new URL(
        name.startsWith('/') ? `.${name}` : name,
        name.startsWith('/') ? base : here
      ).href;
    else continue;
    text += script.slice(at, from) + instead;
    at = to;
  }
  return text + script.slice(at);
}

/** The same for the scripts inside of a page. */
const movedInside = (page: string, path: string, base: string) =>
  page.replace(/(<script\b[^>]*>)([^]*?)(<\/script)/gi, (all, start, script, end) =>
    script.trim() && !/\btype\s*=\s*["']?(importmap|application|text\/plain)/i.test(start)
      ? start + moved(script, path, base) + end
      : all
  );

async function pack(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function base64(bytes: Uint8Array): string {
  let text = '';
  for (let at = 0; at < bytes.length; at += 2 ** 15)
    text += String.fromCharCode(...bytes.subarray(at, at + 2 ** 15));
  return btoa(text);
}

const escaped = (text: string) =>
  text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`).replaceAll('\0', '');

const licenseOf = (license: License | undefined) =>
  [license?.name, license?.spdx].filter(Boolean).join(', ');

/** Whose the work is, as the file says it, for whoever looks into the page. */
function rights({ copyright, license, basedOn = [] }: Contents): string {
  const said: [string, string | undefined][] = [
    ['copyright', copyright],
    ['license', licenseOf(license)],
    ...basedOn.map(({ title, creators, license, homepage }): [string, string] => [
      'based-on',
      [`${title} by ${creators.map(({ name }) => name).join(', ')}`, licenseOf(license), homepage]
        .filter(Boolean)
        .join('; '),
    ]),
  ];
  return said
    .filter(([, text]) => text)
    .map(([name, text]) => `<meta name="${name}" content="${escaped(text!)}">\n`)
    .join('');
}

/** The license of the script that this puts into the page. */
const NOTICE =
  '/* This script is a part of the Ayrport Player, https://github.com/jagveerllc/ayr. Copyright (c) 2026 Jagveer Technologies LLC. Licensed under the Apache License, Version 2.0, https://www.apache.org/licenses/LICENSE-2.0. The work in this page is not a part of it. */';

export async function pageFrom({ contents, fingerprint, read }: AyrFile): Promise<Blob> {
  const base = `https://work.invalid/${fingerprint.slice(0, 16)}/`;
  const files: Saved['files'] = [];
  const data: string[] = [];
  let rest = new Uint8Array();
  const write = (last: boolean) => {
    while (rest.length >= CHUNK || (last && rest.length)) {
      data.push(`<script type="text/plain" data-ayr>${base64(rest.subarray(0, CHUNK))}</script>\n`);
      rest = rest.slice(CHUNK);
    }
  };
  for (const { path, type } of contents.files) {
    let bytes = await read(path);
    const isPage = type === 'text/html';
    if (isPage || type === 'text/javascript') {
      const text = new TextDecoder().decode(bytes);
      bytes = new TextEncoder().encode((isPage ? movedInside : moved)(text, path, base));
    }
    const packed = /^text\/|json$|xml$|wasm$|octet-stream$/.test(type) ? await pack(bytes) : bytes;
    const smaller = packed.length < bytes.length;
    if (smaller) bytes = packed;
    files.push([path, type, bytes.length, smaller]);
    const joined = new Uint8Array(rest.length + bytes.length);
    joined.set(rest);
    joined.set(bytes, rest.length);
    rest = joined;
    write(false);
  }
  write(true);
  const saved: Saved = { base, entry: contents.entry, files };
  const json = JSON.stringify(saved).replaceAll('<', '\\u003c');
  const makers = contents.creators.map(({ name }) => name).join(', ');
  // The rules of the page are those of a work in a player, as far as a page can give them to itself.
  const policy =
    "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob: data:; style-src 'unsafe-inline' blob: data:; img-src blob: data:; media-src blob: data:; font-src blob: data:; connect-src blob: data:; worker-src blob: data:; frame-src blob:; form-action 'none'";
  return new Blob(
    [
      `<!doctype html>
<html lang="${escaped(contents.language)}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped(contents.title)}</title>
<meta name="author" content="${escaped(makers)}">
<meta name="description" content="${escaped(contents.description)}">
${rights(contents)}</head>
<body>
<p>${escaped(contents.title)}</p>
`,
      ...data,
      `<script>${NOTICE}\nconst AYR = ${json};\n${PAGE_LOADER.replaceAll('</script', '<\\/script')}</script>\n</body>\n</html>\n`,
    ],
    { type: 'text/html' }
  );
}
