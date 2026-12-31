// Deflate (RFC 1951), written here so that every version of Node makes the same bytes. It also makes streams that are
// wrong on purpose. Not fast, and not for anything but the test collection.

/** Bits, the lowest first, as Deflate wants them. */
class Bits {
  bytes = [];
  held = 0;
  count = 0;
  add(value, length) {
    for (let bit = 0; bit < length; bit++) {
      this.held |= ((value >> bit) & 1) << this.count;
      if (++this.count === 8) this.align();
    }
  }
  align() {
    if (!this.count) return;
    this.bytes.push(this.held);
    this.held = this.count = 0;
  }
}

const LENGTHS = []; // the first length of each code from 257 on, and its extra bits
for (let code = 0, first = 3; code < 28; code++) {
  const extra = code < 8 ? 0 : (code >> 2) - 1;
  LENGTHS.push([first, extra]);
  first += 1 << extra;
}
LENGTHS.push([258, 0]);
const DISTANCES = [];
for (let code = 0, first = 1; code < 30; code++) {
  const extra = code < 4 ? 0 : (code >> 1) - 1;
  DISTANCES.push([first, extra]);
  first += 1 << extra;
}
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
const FIXED = {
  literals: Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)),
  distances: Array(30).fill(5),
};

const find = (table, value) => {
  let code = table.length - 1;
  while (table[code][0] > value) code--;
  return code;
};

/** The codes that belong to a list of code lengths, turned around because Deflate writes them from the top. */
function codes(lengths) {
  const next = [];
  for (let length = 1, code = 0; length <= 15; length++) {
    code = (code + (length > 1 ? lengths.filter((l) => l === length - 1).length : 0)) << 1;
    next[length] = code;
  }
  return lengths.map((length) => {
    if (!length) return null;
    const code = next[length]++;
    return parseInt(code.toString(2).padStart(length, '0').split('').reverse().join(''), 2);
  });
}

/** Code lengths by Huffman for how often each symbol is there. */
function huffman(counts) {
  const lengths = counts.map(() => 0);
  let trees = counts.flatMap((count, symbol) => (count ? [{ count, symbols: [symbol] }] : []));
  if (trees.length === 1) lengths[trees[0].symbols[0]] = 1;
  while (trees.length > 1) {
    trees.sort((a, b) => a.count - b.count || a.symbols[0] - b.symbols[0]);
    const [a, b, ...rest] = trees;
    const symbols = [...a.symbols, ...b.symbols];
    for (const symbol of symbols) lengths[symbol]++;
    trees = [{ count: a.count + b.count, symbols }, ...rest];
  }
  // Deflate has room for 15 bits. Counts that are closer to each other give shorter codes.
  if (Math.max(...lengths) > 15) return huffman(counts.map((count) => Math.ceil(count / 2)));
  return lengths;
}

/** Bytes, and repeats of what was there before: a number, or [length, distance]. `row` is a distance to try everywhere. */
function* tokens(data, row = 0) {
  const last = new Map();
  const repeat = (at, far) => {
    let length = 0;
    if (far > 0 && far <= Math.min(at, 32768))
      while (
        length < 258 &&
        at + length < data.length &&
        data[at + length - far] === data[at + length]
      )
        length++;
    return length;
  };
  for (let at = 0; at < data.length;) {
    let distance = row;
    let length = repeat(at, row);
    if (data.length - at >= 3) {
      const key = (data[at] << 16) | (data[at + 1] << 8) | data[at + 2];
      const near = at - (last.get(key) ?? at);
      if (repeat(at, near) > length) length = repeat(at, (distance = near));
      last.set(key, at);
    }
    if (length >= 3) {
      yield [length, distance];
      at += length;
    } else yield data[at++];
  }
}

function block(bits, parts, kind, final) {
  bits.add(final ? 1 : 0, 1);
  bits.add(kind === 'fixed' ? 1 : 2, 2);
  const symbols = parts.map((part) => {
    if (typeof part === 'number') return { code: part };
    const length = find(LENGTHS, part[0]);
    const distance = find(DISTANCES, part[1]);
    return {
      code: 257 + length,
      more: [part[0] - LENGTHS[length][0], LENGTHS[length][1]],
      distance,
      further: [part[1] - DISTANCES[distance][0], DISTANCES[distance][1]],
    };
  });
  symbols.push({ code: 256 });
  let { literals, distances } = FIXED;
  if (kind === 'dynamic') {
    const seen = Array(286).fill(0);
    const far = Array(30).fill(0);
    for (const { code, distance } of symbols) {
      seen[code]++;
      if (distance !== undefined) far[distance]++;
    }
    if (!far.some(Boolean)) far[0] = 1;
    literals = huffman(seen);
    distances = huffman(far);
    bits.add(286 - 257, 5);
    bits.add(30 - 1, 5);
    bits.add(19 - 4, 4);
    // The lengths 0 to 15 with four bits each, and no short forms for runs.
    const plain = Array.from({ length: 19 }, (_, symbol) => (symbol < 16 ? 4 : 0));
    for (const symbol of ORDER) bits.add(plain[symbol], 3);
    const plainCodes = codes(plain);
    for (const length of [...literals, ...distances]) bits.add(plainCodes[length], 4);
  }
  const literalCodes = codes(literals);
  const distanceCodes = codes(distances);
  for (const { code, more, distance, further } of symbols) {
    bits.add(literalCodes[code], literals[code]);
    if (!more) continue;
    bits.add(...more);
    bits.add(distanceCodes[distance], distances[distance]);
    bits.add(...further);
  }
}

/**
 * Packs bytes into blocks of one kind: `stored`, `fixed` or `dynamic`. `size` is the most bytes for one block,
 * `unfinished` leaves out the mark of the last one, and `row` is the length of a row in a picture.
 */
export function deflate(data, options = {}) {
  const { kind = 'dynamic', size = Infinity, unfinished = false, row } = options;
  const bits = new Bits();
  const step = Math.min(size, kind === 'stored' ? 65535 : 1 << 28);
  for (let at = 0; at === 0 || at < data.length; at += step) {
    const part = data.subarray(at, at + step);
    const final = !unfinished && at + step >= data.length;
    if (kind === 'stored') {
      bits.add(final ? 1 : 0, 3);
      bits.align();
      const length = part.length;
      bits.bytes.push(length & 255, length >> 8, ~length & 255, (~length >> 8) & 255);
      for (const byte of part) bits.bytes.push(byte);
    } else block(bits, [...tokens(part, row)], kind, final);
  }
  bits.align();
  return Buffer.from(bits.bytes);
}

/** A stream that unpacks to `length` times the same byte, at about 1,000 to 1. */
export function deflateRun(byte, length) {
  const parts = [byte];
  let left = length - 1;
  for (; left >= 258 + 3; left -= 258) parts.push([258, 1]);
  while (left > 258) {
    parts.push([left - 3, 1]);
    left = 3;
  }
  if (left >= 3) parts.push([left, 1]);
  else for (; left > 0; left--) parts.push(byte);
  const bits = new Bits();
  block(bits, parts, 'dynamic', true);
  bits.align();
  return Buffer.from(bits.bytes);
}

/** A stream with one repeat that reaches back further than there is anything. */
export function deflateTooFar() {
  const bits = new Bits();
  block(bits, [65, 66, 67, [10, 1000]], 'fixed', true);
  bits.align();
  return Buffer.from(bits.bytes);
}
