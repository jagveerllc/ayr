// What a file is by its name and by its first bytes, and how large a picture is.

const TYPES: Record<string, string> = {
  html: 'text/html',
  htm: 'text/html',
  js: 'text/javascript',
  mjs: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  map: 'application/json',
  xml: 'application/xml',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  vtt: 'text/vtt',
  wasm: 'application/wasm',
  pdf: 'application/pdf',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  m4a: 'audio/mp4',
  weba: 'audio/webm',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  gltf: 'model/gltf+json',
  glb: 'model/gltf-binary',
};

/** The media type for the end of a name, and `application/octet-stream` for one that nobody knows. */
export const typeOfName = (name: string): string =>
  TYPES[/\.([^./]+)$/.exec(name)?.[1]?.toLowerCase() ?? ''] ?? 'application/octet-stream';

const ascii = (bytes: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...bytes.subarray(from, to));

/** The kinds of files that say in their first bytes what they are, with the types that fit. The first is the usual one. */
const KINDS: [name: string, types: string[], is: (bytes: Uint8Array) => boolean][] = [
  ['a PNG picture', ['image/png', 'image/apng'], (b) => ascii(b, 0, 8) === '\x89PNG\r\n\x1a\n'],
  ['a JPEG picture', ['image/jpeg'], (b) => ascii(b, 0, 3) === '\xff\xd8\xff'],
  ['a GIF picture', ['image/gif'], (b) => /^GIF8[79]a$/.test(ascii(b, 0, 6))],
  ['a WebP picture', ['image/webp'], (b) => /^RIFF[^]{4}WEBP$/.test(ascii(b, 0, 12))],
  ['an AVIF picture', ['image/avif'], (b) => /^ftypavi[fs]$/.test(ascii(b, 4, 12))],
  [
    'a WAV recording',
    ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave'],
    (b) => /^RIFF[^]{4}WAVE$/.test(ascii(b, 0, 12)),
  ],
  ['an Ogg file', ['audio/ogg', 'video/ogg', 'application/ogg'], (b) => ascii(b, 0, 4) === 'OggS'],
  ['a WebM file', ['video/webm', 'audio/webm'], (b) => ascii(b, 0, 4) === '\x1a\x45\xdf\xa3'],
  [
    'an MP4 file',
    ['video/mp4', 'audio/mp4'],
    (b) => /^ftyp(?!avi[fs])(mp4|iso|M4|avc|dash|MSNV)/.test(ascii(b, 4, 12)),
  ],
  // Without a tag, an MP3 begins with the eleven bits of a frame, and that isn't enough to know one.
  ['an MP3 recording', ['audio/mpeg', 'audio/mp3'], (b) => ascii(b, 0, 3) === 'ID3'],
  ['a WOFF2 font', ['font/woff2'], (b) => ascii(b, 0, 4) === 'wOF2'],
  ['a WOFF font', ['font/woff'], (b) => ascii(b, 0, 4) === 'wOFF'],
  ['WebAssembly', ['application/wasm'], (b) => ascii(b, 0, 4) === '\0asm'],
  ['a PDF', ['application/pdf', 'text/pdf'], (b) => ascii(b, 0, 5) === '%PDF-'],
];

/** The usual type for a file, by its first bytes. */
export const kindOf = (bytes: Uint8Array): string | undefined =>
  KINDS.find(([, , is]) => is(bytes))?.[1][0];

/** What is wrong with the type of a file, by its first bytes (LIST-12). */
export function typeProblem(type: string, bytes: Uint8Array): string | null {
  if (!bytes.length) return null;
  const kind = KINDS.find(([, , is]) => is(bytes));
  if (kind && !kind[1].includes(type)) return `It is ${kind[0]}, and its type says ${type}.`;
  const said = KINDS.find(([, types]) => types.includes(type));
  const frame = bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0;
  if (!kind && said && !(type === 'audio/mpeg' && frame))
    return `Its type says ${type}, and it isn't ${said[0]}.`;
  if (/^(application|text)\/(x-)?(java|ecma|live)script$/.test(type) && type !== 'text/javascript')
    return 'The type of a script has to be text/javascript.';
  return null;
}

