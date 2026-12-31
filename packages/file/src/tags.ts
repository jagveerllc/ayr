// What pictures, sounds, films and drawings say about themselves beside what they show and play: who made them, where and with
// what. Only the headers are read. Every number in there was written by a stranger, so what leads out of the file ends the search.
import { unzlibSync } from 'fflate';
import { crc32 } from './bytes.js';
import { kindOf } from './media.js';

export interface Tag {
  /** As its format names it, such as `Artist`, `TPE1` or `©xyz`. */
  name: string;
  text: string;
}

/** A part of a file that has nothing to do with how the rest looks or sounds. */
export interface Block {
  tags: Tag[];
  /** Whether there can be more in it than its tags show. Then it goes when anything goes. */
  whole?: true;
  /** Empties the part in a copy of the file and leaves everything else where it is. A word about an AI model stays in it. */
  clear(out: Uint8Array): void;
  /** The file ends here without the part. */
  end?: number;
  /** Writes the checksums anew that this part and others are in. Once is enough for all of them. */
  seals?: ((out: Uint8Array) => void)[];
}

const latin1 = new TextDecoder('latin1');
const utf8 = new TextDecoder();
const text = (bytes: Uint8Array, from: number, to: number) =>
  latin1.decode(bytes.subarray(from, to));
const viewOf = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Puts ASCII into a place and fills what is left of it. */
function put(out: Uint8Array, from: number, to: number, words: string, rest: number) {
  if (words.length > to - from) throw new RangeError('There is no room for it.');
  out.fill(rest, from, to);
  for (let i = 0; i < words.length; i++) out[from + i] = words.charCodeAt(i);
}

/** Where some ASCII begins, or -1. */
function find(bytes: Uint8Array, words: string, from: number, to = bytes.length): number {
  for (let at = from; (at = bytes.indexOf(words.charCodeAt(0), at)) >= 0 && at < to; at++) {
    let i = 1;
    while (i < words.length && bytes[at + i] === words.charCodeAt(i)) i++;
    if (i === words.length) return at;
  }
  return -1;
}

/** All of it, for a file of this type. Something that is broken ends the search and nothing else. */
export function blocksOf(bytes: Uint8Array, type: string): Block[] {
  const blocks: Block[] = [];
  try {
    for (const block of readerOf(bytes, type)?.(bytes, viewOf(bytes)) ?? []) blocks.push(block);
  } catch {
    // Nobody should be kept from opening a work by the notes in a picture.
  }
  return blocks;
}

type Reader = (bytes: Uint8Array, view: DataView) => Iterable<Block>;

const READERS: Record<string, Reader> = {
  'image/jpeg': jpeg,
  'image/png': png,
  'image/webp': webp,
  'image/gif': gif,
  'image/avif': avif,
  'image/svg+xml': svg,
  'audio/mpeg': mp3,
  'audio/wav': wav,
  'audio/ogg': ogg,
  'video/mp4': mp4,
  'video/webm': webm,
};

/** Phones also write pictures and films in boxes of types that no work can show. They stand in a source. */
const readerOf = (bytes: Uint8Array, type: string) =>
  READERS[type] ??
  (text(bytes, 0, 4) === 'fLaC'
    ? mp3
    : !/^(ftyp|moov|wide|free|skip|mdat)$/.test(text(bytes, 4, 8))
      ? null
      : /^(hei|hev|mif|msf)/.test(text(bytes, 8, 12))
        ? avif
        : mp4);

// Pictures

/** What Exif has in numbers. This and what follows in capitals is also for the add-on for Godot, which reads the same. */
export const EXIF: Record<number, string> = {
  0x0002: 'GPSLatitude',
  0x0004: 'GPSLongitude',
  0x010d: 'DocumentName',
  0x010e: 'ImageDescription',
  0x013b: 'Artist',
  0x8298: 'Copyright',
  0x927c: 'MakerNote',
  0x9286: 'UserComment',
  0x9c9c: 'XPComment',
  0x9c9d: 'XPAuthor',
  0xa430: 'CameraOwnerName',
  0xa431: 'BodySerialNumber',
  0xa435: 'LensSerialNumber',
};
/** The same in the notes of the press. */
export const PRESS: Record<number, string> = {
  80: 'By-line',
  90: 'City',
  92: 'Sublocation',
  95: 'State',
  101: 'Country',
  110: 'Credit',
  116: 'Copyright',
  118: 'Contact',
  122: 'CaptionWriter',
};
/** How many bytes a value has, by its type. */
const SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];

/** A value of Exif as text, by the number of its type. A place is in numbers, and it is one when they aren't all 0. */
function valueOf(value: Uint8Array, type: number): string {
  const wide = (order: string, from = 0) => new TextDecoder(order).decode(value.subarray(from));
  // Not every camera keeps to the order of the other numbers in the file.
  if (text(value, 0, 8) === 'UNICODE\0') return `${wide('utf-16le', 8)}\n${wide('utf-16be', 8)}`;
  if (type === 1) return wide('utf-16le');
  if (type === 2) return utf8.decode(value);
  if (type === 5) return value.some((byte, i) => byte && i % 8 < 4) ? 'numbers' : '';
  return latin1.decode(value);
}

