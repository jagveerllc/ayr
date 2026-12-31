// Makes small works for the tests, as folders or as .ayr files.
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pack } from '@jagveerllc/ayrport-file';
import { COVER } from '../../../tests/make/picture.mjs';

export const list = (more = {}) => ({
  format: '0.9',
  title: 'A test',
  version: '1.0.0',
  language: 'en',
  entry: 'index.html',
  ...more,
});

/** What a contents list needs besides before the work can be packed. */
export const FINISHED = {
  id: '3b1f8a52-7c4e-4d0a-9f26-5e8c1a7d4b90',
  description: 'A work for a test.',
  creators: [{ name: 'Mara Example' }],
  cover: { file: 'cover.png', alt: 'A white circle on black' },
};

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

/** The files of the example in the SDK's guide, and the SDK. */
export async function example() {
  const sdk = new URL('../../sdk/', import.meta.url);
  const guide = await readFile(new URL('README.md', sdk), 'utf8');
  const [html, main] = ['html', 'js'].map(
    (kind) => new RegExp('```' + kind + '\n(.*?)```', 's').exec(guide)[1]
  );
  const script = await readFile(new URL('dist/ayrport.js', sdk), 'utf8');
  return { 'index.html': html, 'main.js': main, 'ayrport.js': script };
}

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

/** An .ayr file with these files. `spoil` is a text in it and another one that takes its place after the packing. */
export async function file(files, { contents = {}, spoil } = {}) {
  const all = {
    'ayr.json': JSON.stringify(list({ ...FINISHED, ...contents })),
    'cover.png': COVER,
    ...files,
  };
  const { parts, problems } = await pack(
    Object.entries(all).map(([name, text]) => ({ name, read: () => Buffer.from(text) }))
  );
  if (!parts) throw new Error(JSON.stringify(problems));
  const bytes = Buffer.concat(parts);
  if (spoil) bytes.write(spoil[1], bytes.indexOf(spoil[0]));
  const path = join(await mkdtemp(join(tmpdir(), 'ayr-file-')), 'work.ayr');
  await writeFile(path, bytes);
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
