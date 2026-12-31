// Makes small works for the tests, as folders or as .ayr files.
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { crc32 } from 'node:zlib';

export const list = (more = {}) => ({
  format: '0.9',
  title: 'A test',
  version: '1.0.0',
  language: 'en',
  entry: 'index.html',
  ...more,
});

/** A page with this inside, and a script that greets the player and has `say` and `ask`. */
export const page = (html, script = '', { style = '', greets = true } = {}) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>A test</title>
<style>body { font: 18px sans-serif; } button { font: inherit; padding: 12px; } ${style}</style>
<body>${html}
<script>
  let port;
  let count = 0;
  const waiting = new Map();
  const say = (event, given = {}) => port?.postMessage({ event, with: given });
  const ask = (request, given = {}) =>
    new Promise((done) => {
      waiting.set(++count, done);
      port.postMessage({ id: count, request, with: given });
    });
  const heard = [];
  let welcome;
  addEventListener('message', ({ source, data, ports }) => {
    if (source !== parent || data?.ayr !== 'welcome' || port) return;
    welcome = data;
    port = ports[0];
    port.onmessage = ({ data }) => {
      if (!data.event) return waiting.get(data.id)(data);
      heard.push(data);
      if (data.event === 'closing') say('closed');
    };
    run();
  });
  ${greets ? "parent.postMessage({ ayr: 'hello', versions: [1] }, '*');" : ''}
  async function run() {
    say('ready');
    ${greets ? script : ''}
  }
  ${greets ? '' : script}
</script>
</body>
</html>`;

export async function folder(files, contents = {}) {
  const path = await mkdtemp(join(tmpdir(), 'ayr-work-'));
  for (const [name, text] of Object.entries({
    'ayr.json': JSON.stringify(list(contents)),
    ...files,
  })) {
    await mkdir(dirname(join(path, name)), { recursive: true });
    await writeFile(join(path, name), text);
  }
  return path;
}

/** A ZIP with these files, stored as they are. `change` can spoil the bytes after the sums were made. */
export function zip(files, change = (name, bytes) => bytes) {
  const parts = [];
  const directory = [];
  let at = 0;
  for (const [name, content] of files) {
    const bytes = Buffer.from(content);
    const title = Buffer.from(name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt32LE(crc32(bytes), 14);
    head.writeUInt32LE(bytes.length, 18);
    head.writeUInt32LE(bytes.length, 22);
    head.writeUInt16LE(title.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    head.copy(entry, 16, 14, 28);
    entry.writeUInt32LE(at, 42);
    directory.push(entry, title);
    parts.push(head, title, change(name, bytes));
    at += 30 + title.length + bytes.length;
  }
  const size = directory.reduce((sum, { length }) => sum + length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...directory, end]);
}

export async function file(files, { contents = {}, change, zipped = (entries) => entries } = {}) {
  const listed = Object.entries(files).map(([path, text]) => ({
    path,
    type: { html: 'text/html', js: 'text/javascript' }[path.split('.').at(-1)] ?? 'text/plain',
    size: Buffer.byteLength(text),
    sha256: createHash('sha256').update(text).digest('hex'),
  }));
  const entries = zipped([
    ['mimetype', 'application/ayr+zip'],
    ['ayr.json', JSON.stringify(list({ files: listed, ...contents }))],
    ...Object.entries(files),
  ]);
  const path = join(await mkdtemp(join(tmpdir(), 'ayr-file-')), 'work.ayr');
  await writeFile(path, zip(entries, change));
  return path;
}

/** Half a second of a tone as a WAV file, or as long as wanted. */
export function tone(seconds = 0.5) {
  const samples = Math.round(8000 * seconds);
  const wav = Buffer.alloc(44 + samples, 128);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples, 40);
  for (let i = 0; i < samples; i++) wav[44 + i] = 128 + Math.round(60 * Math.sin(i / 3));
  return wav;
}