/** Exif, which is a TIFF without a picture. Without `to`, only its values are emptied, because nobody knows where it ends. */
function exif(bytes: Uint8Array, from: number, to?: number): Block {
  const part = bytes.subarray(from, to);
  const view = viewOf(part);
  const tags: Tag[] = [];
  const values: [number, number][] = [];
  let turned = 1;
  try {
    const little = view.getUint8(0) === 0x49;
    const lists = [view.getUint32(4, little)];
    // One list can name another, or itself.
    for (let i = 0; i < lists.length && i < 5; i++) {
      const list = lists[i]!;
      const count = Math.min(view.getUint16(list, little), 500);
      for (let at = list + 2; at < list + 2 + 12 * count; at += 12) {
        const id = view.getUint16(at, little);
        const kind = view.getUint16(at + 2, little);
        const size = (SIZES[kind] ?? 0) * view.getUint32(at + 4, little);
        const start = size > 4 ? view.getUint32(at + 8, little) : at + 8;
        if (id === 0x0112) turned = view.getUint16(at + 8, little);
        // The lists of what the camera and what the satellites said.
        if (id === 0x8769 || id === 0x8825) lists.push(view.getUint32(at + 8, little));
        const name = EXIF[id];
        if (!name || size > part.length || tags.length > 99) continue;
        const value = part.subarray(start, start + size);
        tags.push({ name, text: valueOf(value, kind) });
        values.push([from + start, from + start + size]);
      }
    }
  } catch (cause) {
    if (!(cause instanceof RangeError)) throw cause;
  }
  const clear = (out: Uint8Array) => {
    if (to === undefined) for (const [start, end] of values) out.fill(0, start, end);
    else {
      // How the picture is turned is all that a browser takes from here.
      const only = [0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, turned];
      put(out, from, to, String.fromCharCode(...only), 0);
    }
  };
  return to === undefined ? { tags, clear } : { tags, whole: true, clear };
}

export const PROPERTY =
  /<?(?<![\w-])([\w-]{1,20}:(?:creator|contributor|rights|Artist|Author|Copyright|Credit|CaptionWriter|(?:Camera)?OwnerName|Owner|PersonDisplayName|PersonInImage|City|State|Country|CountryName|Sublocation|Location|LocationCreated|LocationShown|GPSLatitude|GPSLongitude|(?:Body|Lens)?SerialNumber))(?:\s{0,9}=\s{0,9}(?:"([^"]{0,2000})"|'([^']{0,2000})')|(?:\s[^<>]{0,200})?>([^]{0,2000}?)<\/\1>)/g;

/** What an XMP packet or the notes in a drawing say. */
const properties = (xml: string): { tag: Tag; from: number; to: number }[] =>
  [...xml.matchAll(PROPERTY)].map(({ 0: all, 1: name, 2: double, 3: single, 4: inner, index }) => ({
    tag: {
      name: name!.slice(name!.indexOf(':') + 1),
      text: plain((double ?? single ?? inner ?? '').replace(/<[^>]*>/g, ' ')),
    },
    from: index,
    to: index + all.length,
  }));