/** The type for the name of a file. Only for a WebM its bytes matter: without a picture it is a recording. */
export function typeOf(name: string, bytes: Uint8Array = new Uint8Array()): string {
  const type = typeOfName(name);
  if (type !== 'video/webm') return type;
  const start = ascii(bytes, 0, Math.min(bytes.length, 8192));
  return /A_(OPUS|VORBIS)/.test(start) && !/V_(VP|AV)/.test(start) ? 'audio/webm' : type;
}

export const isPicture = (type: string): boolean => type.startsWith('image/');
/** Types whose content has to be in UTF-8 (LIST-12). */
export const isText = (type: string): boolean =>
  /^text\/|^application\/(json|xml)$|\+(json|xml)$/.test(type);
/** Types whose content is compressed already (ZIP-4). Sounds and films are stored in any case (ZIP-3). */
export const isCompressed = (type: string): boolean =>
  /^image\/(png|apng|jpeg|gif|webp|avif)$|^font\/woff2?$|^application\/(zip|gzip|x-7z-compressed)$/.test(
    type
  );
export const isStored = (type: string): boolean => /^(audio|video)\//.test(type);
/** What every player shows and plays (RUN-16), for types of pictures, sounds and films. */
export const isCommon = (type: string): boolean =>
  /^image\/(png|jpeg|gif|webp|svg\+xml)$|^audio\/(mpeg|wav|webm)$|^video\/webm$/.test(type);

interface Size {
  width: number;
  height: number;
  moves: boolean;
}

/** A picture that a player can show outside of the work, with its size in pixels. */
export interface Picture extends Size {
  type: 'image/png' | 'image/jpeg' | 'image/webp';
}

/**
 * What a PNG, JPEG or WebP is by its first bytes, whatever its name and type say, or `null` when it is something else. It
 * reads the headers alone, so nothing is unpacked before somebody has looked at the size (SEC-15).
 */
export function pictureOf(bytes: Uint8Array): Picture | null {
  const type = kindOf(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let size: Size | null = null;
  try {
    if (type === 'image/png') size = sizeOfPng(view, bytes);
    else if (type === 'image/jpeg') size = sizeOfJpeg(view);
    else if (type === 'image/webp') size = sizeOfWebp(view, bytes);
  } catch (cause) {
    // It ends in the middle of a header.
    if (!(cause instanceof RangeError)) throw cause;
  }
  return size?.width && size.height ? { type: type as Picture['type'], ...size } : null;
}

function sizeOfPng(view: DataView, bytes: Uint8Array): Size | null {
  if (ascii(bytes, 12, 16) !== 'IHDR') return null;
  let moves = false;
  for (let at = 8; ; at += 12 + view.getUint32(at)) {
    const chunk = ascii(bytes, at + 4, at + 8);
    if (chunk === 'acTL') moves = true;
    if (chunk === 'IDAT' || moves) break;
  }
  return { width: view.getUint32(16), height: view.getUint32(20), moves };
}

function sizeOfJpeg(view: DataView): Size {
  for (let at = 2; ;) {
    const marker = view.getUint8(at + 1);
    if (view.getUint8(at) !== 0xff) throw new RangeError();
    // Fill bytes in front of a marker.
    if (marker === 0xff) at++;
    else if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return { width: view.getUint16(at + 7), height: view.getUint16(at + 5), moves: false };
    else at += 2 + view.getUint16(at + 2);
  }
}

function sizeOfWebp(view: DataView, bytes: Uint8Array): Size | null {
  const three = (at: number) => view.getUint16(at, true) + (view.getUint8(at + 2) << 16);
  switch (ascii(bytes, 12, 16)) {
    case 'VP8X':
      return {
        width: three(24) + 1,
        height: three(27) + 1,
        moves: (view.getUint8(20) & 2) !== 0,
      };
    case 'VP8L': {
      const bits = view.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, moves: false };
    }
    case 'VP8 ':
      return {
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
        moves: false,
      };
    default:
      return null;
  }
}
