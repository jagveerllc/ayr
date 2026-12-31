// Pictures made of a formula, so that nobody has to ask where they come from.
import { crc32 } from 'node:zlib';
import { deflate, deflateRun } from './deflate.mjs';
import { pack } from './zip.mjs';

const big = (...values) => {
  const buffer = Buffer.alloc(values.length * 4);
  values.forEach((value, i) => buffer.writeUInt32BE(value, i * 4));
  return buffer;
};

const chunk = (type, data = Buffer.alloc(0)) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([big(data.length), body, big(crc32(body))]);
};

function adler32(data) {
  let a = 1;
  let b = 0;
  for (const byte of data) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return big(((b << 16) | a) >>> 0);
}

const zlib = (data, row) =>
  Buffer.concat([pack([0x0178, 2]), deflate(data, { row }), adler32(data)]);

const START = Buffer.from('\x89PNG\r\n\x1a\n', 'latin1');
const header = (width, height) =>
  chunk('IHDR', Buffer.concat([big(width, height), Buffer.from([1, 0, 0, 0, 0])]));

/** A PNG in black and white. `white(x, y)` says which it is, for blocks of 8 by 8 pixels. */
export function png(width, height, white = () => true) {
  const row = Math.ceil(width / 8);
  const data = Buffer.alloc((row + 1) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < row; x++)
      data[y * (row + 1) + 1 + x] = white(x, Math.floor(y / 8)) ? 255 : 0;
  return Buffer.concat([
    START,
    header(width, height),
    chunk('IDAT', zlib(data, row + 1)),
    chunk('IEND'),
  ]);
}

/** A PNG with two frames that follow each other. */
export function movingPng(width, height) {
  const data = Buffer.alloc((Math.ceil(width / 8) + 1) * height);
  const frame = (number) =>
    chunk(
      'fcTL',
      Buffer.concat([big(number, width, height, 0, 0), Buffer.from([0, 1, 0, 2, 0, 0])])
    );
  return Buffer.concat([
    START,
    header(width, height),
    chunk('acTL', big(2, 0)),
    frame(0),
    chunk('IDAT', zlib(data)),
    frame(1),
    chunk(
      'fdAT',
      Buffer.concat([big(2), zlib(data.map((_, i) => (i % (width / 8 + 1) ? 255 : 0)))])
    ),
    chunk('IEND'),
  ]);
}

/** A PNG with every pixel black, for sizes that nobody should unpack: about 1,000 bytes for each byte in the file. */
export function hugePng(width, height) {
  const length = (Math.ceil(width / 8) + 1) * height;
  // Adler-32 of zeros: the first sum stays 1, and the second one counts them.
  const sum = big((((length % 65521) << 16) | 1) >>> 0);
  const data = Buffer.concat([pack([0x0178, 2]), deflateRun(0, length), sum]);
  return Buffer.concat([START, header(width, height), chunk('IDAT', data), chunk('IEND')]);
}

/** The cover of every test work: a round window. */
export const COVER = png(1200, 632, (x, y) => (x - 75) ** 2 + (y - 39) ** 2 < 900);

/** A picture without colour as WebP or GIF, for the types only. */
export const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
