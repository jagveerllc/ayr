// Writes ZIPs byte by byte, right ones and wrong ones. Every field can be set to something that isn't true.
import { crc32 } from 'node:zlib';
import { deflate } from './deflate.mjs';

const FIELDS = {
  2: (buffer, value, at) => buffer.writeUInt16LE(value, at),
  4: (buffer, value, at) => buffer.writeUInt32LE(value, at),
  8: (buffer, value, at) => buffer.writeBigUInt64LE(BigInt(value), at),
};

/** Numbers of a given width, one after the other. Texts and buffers stay what they are. */
export function pack(...fields) {
  return Buffer.concat(
    fields.map((field) => {
      if (!Array.isArray(field)) return Buffer.from(field);
      const [value, width] = field;
      const buffer = Buffer.alloc(width);
      FIELDS[width](buffer, value, 0);
      return buffer;
    })
  );
}

const MAX16 = 0xffff;
const MAX32 = 0xffffffff;
export const DATE_1980 = 0x21;

/** An extra field: its number and what is in it. */
export const extra = (number, data) => pack([number, 2], [data.length, 2], data);

/**
 * An entry has a `name` and its `data`, and can have a `method` (0 or 8). Everything else follows from these, unless it is
 * given too: `packed` (the bytes in the file), `flags`, `crc`, `packedSize`, `size`, `time`, `date`, `extra`, `comment`,
 * `attributes`, `disk`, `offset`, `madeBy`, `needs`. In `local` and `central` they are set for one of the two headers.
 * `after` is put behind the data, and an entry that is `onlyListed` is in the central directory alone.
 */
function complete(entry) {
  const data = Buffer.from(entry.data ?? '');
  const packed = entry.packed ?? (entry.method === 8 ? deflate(data) : data);
  const name = Buffer.from(entry.name);
  const all = {
    method: 0,
    flags: name.some((byte) => byte > 127) ? 0x0800 : 0,
    crc: crc32(data),
    packedSize: packed.length,
    size: data.length,
    time: 0,
    date: DATE_1980,
    extra: Buffer.alloc(0),
    comment: Buffer.alloc(0),
    attributes: 0,
    internal: 0,
    disk: 0,
    madeBy: 20,
    needs: 20,
    ...entry,
    name,
    packed,
  };
  return { ...all, local: { ...all, ...entry.local }, central: { ...all, ...entry.central } };
}

const localHeader = (e) =>
  pack(
    'PK\x03\x04',
    ...[e.needs, e.flags, e.method, e.time, e.date].map((value) => [value, 2]),
    ...[e.crc, e.packedSize, e.size].map((value) => [value, 4]),
    ...[Buffer.byteLength(e.name), e.extra.length].map((value) => [value, 2]),
    e.name,
    e.extra
  );

const centralHeader = (e, offset) =>
  pack(
    'PK\x01\x02',
    ...[e.madeBy, e.needs, e.flags, e.method, e.time, e.date].map((value) => [value, 2]),
    ...[e.crc, e.packedSize, e.size].map((value) => [value, 4]),
    ...[
      Buffer.byteLength(e.name),
      e.extra.length,
      Buffer.byteLength(e.comment),
      e.disk,
      e.internal,
    ].map((value) => [value, 2]),
    [e.attributes, 4],
    [e.offset ?? offset, 4],
    e.name,
    e.extra,
    e.comment
  );

/** The end record, with the fields that are given instead of the true ones. */
export function endRecord({ entries, size, offset, comment = '', ...fields }) {
  const all = { disk: 0, centralDisk: 0, entriesHere: entries, ...fields };
  return pack(
    'PK\x05\x06',
    ...[all.disk, all.centralDisk, all.entriesHere, entries].map((value) => [value, 2]),
    [size, 4],
    [offset, 4],
    [Buffer.byteLength(comment), 2],
    comment
  );
}

/** ZIP64's end record and what points to it. */
const end64 = ({ entries, size, offset }) =>
  pack(
    'PK\x06\x06',
    [44, 8],
    [45, 2],
    [45, 2],
    [0, 4],
    [0, 4],
    [entries, 8],
    [entries, 8],
    [size, 8],
    [offset, 8],
    'PK\x06\x07',
    [0, 4],
    [offset + size, 8],
    [1, 4]
  );

/**
 * The options change what is around the entries: `before` (first bytes), `gap` (in front of the central directory),
 * `central` (what is listed, from the completed entries), `afterCentral`, `zip64`, `end` (fields of the end record) and
 * `after` (last bytes).
 */
export function zip(entries, options = {}) {
  const parts = [Buffer.from(options.before ?? '')];
  let at = parts[0].length;
  const add = (part) => {
    parts.push(part);
    at += part.length;
  };
  const all = entries.map(complete);
  for (const entry of all) {
    if (entry.onlyListed) continue;
    entry.start = at;
    add(localHeader(entry.local));
    add(entry.packed);
    if (entry.after) add(entry.after);
  }
  if (options.gap) add(Buffer.from(options.gap));
  const offset = at;
  const listed = options.central?.(all) ?? all;
  for (const entry of listed) add(centralHeader(entry.central, entry.start));
  const size = at - offset;
  if (options.afterCentral) add(Buffer.from(options.afterCentral));
  const end = { entries: listed.length, size, offset };
  if (options.zip64 || listed.length > MAX16) {
    add(end64(end));
    if (listed.length > MAX16) Object.assign(end, { entries: MAX16, size: MAX32, offset: MAX32 });
  }
  add(endRecord({ ...end, ...options.end }));
  if (options.after) add(Buffer.from(options.after));
  return Buffer.concat(parts);
}