/** A text that was read byte by byte, in its real characters. */
const plain = (words: string) =>
  utf8
    .decode(Uint8Array.from(words, (character) => BYTES.get(character) ?? character.charCodeAt(0)))
    .replace(/&(?:amp|#38);/g, '&')
    .replace(/&(?:quot|#34);/g, '"')
    .replace(/&(?:apos|#39);/g, "'");
/** What is called latin1 on the web has other characters in one place. */
const BYTES = new Map(
  [...latin1.decode(Uint8Array.from({ length: 32 }, (_, i) => 128 + i))].map((character, i) => [
    character,
    128 + i,
  ])
);

const IPTC = 'http://iptc.org/std/Iptc4xmpExt/2008-02-29/';
const HDR = 'http://ns.adobe.com/hdr-gain-map/1.0/';
const PHOTOS = 'http://ns.google.com/photos/1.0/container/';

/** The word of the IPTC for how something was made. Here it is called a mark. */
export const markIn = (words: string): string =>
  /digitalsourcetype\/([A-Za-z]{1,64})/i.exec(words)?.[1] ?? '';

/** An XMP packet with nothing in it but the mark, and what makes the bright parts of a picture brighter. */
function packetOf(mark: string, before = ''): string {
  let [names, inside] = ['', ''];
  if (mark)
    names += ` xmlns:Iptc4xmpExt="${IPTC}" Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/${mark}"`;
  if (before.includes('hdrgm:Version')) {
    const values = [...new Set(before.match(/hdrgm:\w{1,30}=(["'])[\w.,\s-]{0,200}\1/g))];
    names += ` xmlns:hdrgm="${HDR}" ${values.join(' ')}`;
    if (before.includes('Container:Directory'))
      names += ` xmlns:Container="${PHOTOS}" xmlns:Item="${PHOTOS}item/"`;
    const parts = /<(hdrgm:\w{1,30}|Container:Directory)>[\x20-\x7e\s]{0,4000}?<\/\1>/g;
    inside = [...before.matchAll(parts)].map(([part]) => part).join('');
  }
  const rdf = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
  return `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="${rdf}"><rdf:Description rdf:about=""${names}>${inside}</rdf:Description></rdf:RDF></x:xmpmeta>`;
}

/** The same for a part that had something else in it, or nothing when it has no room or there is no mark. */
function packetFor(mark: string, room: number, start = ''): string {
  const words = mark && start + packetOf(mark);
  return words.length <= room ? words : '';
}

function xmp(bytes: Uint8Array, from: number, to: number): Block {
  const words = text(bytes, from, to);
  return {
    tags: [{ name: 'XMP', text: words }, ...properties(words).map(({ tag }) => tag)],
    whole: true,
    clear(out) {
      let packet = packetOf(markIn(words), words);
      // Without it a picture would look different, so then it is better to give up.
      if (packet.length > to - from && !words.includes('hdrgm:Version')) packet = '';
      put(out, from, to, packet, 0x20);
    },
  };
}

/** The old notes of news agencies, which Photoshop puts beside its own. */
function photoshop(bytes: Uint8Array, view: DataView, from: number, to: number): Block {
  const tags: Tag[] = [];
  for (let at = from; at + 12 <= to && text(bytes, at, at + 4) === '8BIM';) {
    const id = view.getUint16(at + 4);
    at += 6 + ((bytes[at + 6]! + 2) & ~1);
    const end = Math.min(to, at + 4 + view.getUint32(at));
    at += 4;
    if (id === 0x0404)
      for (let note = at; note + 5 <= end && bytes[note] === 0x1c;) {
        const next = note + 5 + view.getUint16(note + 3);
        if (next > end) break;
        const name = bytes[note + 1] === 2 ? PRESS[bytes[note + 2]!] : undefined;
        if (name) tags.push({ name, text: utf8.decode(bytes.subarray(note + 5, next)) });
        note = next;
      }
    at = end + ((end - at) & 1);
  }
  return { tags, whole: true, clear: (out) => void out.fill(0, from, to) };
}

export const PERSON =
  /"@type"\s{0,9}:\s{0,9}"Person"[^{}]{0,300}?"name"\s{0,9}:\s{0,9}"([^"]{1,200})"|"name"\s{0,9}:\s{0,9}"([^"]{1,200})"[^{}]{0,300}?"@type"\s{0,9}:\s{0,9}"Person"/g;

/** Content Credentials (C2PA). They are signed for the bytes of the file, so they are wrong as soon as anything goes. */
function credentials(
  bytes: Uint8Array,
  from: number,
  to: number,
  clear: (out: Uint8Array, mark: string) => void
): Block {
  const words = text(bytes, from, to);
  const found = [...words.matchAll(PERSON)];
  return {
    tags: found.map(([, one, other]) => ({ name: 'Author', text: plain(one ?? other!) })),
    whole: true,
    clear: (out) => clear(out, markIn(words)),
  };
}

/** What is behind the end of a picture, where no browser looks, such as the short film with sound that a phone puts there. */
function* behind(bytes: Uint8Array, end: number): Generator<Block> {
  if (end >= bytes.length) return;
  const at = find(bytes, 'ftyp', end, end + 2 ** 16);
  const film = bytes.subarray(at < 0 ? bytes.length : at - 4);
  const tags = [...mp4(film, viewOf(film), true)].flatMap((block) => block.tags);
  yield { tags, whole: true, clear: () => {}, end };
}

const XMP = 'http://ns.adobe.com/xap/1.0/\0';
const MORE_XMP = 'http://ns.adobe.com/xmp/extension/\0';

function* jpeg(bytes: Uint8Array, view: DataView): Generator<Block> {
  let at = 0;
  // A second picture can be behind the first, with the light that a bright screen adds.
  for (let next = 0; next >= 0;) {
    at = next + 2;
    for (;;) {
      const marker = view.getUint8(at + 1);
      if (view.getUint8(at) !== 0xff) throw new RangeError();
      if (marker === 0xff) at++;
      else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
        at += 2;
        if (marker === 0xd9) break;
      } else {
        const [from, to] = [at + 4, at + 2 + view.getUint16(at + 2)];
        const start = text(bytes, from, Math.min(to, from + 40));
        if (marker === 0xe1 && start.startsWith('Exif\0')) yield exif(bytes, from + 6, to);
        else if (marker === 0xe1 && start.startsWith(XMP)) yield xmp(bytes, from + XMP.length, to);
        else if (marker === 0xe1 && start.startsWith(MORE_XMP)) {
          const { tags } = xmp(bytes, from, to);
          yield { tags, whole: true, clear: (out) => void out.fill(0, from, to) };
        } else if (marker === 0xed && start.startsWith('Photoshop 3.0\0'))
          yield photoshop(bytes, view, from + 14, to);
        else if (marker === 0xeb) {
          const place = at + 1;
          yield credentials(bytes, from, to, (out, mark) => {
            const words = packetFor(mark, to - from, XMP);
            put(out, from, to, words, words ? 0x20 : 0);
            if (words) out[place] = 0xe1;
          });
        } else if (marker === 0xfe)
          yield {
            tags: [{ name: 'Comment', text: text(bytes, from, to) }],
            clear: (out) => void out.fill(0x20, from, to),
          };
        // What makers of cameras and programs have thought of besides. Colors and the places of more pictures aren't of that kind.
        else if (
          marker >= 0xe0 &&
          marker <= 0xef &&
          !/^(JFIF|JFXX|ICC_PROFILE|MPF|Adobe)/.test(start)
        )
          yield {
            tags: [{ name: 'Comment', text: text(bytes, from, to) }],
            whole: true,
            clear: (out) => void out.fill(0, from, to),
          };
        at = to;
        // Behind the header of a scan are its data, in which every 0xff has a 0 or the number of a part behind it.
        while (marker === 0xda && (at = bytes.indexOf(0xff, at)) >= 0) {
          const code = bytes[at + 1]!;
          if (code !== 0 && code !== 0xff && !(code >= 0xd0 && code <= 0xd7)) break;
          at += code === 0xff ? 1 : 2;
        }
        if (at < 0) return;
      }
    }
    next = find(bytes, '\xff\xd8\xff', at, at + 2 ** 16);
  }
  yield* behind(bytes, at);
}

function* png(bytes: Uint8Array, view: DataView): Generator<Block> {
  const HOLDS = 'XML:com.adobe.xmp\0\0\0\0\0';
  for (let at = 8; at < bytes.length;) {
    const [head, from, to] = [at, at + 8, at + 8 + view.getUint32(at)];
    const type = text(bytes, at + 4, from);
    at = to + 4;
    if (at > bytes.length) return;
    /** Every part has a checksum behind it. */
    const sealed =
      (clear: Block['clear']): Block['clear'] =>
      (out) => {
        clear(out);
        viewOf(out).setUint32(to, crc32(out.subarray(head + 4, to)));
      };
    /** A part without a place in a picture becomes an empty comment, or one with the mark. */
    const empty = (mark = '') =>
      sealed((out) => {
        const words = packetFor(mark, to - from, HOLDS);
        put(out, head + 4, from, words ? 'iTXt' : 'tEXt', 0);
        put(
          out,
          from,
          to,
          words || (to - from > 8 ? 'Comment\0' : '-\0'.slice(0, to - from)),
          0x20
        );
      });
    if (type === 'IEND') return yield* behind(bytes, at);
    if (type === 'eXIf') {
      const block = exif(bytes, from, to);
      yield { ...block, clear: sealed(block.clear) };
    } else if (type === 'caBX') yield credentials(bytes, from, to, (out, mark) => empty(mark)(out));
    else if (/^(tE|zT|iT)Xt$/.test(type)) {
      const zero = bytes.indexOf(0, from);
      if (zero < 0 || zero >= to) continue;
      const name = text(bytes, from, zero);
      let start = zero + 1;
      let isPacked = type === 'zTXt';
      if (isPacked) start++;
      if (type === 'iTXt') {
        isPacked = bytes[start] === 1;
        // Behind the two bytes for that is a language, and the name in it.
        start = bytes.indexOf(0, bytes.indexOf(0, start + 2) + 1) + 1;
        if (start <= zero || start > to) continue;
      }
      const words = isPacked ? unpacked(bytes.subarray(start, to)) : text(bytes, start, to);
      if (name === 'XML:com.adobe.xmp' && !isPacked) {
        const block = xmp(bytes, start, to);
        yield { ...block, clear: sealed(block.clear) };
      } else if (name === 'XML:com.adobe.xmp')
        yield {
          tags: xmp(bytesOf(words), 0, words.length).tags,
          whole: true,
          clear: empty(markIn(words)),
        };
      else if (name.startsWith('Raw profile type '))
        yield { tags: rawProfile(words), whole: true, clear: empty() };
      else yield { tags: [{ name, text: plain(words) }], clear: empty() };
    }
  }
}

const bytesOf = (words: string) =>
  Uint8Array.from(words, (character) => BYTES.get(character) ?? character.charCodeAt(0));

/** The first quarter of a megabyte is enough: a small file can become very large. */
function unpacked(bytes: Uint8Array): string {
  try {
    return latin1.decode(unzlibSync(bytes, { out: new Uint8Array(2 ** 18) })).replace(/\0+$/, '');
  } catch {
    return '';
  }
}

/** ImageMagick writes the notes of other formats into a PNG in this way: a name, a length and the bytes as hexadecimal numbers. */
function rawProfile(words: string): Tag[] {
  const digits = /^\s*\w+\s+\d+\s+([\da-f\s]*)$/i.exec(words)?.[1]?.replace(/\s/g, '') ?? '';
  const bytes = Uint8Array.from(digits.match(/../g) ?? [], (two) => parseInt(two, 16));
  const start = find(bytes, 'Exif\0\0', 0, 1);
  if (start === 0) return exif(bytes, 6, bytes.length).tags;
  if (text(bytes, 0, 4) === '8BIM') return photoshop(bytes, viewOf(bytes), 0, bytes.length).tags;
  return xmp(bytes, 0, bytes.length).tags;
}

/** The parts of a WebP or a WAV. */
function* riff(
  bytes: Uint8Array,
  view: DataView,
  at = 12,
  end = Math.min(bytes.length, 8 + view.getUint32(4, true))
): Generator<{ type: string; from: number; to: number }> {
  while (at + 8 <= end) {
    const [type, from, size] = [text(bytes, at, at + 4), at + 8, view.getUint32(at + 4, true)];
    yield { type, from, to: Math.min(from + size, end) };
    at = from + size + (size & 1);
  }
}

function* webp(bytes: Uint8Array, view: DataView): Generator<Block> {
  const isExtended = text(bytes, 12, 16) === 'VP8X';
  for (const { type, from, to } of riff(bytes, view)) {
    if (type === 'EXIF')
      yield exif(bytes, text(bytes, from, from + 4) === 'Exif' ? from + 6 : from, to);
    if (type === 'XMP ') yield xmp(bytes, from, to);
    if (type === 'C2PA')
      yield credentials(bytes, from, to, (out, mark) => {
        const words = isExtended ? packetFor(mark, to - from) : '';
        put(out, from - 8, from - 4, words ? 'XMP ' : 'JUNK', 0);
        put(out, from, to, words, 0x20);
        // The first part says that there is one with XMP.
        if (words) out[20]! |= 4;
      });
  }
  yield* behind(bytes, 8 + view.getUint32(4, true));
}

function* gif(bytes: Uint8Array, view: DataView): Generator<Block> {
  yield* packets(bytes);
  const table = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  for (let at = 13 + table(view.getUint8(10)); ;) {
    const [kind, label] = [view.getUint8(at), view.getUint8(at + 1)];
    if (kind === 0x2c) at += 11 + table(view.getUint8(at + 9));
    else if (kind === 0x21) at += 2;
    else return yield* behind(bytes, at + 1);
    // The data stand in pieces of up to 255 bytes, each behind its length.
    const pieces: [number, number][] = [];
    for (let size; (size = view.getUint8(at)); at += size + 1) pieces.push([at + 1, at + 1 + size]);
    at++;
    if (kind === 0x21 && label === 0xfe)
      yield {
        tags: [
          { name: 'Comment', text: pieces.map(([from, to]) => text(bytes, from, to)).join('') },
        ],
        clear: (out) => pieces.forEach(([from, to]) => out.fill(0x20, from, to)),
      };
  }
}

/** Formats that have such notes somewhere as they are: an XMP packet says where it ends, and Exif where its values are. */
function* packets(bytes: Uint8Array): Generator<Block> {
  for (let at = 0; (at = find(bytes, '<x:xmpmeta', at)) >= 0;) {
    const end = find(bytes, '</x:xmpmeta>', at);
    if (end < 0) break;
    yield xmp(bytes, at, end + 12);
    at = end;
  }
  for (const start of ['II*\0\x08\0\0\0', 'MM\0*\0\0\0\x08']) {
    const at = find(bytes, start, 0);
    if (at >= 0) yield exif(bytes, at);
  }
}

const decoded = (base64: string): Uint8Array => {
  try {
    return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  } catch {
    return new Uint8Array();
  }
};

function* avif(bytes: Uint8Array, view: DataView): Generator<Block> {
  yield* packets(bytes);
  // A packet can also stand in a box of its own beside the picture, as in a film.
  for (const block of mp4(bytes, view)) if (block.tags[0]?.name !== 'XMP') yield block;
}

export const NOTE =
  /<!--([^]*?)(?:-->|$)|(?<![\w:-])(?:[\w-]{1,40}:[\w-]{1,40}|href)\s{0,9}=\s{0,9}(?:"([^"]*)"|'([^']*)')|<([\w-]{1,40}:[\w-]{1,40})(?:\s[^<>]{0,2000})?>([^<>]{1,4000})<\/\4>/g;

/** Notes of a drawing program. What is written in the drawing itself shows, so it is nothing hidden. */
function* svg(bytes: Uint8Array): Generator<Block> {
  const words = text(bytes, 0, bytes.length);
  const gone = (from: number, to: number, tag: Tag): Block => ({
    tags: [tag],
    clear: (out) => void out.fill(0x20, from, to),
  });
  for (const { tag, from, to } of properties(words)) yield gone(from, to, tag);
  for (const { 0: all, 1: inner, index } of words.matchAll(
    /<c2pa:manifest>([^<>]*)<\/c2pa:manifest>/g
  )) {
    const manifest = decoded(inner!);
    yield credentials(
      manifest,
      0,
      manifest.length,
      (out) => void out.fill(0x20, index, index + all.length)
    );
  }
  for (const { 0: all, 1: comment, 2: double, 3: single, 5: inner, index } of words.matchAll(NOTE))
    // A picture in it is long, and has no folder in its letters.
    if (!/^data:/.test(double ?? single ?? ''))
      yield gone(index, index + all.length, {
        name: 'note',
        text: plain((comment ?? double ?? single ?? inner ?? '').slice(0, 4000)),
      });
}

// Sounds and films

/** The picture on the cover of a sound is a file of its own, with notes of its own. */
function* cover(bytes: Uint8Array, from: number, to: number): Generator<Block> {
  // In front of it are its type and some words about it.
  const starts = ['\xff\xd8\xff', '\x89PNG', 'RIFF', 'GIF8']
    .map((start) => find(bytes, start, from, Math.min(to, from + 2000)))
    .filter((at) => at >= 0);
  const start = Math.min(to, ...starts);
  const picture = bytes.subarray(start, to);
  const blocks = blocksOf(picture, kindOf(picture) ?? '');
  if (!blocks.length) return;
  yield {
    tags: blocks.flatMap(({ tags }) => tags),
    whole: true,
    clear(out) {
      const part = out.subarray(start, to);
      for (const { clear, end } of blocks) {
        clear(part);
        if (end !== undefined) part.fill(0, end);
      }
    },
  };
}

/** Numbers in ID3 have seven bits in a byte, so that none looks like the start of a sound. */
const seven = (bytes: Uint8Array, from: number) =>
  bytes.subarray(from, from + 4).reduce((all, byte) => all * 128 + (byte & 0x7f), 0);

function* id3(bytes: Uint8Array, view: DataView, at: number): Generator<Block> {
  if (text(bytes, at, at + 3) !== 'ID3') return;
  const [version, flags] = [view.getUint8(at + 3), view.getUint8(at + 5)];
  const end = Math.min(bytes.length, at + 10 + seven(bytes, at + 6));
  const first = at + 10;
  // Some have a 0 behind every 0xff for the same reason. Those are taken out before reading, and then nothing is where it was.
  const isSpread = (flags & 0x80) !== 0;
  let frames = bytes.subarray(first, end);
  if (isSpread) frames = frames.filter((byte, i) => byte || frames[i - 1] !== 0xff);
  const numbers = viewOf(frames);
  const [short, head] = version < 3 ? [3, 6] : [4, 10];
  const spread: Tag[] = [];
  let from = 0;
  if (flags & 0x40 && version >= 3) from = numbers.getUint32(0) + (version === 3 ? 4 : 0);
  while (from + head < frames.length && frames[from]) {
    const id = text(frames, from, from + short);
    const size =
      version < 3
        ? numbers.getUint32(from + 2) & 0xffffff
        : version === 3
          ? numbers.getUint32(from + 4)
          : seven(frames, from + 4);
    const [start, to] = [from + head, Math.min(from + head + size, frames.length)];
    from = start + size;
    if (/^(T|COM|WXX)/.test(id) && to > start) {
      const encoding = ['latin1', 'utf-16', 'utf-16be', 'utf-8'][frames[start]!] ?? 'latin1';
      const words = decodeId3(frames.subarray(start + 1, to), encoding);
      // A text of its own kind has its name in front of it.
      const own = /^TXX/.test(id) ? /^([^\0]*)\0([^]*)$/.exec(words) : null;
      const tag = { name: own?.[1] || id, text: own?.[2] ?? words };
      if (isSpread) spread.push(tag);
      else yield { tags: [tag], clear: (out) => void out.fill(0, first + start, first + to) };
    } else if (/^PRIV$/.test(id)) {
      const words = text(frames, start, to);
      if (words.startsWith('XMP\0') && !isSpread) yield xmp(bytes, first + start + 4, first + to);
    } else if (/^A?PIC?$/.test(id)) {
      if (isSpread) spread.push(...[...cover(frames, start, to)].flatMap(({ tags }) => tags));
      else yield* cover(bytes, first + start, first + to);
    } else if (
      id === 'GEOB' &&
      !isSpread &&
      find(frames, 'application/c2pa', start, start + 2) >= 0
    ) {
      const name = first + start - head;
      yield credentials(bytes, first + start, first + to, (out, mark) => {
        const words = packetFor(mark, to - start, 'XMP\0');
        put(out, name, name + 4, 'PRIV', 0);
        put(out, first + start, first + to, words, words ? 0x20 : 0);
      });
    }
  }
  if (spread.length) yield { tags: spread, clear: (out) => void out.fill(0, first, end) };
}

function decodeId3(bytes: Uint8Array, encoding: string): string {
  const little = bytes[0] === 0xff && bytes[1] === 0xfe;
  return new TextDecoder(encoding === 'utf-16' ? (little ? 'utf-16le' : 'utf-16be') : encoding)
    .decode(bytes)
    .replace(/\ufeff/g, '')
    .replace(/\0+$/, '');
}

function* mp3(bytes: Uint8Array, view: DataView): Generator<Block> {
  yield* id3(bytes, view, 0);
  yield* flac(bytes, view, text(bytes, 0, 3) === 'ID3' ? 10 + seven(bytes, 6) : 0);
  // The oldest kind stands at the end, with thirty characters for each.
  const at = bytes.length - 128;
  if (at >= 0 && text(bytes, at, at + 3) === 'TAG')
    for (const [name, from, to] of [
      ['Artist', at + 33, at + 63],
      ['Comment', at + 97, at + 127],
    ] as const)
      yield {
        tags: [{ name, text: text(bytes, from, to).replace(/\0[^]*$/, '') }],
        clear: (out) => void out.fill(0, from, to),
      };
}

function* wav(bytes: Uint8Array, view: DataView): Generator<Block> {
  const field = (name: string, from: number, to: number): Block => ({
    tags: [{ name, text: utf8.decode(bytes.subarray(from, to)).replace(/\0[^]*$/, '') }],
    clear: (out) => void out.fill(0, from, to),
  });
  for (const { type, from, to } of riff(bytes, view)) {
    if (type === 'LIST' && text(bytes, from, from + 4) === 'INFO')
      for (const one of riff(bytes, view, from + 4, to)) yield field(one.type, one.from, one.to);
    if (type === 'bext')
      for (const [name, first, last] of [
        ['Comment', 0, 256],
        ['Originator', 256, 288],
        ['OriginatorReference', 288, 320],
        // What was done to the recording, behind numbers.
        ['Comment', 602, Infinity],
      ] as const)
        if (from + first < to) yield field(name, from + first, Math.min(to, from + last));
    if (type === 'C2PA')
      yield credentials(bytes, from, to, (out, mark) => {
        const words = packetFor(mark, to - from);
        put(out, from - 8, from - 4, words ? '_PMX' : 'JUNK', 0);
        put(out, from, to, words, 0x20);
      });
    if (type === 'iXML') {
      const words = text(bytes, from, to);
      yield {
        tags: [{ name: 'iXML', text: words }],
        clear: (out) => void out.fill(0x20, from, to),
      };
    }
    if (type === '_PMX') yield xmp(bytes, from, to);
    if (type.toLowerCase() === 'id3 ') yield* id3(bytes, view, from);
  }
}

const OGG = new Uint32Array(256).map((_, byte) => {
  let crc = byte << 24;
  for (let bit = 0; bit < 8; bit++) crc = crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1;
  return crc;
});

/** A part of a list of comments: where it begins in the file and in the list, and what renews the checksum over it. */
interface Part {
  from: number;
  start: number;
  size: number;
  seal?: (out: Uint8Array) => void;
}

/** The comments of Vorbis, which Opus, Theora and FLAC have too. `skip` is what stands in front of them. */
function* comments(bytes: Uint8Array, parts: Part[], size: number, skip: number): Generator<Block> {
  const all = new Uint8Array(size);
  for (const { from, start, size } of parts) all.set(bytes.subarray(from, from + size), start);
  const numbers = viewOf(all);
  let at = skip + 4 + numbers.getUint32(skip, true);
  const count = numbers.getUint32(at, true);
  at += 4;
  for (let [i, first] = [0, 0]; i < count; i++) {
    const [from, to] = [at + 4, at + 4 + numbers.getUint32(at, true)];
    if (to > size) return;
    at = to;
    // It stands in one of the parts, or in several.
    while (parts[first + 1] && parts[first + 1]!.start <= from) first++;
    let last = first;
    while (parts[last + 1] && parts[last + 1]!.start < to) last++;
    const its = parts.slice(first, last + 1);
    const seals = its.flatMap(({ seal }) => seal ?? []);
    const equals = all.subarray(from, Math.min(to, from + 200)).indexOf(0x3d);
    if (equals < 0) continue;
    const [name, value] = [text(all, from, from + equals), from + equals + 1];
    const write = (out: Uint8Array, words: string) => {
      for (const { from, start, size } of its)
        for (let i = Math.max(value, start); i < Math.min(to, start + size); i++)
          out[from + i - start] = i - value < words.length ? words.charCodeAt(i - value) : 0x20;
    };
    if (/^metadata_block_picture$/i.test(name)) {
      const picture = decoded(text(all, value, to));
      for (const { clear, ...block } of cover(picture, 0, picture.length))
        yield {
          ...block,
          clear(out) {
            const copy = new Uint8Array(picture);
            clear(copy);
            write(out, btoa(Array.from(copy, (byte) => String.fromCharCode(byte)).join('')));
          },
          seals,
        };
    } else
      yield {
        tags: [{ name, text: utf8.decode(all.subarray(value, Math.min(to, value + 4000))) }],
        clear: (out) => write(out, ''),
        seals,
      };
  }
}

function* flac(bytes: Uint8Array, view: DataView, at: number): Generator<Block> {
  if (text(bytes, at, at + 4) !== 'fLaC') return;
  for (let [next, isLast] = [at + 4, false]; !isLast;) {
    const [head, from] = [view.getUint32(next), next + 4];
    const size = head & 0xffffff;
    const type = (head >>> 24) & 0x7f;
    isLast = head >>> 31 === 1;
    next = from + size;
    if (next > bytes.length) return;
    if (type === 4) yield* comments(bytes, [{ from, start: 0, size }], size, 0);
    if (type === 6) yield* cover(bytes, from, next);
  }
}

function* ogg(bytes: Uint8Array, view: DataView): Generator<Block> {
  const open = new Map<number, { parts: Part[]; size: number }>();
  const isFlac = find(bytes, '\x7fFLAC', 0, 64) >= 0;
  // The names stand in the second packet of each stream, so the first pages have them.
  for (let [at, count] = [0, 0]; count < 4096 && text(bytes, at, at + 4) === 'OggS'; count++) {
    const stream = view.getUint32(at + 14, true);
    const lengths = bytes.subarray(at + 27, at + 27 + view.getUint8(at + 26));
    let from = at + 27 + lengths.length;
    const end = lengths.reduce((all, length) => all + length, from);
    if (end > bytes.length) return;
    const head = at;
    const seal = (out: Uint8Array) => {
      const sum = viewOf(out);
      sum.setUint32(head + 22, 0, true);
      let crc = 0;
      for (let byte = head; byte < end; byte++) crc = (crc << 8) ^ OGG[(crc >>> 24) ^ out[byte]!]!;
      sum.setUint32(head + 22, crc >>> 0, true);
    };
    // Nothing goes on here, so whatever began before has no end.
    let packet = open.get(stream) ?? { parts: [], size: 0 };
    let size = 0;
    for (const [i, length] of lengths.entries()) {
      size += length;
      if (length === 255 && i < lengths.length - 1) continue;
      packet.parts.push({ from, start: packet.size, size, seal });
      packet.size += size;
      from += size;
      size = 0;
      if (length === 255) break;
      const [{ from: first }] = packet.parts as [Part];
      const start = text(bytes, first, first + 8);
      const skip =
        start === 'OpusTags'
          ? 8
          : /^(\x03vorbis|\x81theora)/.test(start)
            ? 7
            : isFlac && (bytes[first]! & 0x7f) === 4
              ? 4
              : 0;
      if (skip && packet.size < 2 ** 24) yield* comments(bytes, packet.parts, packet.size, skip);
      packet = { parts: [], size: 0 };
    }
    open.set(stream, packet);
    at = end;
  }
}

/** The number of a box with XMP. */
const XMP_BOX = [
  0xbe, 0x7a, 0xcf, 0xcb, 0x97, 0xa9, 0x42, 0xe8, 0x9c, 0x71, 0x99, 0x94, 0x91, 0xe3, 0xaf, 0xac,
];

/** `isInside` keeps a film behind a cover from having a cover, and so on. */
function* mp4(bytes: Uint8Array, view: DataView, isInside = false): Generator<Block> {
  interface Box {
    type: string;
    at: number;
    from: number;
    to: number;
  }
  function* boxes(at: number, end: number): Generator<Box> {
    while (at + 8 <= end) {
      const type = text(bytes, at + 4, at + 8);
      let [size, head] = [view.getUint32(at), 8];
      if (size === 1) [size, head] = [Number(view.getBigUint64(at + 8)), 16];
      const to = size === 0 ? end : at + size;
      if (to < at + head || to > end) return;
      yield { type, at, from: at + head, to };
      at = to;
    }
  }
  const field = (name: string, words: string, { at, from, to }: Box): Block => ({
    tags: [{ name, text: words.replace(/\0+$/, '') }],
    // A box of this type is for nobody.
    clear(out) {
      put(out, at + 4, at + 8, 'free', 0);
      out.fill(0, from, to);
    },
  });
  const words = (from: number, to: number) =>
    utf8.decode(bytes.subarray(from, Math.min(to, from + 4000)));
  let keys: string[] = [];
  function* look(from: number, to: number, inside: string): Generator<Block> {
    for (const box of boxes(from, to)) {
      const { type } = box;
      if (/^(moov|trak|udta|ilst)$/.test(type)) yield* look(box.from, box.to, type);
      // In films of Apple's phones it has no version in front of its boxes.
      else if (type === 'meta')
        yield* look(
          text(bytes, box.from + 4, box.from + 8) === 'hdlr' ? box.from : box.from + 4,
          box.to,
          type
        );
      else if (type === 'keys') {
        keys = [];
        for (const { from, to } of boxes(box.from + 8, box.to)) keys.push(words(from, to));
      } else if (type === 'uuid' && text(bytes, box.from, box.from + 4) === '\xbe\x7a\xcf\xcb')
        yield xmp(bytes, box.from + 16, box.to);
      else if (type === 'uuid' && text(bytes, box.from, box.from + 4) === '\xd8\xfe\xc3\xd6')
        yield credentials(bytes, box.from + 16, box.to, (out, mark) => {
          const words = packetFor(mark, box.to - box.from - 16);
          if (words) out.set(XMP_BOX, box.from);
          else put(out, box.at + 4, box.at + 8, 'free', 0);
          put(out, box.from + (words ? 16 : 0), box.to, words, words ? 0x20 : 0);
        });
      else if (type === 'XMP_') yield xmp(bytes, box.from, box.to);
      else if (inside === 'ilst') {
        let [name, value] = [keys[view.getUint32(box.at + 4) - 1] ?? type, ''];
        for (const one of boxes(box.from, box.to)) {
          if (type === 'covr' && !isInside) yield* cover(bytes, one.from, one.to);
          if (one.type === 'name') name = words(one.from + 4, one.to);
          if (one.type === 'data') value = words(one.from + 8, one.to);
        }
        if (type !== 'covr') yield field(name, value, box);
      } else if (inside === 'udta')
        // Behind the length or the version of a text is its language.
        yield field(type, words(box.from + (/^\xa9/.test(type) ? 4 : 6), box.to), box);
    }
  }
  yield* look(0, bytes.length, '');
}

function* webm(bytes: Uint8Array, view: DataView): Generator<Block> {
  const [SEGMENT, TAGS, TAG, SIMPLE, NAME, VALUE, INFO, TITLE, SUM] = [
    0x18538067, 0x1254c367, 0x7373, 0x67c8, 0x45a3, 0x4487, 0x1549a966, 0x7ba9, 0xbf,
  ];
  /** A number that says with its first bits how long it is. */
  const number = (at: number, isId: boolean) => {
    const first = view.getUint8(at);
    const length = Math.clz32(first) - 23;
    if (length > 8) throw new RangeError();
    let value = isId ? first : first & (0xff >> length);
    for (let i = 1; i < length; i++) value = value * 256 + view.getUint8(at + i);
    return { value, length, isOpen: !isId && value === 2 ** (7 * length) - 1 };
  };
  interface Element {
    id: number;
    at: number;
    from: number;
    to: number;
    seals?: Block['seals'];
  }
  function* elements(at: number, end: number): Generator<Element> {
    while (at + 2 <= end) {
      const id = number(at, true);
      const size = number(at + id.length, false);
      const from = at + id.length + size.length;
      // A film that was sent while it was made doesn't know its size. Such a one has no notes at its end.
      if (size.isOpen && id.value !== SEGMENT) return;
      const to = size.isOpen ? end : Math.min(end, from + size.value);
      yield { id: id.value, at, from, to };
      at = to;
    }
  }
  const words = (from: number, to: number) =>
    utf8.decode(bytes.subarray(from, Math.min(to, from + 4000))).replace(/\0+$/, '');
  function* look(from: number, to: number, around: Element): Generator<Block> {
    for (const one of elements(from, to)) {
      if (one.id === SEGMENT || one.id === INFO) yield* look(one.from, one.to, one);
      else if (one.id === TAGS || one.id === TAG)
        yield* look(one.from, one.to, one.id === TAGS ? one : around);
      else if (one.id === TITLE) yield field('Title', words(one.from, one.to), one, around);
      else if (one.id === SIMPLE) {
        let [name, value] = ['', ''];
        for (const { id, from, to } of elements(one.from, one.to)) {
          if (id === NAME) name = words(from, to);
          if (id === VALUE) value = words(from, to);
        }
        yield field(name, value, one, around);
      }
    }
  }
  const field = (name: string, value: string, { at, to }: Element, around: Element): Block => ({
    tags: [{ name, text: value }],
    clear(out) {
      // An element that is only room, with its size in eight bytes when there is place for them.
      out.fill(0, at, to);
      out[at] = 0xec;
      if (to - at < 9) out[at + 1] = 0x80 + to - at - 2;
      else {
        out[at + 1] = 1;
        viewOf(out).setUint32(at + 5, to - at - 9);
      }
    },
    seals: (around.seals ??= [
      (out) => {
        // The first element can be a checksum of the others.
        const { from, to } = around;
        if (bytes[from] === SUM && bytes[from + 1] === 0x84)
          viewOf(out).setUint32(from + 2, crc32(out.subarray(from + 6, to)), true);
      },
    ]),
  });
  yield* look(0, bytes.length, { id: 0, at: 0, from: 0, to: bytes.length });
}
