// The work that every test file is made from: one page and a cover, with a contents list that says the truth about them.
import { createHash } from 'node:crypto';
import { COVER } from './picture.mjs';
import { zip } from './zip.mjs';

/** The version of the specification that the collection is for. */
export const FORMAT = '1.0';
export const MEDIA_TYPE = 'application/vnd.ayrport.ayr+zip';

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');
export const json = (value) => JSON.stringify(value, null, 1);

/** The same ID for the same name, in the form of a random UUID. A tool gives a real work a random one. */
export function uuid(name) {
  const hex = sha256(name);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

const escape = (text) => text.replace(/[&<]/g, (c) => (c === '&' ? '&amp;' : '&lt;'));

export const page = (title, text) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escape(title)}</title>
<h1>${escape(title)}</h1>
<p>${escape(text)}
`;

const TYPES = {
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  txt: 'text/plain',
  json: 'application/json',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  wav: 'audio/wav',
  webm: 'video/webm',
  bin: 'application/octet-stream',
};

/** A contents list with everything that must be there. */
export const list = (test, more = {}) => ({
  format: FORMAT,
  id: uuid(test.id),
  version: '1.0.0',
  title: test.id,
  description: test.about,
  language: 'en',
  creators: [{ name: 'The test collection' }],
  cover: { file: 'media/cover.png', alt: 'A white circle on black' },
  entry: 'index.html',
  content: { audience: 'everyone', notes: [] },
  accessibility: {
    features: ['none'],
    hazards: ['none'],
    controls: ['fullKeyboardControl', 'fullMouseControl', 'fullTouchControl'],
  },
  ...more,
});

const inOrder = ([a], [b]) => {
  const last = (name) => (/^(source|META-INF)\//.test(name) ? 1 : 0);
  return last(a) - last(b) || Buffer.compare(Buffer.from(a), Buffer.from(b));
};

const unlisted = (name) => /^(source|META-INF)\//.test(name);

/**
 * The bytes of a test work. What differs from the plain one:
 *
 * - `files`: more files by their name, as data or as `{ data, type, list, zip }`. `list` has more members for the entry in
 *   the contents list, and `zip` changes the entry in the ZIP. `null` takes a file away.
 * - `list`: members of the contents list that replace the plain ones.
 * - `listed`: changes `files` of the contents list, which tell the truth before.
 * - `text`: makes the bytes of `ayr.json` from the list.
 * - `entries`: changes the entries of the ZIP, in their order.
 * - `zip`: what is around the entries (zip.mjs).
 */
export function work(test, change = {}) {
  const files = {
    'index.html': page(test.id, test.about),
    'media/cover.png': COVER,
    ...change.files,
  };
  const all = Object.entries(files)
    .filter(([, file]) => file !== null)
    .map(([name, file]) => {
      const { data, ...more } =
        typeof file === 'string' || Buffer.isBuffer(file) ? { data: file } : file;
      return [name, { data: Buffer.from(data), ...more }];
    })
    .sort(inOrder);
  const contents = list(test, change.list);
  contents.files = all
    .filter(([name]) => !unlisted(name))
    .map(([path, { data, type = TYPES[path.split('.').at(-1).toLowerCase()], list: more }]) => ({
      path,
      type,
      size: data.length,
      sha256: sha256(data),
      ...more,
    }));
  if (change.listed) contents.files = change.listed(contents.files);
  let entries = [
    { name: 'mimetype', data: MEDIA_TYPE },
    { name: 'ayr.json', data: (change.text ?? json)(contents) },
    ...all.map(([name, { data, zip: more }]) => ({
      name,
      data,
      method: /\.(html|css|js|txt|json|svg|wasm)$/.test(name) ? 8 : 0,
      ...more,
    })),
  ];
  if (change.entries) entries = change.entries(entries);
  return zip(entries, change.zip);
}

/** The bytes of a test. Its `change` is one for `work`, or makes one, and can end with `bytes`, which changes the whole file. */
export function build(test) {
  const change = typeof test.change === 'function' ? test.change(test) : test.change;
  const file = work(test, change);
  return change.bytes ? change.bytes(file) : file;
}

/** The source part for some files: the files themselves, and their list, which `write` can write in another way. */
export function source(files, change = (value) => value, write = (text) => text) {
  const found = Object.entries(files).map(([path, data]) => ({
    path,
    size: Buffer.byteLength(data),
    sha256: sha256(data),
  }));
  const text = write(json(change({ kind: 'web', files: found })));
  return {
    files: {
      'source/source.json': text,
      ...Object.fromEntries(Object.entries(files).map(([name, data]) => [`source/${name}`, data])),
    },
    list: { source: { sha256: sha256(text) } },
  };
}
