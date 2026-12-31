// The ZIP of an .ayr file: finds its entries, and says what breaks the rules that make it have one reading (ZIP-1 to ZIP-9).
import { type Source, crc32, inflate } from './bytes.js';
import { nameProblem } from './names.js';
import { type Problem, error } from './problem.js';

export const MEDIA_TYPE = 'application/vnd.ayrport.ayr+zip';

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const LOCATOR_64 = 0x07064b50;
const END_SIZE = 22;
/** The bits of the flags that can be set: how hard a tool compressed, and that the name is in UTF-8. */
const FLAGS = 0x0806;
const UTF_8 = 0x0800;

export interface Entry {
  name: string;
  /** Whether it is stored, so that its bytes stand in the file as they are. Otherwise it is Deflate data. */
  stored: boolean;
  size: number;
  packedSize: number;
  crc: number;
  /** Where its data begins in the file. */
  at: number;
}

/** The fields of an entry that are in both of its headers. */
interface Fields {
  flags: number;
  method: number;
  crc: number;
  packedSize: number;
  size: number;
}

export interface Listed extends Fields {
  name: string;
  bytes: Uint8Array;
  offset: number;
}

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

const fields = (header: DataView, at: number): Fields => ({
  flags: header.getUint16(at, true),
  method: header.getUint16(at + 2, true),
  crc: header.getUint32(at + 8, true),
  packedSize: header.getUint32(at + 12, true),
  size: header.getUint32(at + 16, true),
});

const same = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, i) => byte === b[i]);

/** The central directory: where every entry is, and what is wrong with it. Nothing of the entries was read yet. */
export interface Directory {
  records: Listed[];
  problems: Problem[];
}

/** `null` as the directory means that the entries can't be found, and then there is only one problem. */
export async function readDirectory(
  source: Source
): Promise<Directory | { records: null; problems: [Problem] }> {
  const lost = (rule: string, message: string) => ({
    records: null,
    problems: [error(rule, message)] as [Problem],
  });
  const { size } = source;
  if (size < END_SIZE) return lost('ZIP-6', "This isn't an .ayr file: it is too short.");
  const start = view(await source.read(0, 4)).getUint32(0, true);
  const end = view(await source.read(size - END_SIZE, size));
  if (end.getUint32(0, true) !== END)
    return start !== LOCAL
      ? lost('ZIP-1', "This isn't an .ayr file: it isn't a ZIP.")
      : lost(
          'ZIP-6',
          "The file doesn't end with the end record of a ZIP. It is cut off, or has a comment or something else at its end."
        );
  const problems: Problem[] = [];
  const no = (rule: string, message: string, entry?: string) =>
    problems.push(error(rule, message, entry));
  const [disk, centralDisk, here, count] = [4, 6, 8, 10].map((at) => end.getUint16(at, true)) as [
    number,
    number,
    number,
    number,
  ];
  const [length, offset] = [end.getUint32(12, true), end.getUint32(16, true)];
  if (disk || centralDisk) no('ZIP-7', 'The ZIP is one of several parts.');
  if (here !== count) no('ZIP-6', 'The end record has two numbers of entries.');
  if (end.getUint16(20, true)) no('ZIP-6', 'The end record says that a comment follows.');
  if (offset + length !== size - END_SIZE) {
    const locator = Math.max(size - END_SIZE - 20, 0);
    return view(await source.read(locator, locator + 4)).getUint32(0, true) === LOCATOR_64
      ? lost('ZIP-9', "The file uses ZIP64, which the format doesn't have.")
      : lost(
          'ZIP-6',
          "The end record doesn't say where the list of the entries is, or something stands behind that list."
        );
  }
  if (count === 0xffff)
    no('ZIP-9', 'The end record points to ZIP64, or there are too many entries.');
  // The longest list that follows the rules. Nobody needs memory for a longer one.
  if (length > 2 ** 25) return lost('ZIP-6', 'The list of the entries is longer than it can be.');

  const records: Listed[] = [];
  const list = await source.read(offset, offset + length);
  const central = view(list);
  let at = 0;
  let next = 0;
  while (at < length) {
    if (at + 46 > length || central.getUint32(at, true) !== CENTRAL)
      return lost('ZIP-6', 'The list of the entries is damaged, or has something else in it.');
    const [named, extra, comment, first] = [28, 30, 32, 34].map((field) =>
      central.getUint16(at + field, true)
    ) as [number, number, number, number];
    const behind = at + 46 + named + extra + comment;
    if (behind > length) return lost('ZIP-6', 'The list of the entries is damaged.');
    const bytes = list.subarray(at + 46, at + 46 + named);
    const record: Listed = {
      ...fields(central, at + 8),
      offset: central.getUint32(at + 42, true),
      name: new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes),
      bytes,
    };
    const { name, flags, method, packedSize } = record;
    records.push(record);

    const folder = name === 'META-INF/';
    if (!same(new TextEncoder().encode(name), bytes))
      no('ZIP-11', "The name isn't in UTF-8.", name);
    else if (!folder) {
      const wrong = nameProblem(name);
      if (wrong) problems.push(wrong);
    }
    if (flags & 1) no('ZIP-7', 'The entry is encrypted.', name);
    else if (flags & 8)
      no('ZIP-7', 'The size of the entry stands behind its data, in a data descriptor.', name);
    else if (flags & ~FLAGS)
      no('ZIP-7', "The entry has flags that the format doesn't allow.", name);
    if (!(flags & UTF_8) && bytes.some((byte) => byte > 127))
      no('ZIP-7', "The entry doesn't say that its name is in UTF-8 (bit 11 of the flags).", name);
    if (method !== 0 && method !== 8)
      no(
        'ZIP-3',
        `The entry is packed with method ${method}. The format has only 0 (stored) and 8 (Deflate).`,
        name
      );
    if (method === 0 && packedSize !== record.size)
      no('ZIP-8', 'The entry is stored and has two sizes.', name);
    if (extra) no('ZIP-9', 'The entry has an extra field.', name);
    if (packedSize === 0xffffffff || record.size === 0xffffffff)
      no('ZIP-9', 'The entry has its size in ZIP64, or is too large.', name);
    if (comment) no('ZIP-7', 'The entry has a comment.', name);
    if (first) no('ZIP-7', 'The entry begins in another part of the ZIP.', name);
    const kind = central.getUint32(at + 38, true) >>> 28;
    if (kind !== 0 && kind !== 8 && !(folder && kind === 4))
      no('ZIP-5', "The entry isn't a regular file, but a folder, a link or something else.", name);
    if (folder && record.size) no('ZIP-5', 'The entry for the folder META-INF/ has content.', name);

    // Each begins where the one before ends. What a data descriptor or an extra field moves is said above.
    if (record.offset !== next && !problems.length)
      no('ZIP-6', "The entry doesn't begin where the one before it ends.", name);
    next = record.offset + 30 + named + packedSize;
    at = behind;
  }
  if (records.length !== count)
    no('ZIP-6', `The end record says ${count} entries, and there are ${records.length}.`);
  if (next !== offset && !problems.length)
    no('ZIP-6', 'Something stands between the last entry and the list of the entries.');
  return { records, problems };
}

