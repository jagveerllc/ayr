// Fetches Godot for the tests of packages/godot, on Linux with an x86-64 processor, and prints where it is:
//
//   GODOT=$(node tools/godot.mjs) npm test
//
// Of the export templates, which have more than a gigabyte, it takes only the two for browsers. Everything goes into
// node_modules/.cache/godot, also what Godot writes for itself.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const VERSION = '4.7.2';
const RELEASE = `https://github.com/godotengine/godot/releases/download/${VERSION}-stable/Godot_v${VERSION}-stable`;
const PROGRAM = `Godot_v${VERSION}-stable_linux.x86_64`;
const TEMPLATES = `editor_data/export_templates/${VERSION}.stable`;

/** The archive, the file in it, where it goes and the SHA-256 it has to have. */
const FILES = [
  [
    `${RELEASE}_linux.x86_64.zip`,
    PROGRAM,
    PROGRAM,
    '8d106cbe6144c2dc7e881d61d2429c1a8a76e6b22ef48bd5e48dcf934953f71e',
  ],
  [
    `${RELEASE}_export_templates.tpz`,
    'templates/web_nothreads_release.zip',
    `${TEMPLATES}/web_nothreads_release.zip`,
    'd3ee2f08cef0cf3cf6678a6355a92a8db48ccdd35cbd2e8bfd5f0e8a0b4032a0',
  ],
  [
    `${RELEASE}_export_templates.tpz`,
    'templates/web_nothreads_debug.zip',
    `${TEMPLATES}/web_nothreads_debug.zip`,
    '08962aefef811b603541d7951ac67ef00413aad2d978855183c28adee98f626a',
  ],
];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** The bytes of a file on the internet from the first to the last of these numbers, and how many it has. */
async function part(address, first, last) {
  const answer = await fetch(address, { headers: { Range: `bytes=${first}-${last}` } });
  if (answer.status !== 206) throw new Error(`${address} answers ${answer.status}`);
  const bytes = Buffer.from(await answer.arrayBuffer());
  return { bytes, all: Number(answer.headers.get('Content-Range').split('/')[1]) };
}

/** One file of a ZIP archive, without the rest of it. The hash is checked afterwards, so this trusts what it reads. */
async function fileOf(address, name) {
  const { all } = await part(address, 0, 0);
  const { bytes: end } = await part(address, Math.max(0, all - 66000), all - 1);
  const last = end.lastIndexOf('PK\x05\x06', undefined, 'latin1');
  const [size, start] = [end.readUInt32LE(last + 12), end.readUInt32LE(last + 16)];
  const { bytes: directory } = await part(address, start, start + size - 1);
  for (let at = 0; at < directory.length;) {
    const [packed, long, extra, note] = [
      directory.readUInt32LE(at + 20),
      directory.readUInt16LE(at + 28),
      directory.readUInt16LE(at + 30),
      directory.readUInt16LE(at + 32),
    ];
    if (directory.toString('utf8', at + 46, at + 46 + long) === name) {
      const offset = directory.readUInt32LE(at + 42);
      const { bytes: head } = await part(address, offset, offset + 29);
      const from = offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
      const { bytes } = await part(address, from, from + packed - 1);
      return directory.readUInt16LE(at + 10) === 8 ? inflateRawSync(bytes) : bytes;
    }
    at += 46 + long + extra + note;
  }
  throw new Error(`${address} has no ${name}`);
}

const folder = fileURLToPath(new URL(`../node_modules/.cache/godot/${VERSION}/`, import.meta.url));
for (const [address, name, to, hash] of FILES) {
  const path = join(folder, to);
  if (existsSync(path) && sha256(readFileSync(path)) === hash) continue;
  const bytes = await fileOf(address, name);
  if (sha256(bytes) !== hash) throw new Error(`${name} of ${address} isn't the file it was`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.new`, bytes, { mode: 0o755 });
  renameSync(`${path}.new`, path);
}
// With this file beside it, Godot keeps its settings and templates in this folder and not in that of the person.
writeFileSync(join(folder, '._sc_'), '');
console.log(join(folder, PROGRAM));
