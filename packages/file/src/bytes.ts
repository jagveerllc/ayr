// Where the bytes of a file come from, and what a ZIP does with them: Deflate, CRC-32 and SHA-256. All of it is there in
// every browser and in Node.

/** Something to read a file from piece by piece, such as a file on a disk. */
export interface Source {
  readonly size: number;
  /** The bytes from `from` up to `to`, which is never beyond the size. */
  read(from: number, to: number): Promise<Uint8Array>;
}

export function sourceOf(input: Blob | Uint8Array | Source): Source {
  if (input instanceof Uint8Array)
    return { size: input.length, read: async (from, to) => input.subarray(from, to) };
  if (input instanceof Blob)
    return {
      size: input.size,
      read: async (from, to) => new Uint8Array(await input.slice(from, to).arrayBuffer()),
    };
  return input;
}

/** How much of something large is looked at in one go. */
export const PIECE = 2 ** 20;

const AHEAD = 2 ** 14;

/** Reads a little ahead, because the headers of small entries stand close to each other. */
export function readAhead(source: Source): Source {
  let [start, bytes] = [0, new Uint8Array()];
  return {
    size: source.size,
    async read(from, to) {
      if (to - from > AHEAD) return source.read(from, to);
      if (from < start || to > start + bytes.length)
        [start, bytes] = [
          from,
          new Uint8Array(await source.read(from, Math.min(from + AHEAD, source.size))),
        ];
      return bytes.subarray(from - start, to - start);
    },
  };
}

const TABLE = new Int32Array(256).map((_, byte) => {
  for (let bit = 0; bit < 8; bit++) byte = byte & 1 ? (byte >>> 1) ^ 0xedb88320 : byte >>> 1;
  return byte;
});

/** `before` is that of the bytes in front of these. */
export function crc32(bytes: Uint8Array, before = 0): number {
  let crc = ~before;
  for (let i = 0; i < bytes.length; i++) crc = TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  return ~crc >>> 0;
}

export async function sha256(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * What Deflate data unpacks to, when it is right, ends with its last byte and gives exactly `size` bytes, and `null` when
 * not (ZIP-10). It stops as soon as there is more than `size` (ZIP-18).
 */
export async function inflate(packed: Uint8Array, size: number): Promise<Uint8Array | null> {
  const bytes = await decompress(packed, size);
  if (!bytes) return null;
  // Some versions of Node say nothing about bytes behind the last block. There, the data without its last byte is right too.
  stopsAtTheEnd ??= (await decompress(new Uint8Array([3, 0, 0]), 0)) === null;
  if (!stopsAtTheEnd && (await decompress(packed.subarray(0, -1), size))) return null;
  return bytes;
}

let stopsAtTheEnd: boolean | undefined;

async function decompress(packed: Uint8Array, size: number): Promise<Uint8Array | null> {
  // Deflate makes at most 1,032 bytes of one, so no memory is set aside for a size that can't be true.
  if (size > packed.length * 1032) return null;
  const reader = new Blob([packed as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const bytes = new Uint8Array(size);
  let at = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return at === size ? bytes : null;
      if (at + value.length > size) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, at);
      at += value.length;
    }
  } catch {
    return null;
  }
}