/** Compares the header in front of an entry with the central directory (ZIP-8), and finds its data. */
export async function locate(
  source: Source,
  record: Listed
): Promise<{ entry: Entry; problems: Problem[] } | null> {
  const { name, bytes, offset } = record;
  if (offset + 30 > source.size) return null;
  const header = view(await source.read(offset, offset + 30));
  if (header.getUint32(0, true) !== LOCAL) return null;
  const problems: Problem[] = [];
  const [named, extra] = [header.getUint16(26, true), header.getUint16(28, true)];
  const at = offset + 30 + named + extra;
  if (at + record.packedSize > source.size) return null;
  if (!same(await source.read(offset + 30, offset + 30 + named), bytes))
    problems.push(
      error(
        'ZIP-8',
        'The entry has two names: one in front of it, and another in the list of the entries.',
        name
      )
    );
  const local = fields(header, 6);
  const other = (Object.keys(local) as (keyof Fields)[]).filter(
    (key) => local[key] !== record[key]
  );
  if (other.length)
    problems.push(
      error(
        'ZIP-8',
        "What stands in front of the entry isn't what the list of the entries says about it.",
        name
      )
    );
  if (extra) problems.push(error('ZIP-9', 'The entry has an extra field.', name));
  const { method, size, packedSize, crc } = record;
  return { entry: { name, stored: method === 0, size, packedSize, crc, at }, problems };
}

/** The content of an entry, or `null` when its data or its CRC-32 is wrong (ZIP-10). */
export async function unpack(source: Source, entry: Entry): Promise<Uint8Array | null> {
  const packed = await source.read(entry.at, entry.at + entry.packedSize);
  const bytes = entry.stored ? packed : await inflate(packed, entry.size);
  return bytes && bytes.length === entry.size && crc32(bytes) === entry.crc ? bytes : null;
}
