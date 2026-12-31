// Files for the rules in container.md, and those of security.md that a file alone can test.
import { readFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { deflate, deflateRun, deflateTooFar } from './deflate.mjs';
import { png } from './picture.mjs';
import { MEDIA_TYPE, build, page, sha256, source, work } from './work.mjs';
import { endRecord, extra, pack } from './zip.mjs';

const LIMITS = JSON.parse(readFileSync(new URL('../limits.json', import.meta.url), 'utf8'));

/** A file that is right: a reader opens it. */
export const right = (id, rules, about, change, more) => ({
  id,
  rules,
  about,
  valid: true,
  answer: ['open'],
  ...more,
  change,
});

/** A file with one fault: a reader refuses it, unless `more` says something else. */
export const wrong = (id, rules, about, change, more) => ({
  id,
  rules,
  about,
  valid: false,
  answer: ['refuse'],
  ...more,
  change,
});

/** Changes one entry of the ZIP. */
const on = (name, fields) => (entries) =>
  entries.map((entry) => (entry.name === name ? { ...entry, ...fields } : entry));
const PAGE = 'index.html';
const REGULAR = 0o100644 * 0x10000;

/** 100 lines, for an entry that Deflate makes smaller. */
const TEXT = Array.from({ length: 100 }, (_, i) => `This is line ${i + 1}.\n`).join('');
/** A second or so of nothing. Its type is what counts. */
const SOUND = Buffer.concat([
  pack('RIFF', [836, 4], 'WAVEfmt ', [16, 4], [1, 2], [1, 2], [8000, 4], [8000, 4], [1, 2], [8, 2]),
  pack('data', [800, 4], Buffer.alloc(800, 128)),
]);

const withName = (name, more) => ({
  files: { [name]: { data: 'A file.', type: 'text/plain' } },
  ...more,
});
/** One more entry in the ZIP that isn't in the contents list. */
const plus = (entry) => (entries) => [...entries, { data: '', ...entry }];
const raw = (id, rules, about, bytes, shown) =>
  wrong(id, rules, about, {
    files: {
      [shown]: { data: 'A file.', type: 'text/plain', zip: { name: bytes, flags: 0x0800 } },
    },
  });

const packed = (packedData, data, fields = {}) => ({
  files: { 'text.txt': { data, zip: { method: 8, packed: packedData, ...fields } } },
});
const DAMAGED = { answer: ['damaged'], entry: 'text.txt' };

export const container = [
  right(
    'right-small',
    ['ZIP-1', 'ZIP-2', 'ZIP-6', 'LIST-1', 'LIST-2'],
    'The smallest work: one page, one cover, and only the members that must be there.',
    {}
  ),
  right('right-stored', ['ZIP-3'], 'Every entry is stored.', {
    entries: (entries) => entries.map((entry) => ({ ...entry, method: 0 })),
  }),
  right(
    'right-deflate-stored',
    ['ZIP-3', 'ZIP-10'],
    'The Deflate data of text.txt has blocks without compression.',
    packed(deflate(Buffer.from(TEXT), { kind: 'stored', size: 500 }), TEXT)
  ),
  right(
    'right-deflate-fixed',
    ['ZIP-3', 'ZIP-10'],
    'The Deflate data of text.txt has blocks with the fixed codes.',
    packed(deflate(Buffer.from(TEXT), { kind: 'fixed', size: 500 }), TEXT)
  ),
  right(
    'right-deflate-dynamic',
    ['ZIP-3', 'ZIP-10'],
    'The Deflate data of text.txt has blocks with codes of their own.',
    packed(deflate(Buffer.from(TEXT), { kind: 'dynamic', size: 500 }), TEXT)
  ),
  right(
    'right-empty',
    ['ZIP-10'],
    'Two files have no bytes. One is stored, and the other is two bytes of Deflate data.',
    {
      files: {
        'empty.txt': { data: '', zip: { method: 0 } },
        'empty-too.txt': {
          data: '',
          zip: { method: 8, packed: deflate(Buffer.alloc(0), { kind: 'fixed' }) },
        },
      },
    }
  ),
  right(
    'right-order',
    ['ZIP-6', 'ZIP-21'],
    'The entries after the second are in another order than a tool would write.',
    {
      ...source({ 'a.txt': 'A' }),
      entries: ([first, second, ...rest]) => [first, second, ...rest.reverse()],
    }
  ),
  right(
    'right-times',
    ['ZIP-10'],
    'Times, version numbers and the lower attributes are set, and differ between the two headers. Readers ignore them.',
    {
      entries: on(PAGE, {
        local: { time: 0x6b2a, date: 0x5d9f, needs: 10 },
        central: {
          time: 1,
          date: 0x5d9e,
          needs: 45,
          madeBy: 0x033f,
          internal: 1,
          attributes: REGULAR + 0x20,
        },
      }),
    }
  ),
  right(
    'right-modes',
    ['ZIP-5'],
    'The attributes say that two entries are regular files, with the Unix modes 644 and 755.',
    {
      entries: (entries) =>
        on(PAGE, { attributes: REGULAR })(
          on('ayr.json', { attributes: 0o100755 * 0x10000 })(entries)
        ),
    }
  ),
  right(
    'right-mode-only',
    ['ZIP-5'],
    'The attributes have the Unix mode 600 without a type of file, and the bits of DOS for hidden and read-only.',
    {
      entries: on(PAGE, { attributes: 0o000600 * 0x10000 + 3 }),
    }
  ),
  right(
    'right-level-flags',
    ['ZIP-7'],
    'The bits 1 and 2 of the flags say how hard the tool tried. They are set for a compressed and for a stored entry.',
    {
      entries: (entries) => on(PAGE, { flags: 2 })(on('media/cover.png', { flags: 6 })(entries)),
    }
  ),
  right(
    'right-names',
    ['ZIP-7', 'ZIP-11', 'ZIP-12'],
    'Names have spaces, signs, letters of several scripts and a moon.',
    {
      files: Object.fromEntries(
        [
          "a b/(1) 'x' & [y] + {z}, ~=@!$;^`.txt",
          'Größe/日本語/Ελλάδα.txt',
          '.hidden',
          'moon 🌙.txt',
          'no-extension',
        ].map((name) => [name, { data: name, type: 'text/plain' }])
      ),
    }
  ),
  right('right-name-flag', ['ZIP-7'], 'Bit 11 is set for a name that has only ASCII.', {
    entries: on(PAGE, { flags: 0x0800 }),
  }),
  right(
    'right-folder-case',
    ['ZIP-14'],
    'Two folders differ only in case, and the files in them have other names.',
    {
      files: { 'Media/a.txt': 'A', 'texts/b.txt': 'B', 'Texts/c.txt': 'C' },
    }
  ),
  right(
    'right-meta-inf',
    ['ZIP-5', 'ZIP-15', 'LIST-3', 'SEC-16'],
    'There is a folder entry META-INF/ and a file in it that no reader knows.',
    {
      files: { 'META-INF/unknown.txt': 'Nobody knows what this is for.' },
      entries: (entries) => [
        ...entries.slice(0, -1),
        { name: 'META-INF/', data: '', attributes: 0o040755 * 0x10000 + 0x10 },
        entries.at(-1),
      ],
    }
  ),
  right('right-inner-names', ['ZIP-15'], 'Names that have a meaning at the root are in a folder.', {
    files: {
      'inner/ayr.json': '{}',
      'inner/mimetype': { data: 'x', type: 'text/plain' },
      'inner/source/a.txt': 'A',
      'inner/__ayr/b.txt': 'B',
    },
  }),
  right('right-sound', ['ZIP-3'], 'A sound is stored.', { files: { 'sound.wav': SOUND } }),

  // ZIP-1 and ZIP-2
  wrong('zip-1-second', ['ZIP-1', 'ZIP-2'], 'ayr.json is first and mimetype second.', {
    entries: ([a, b, ...rest]) => [b, a, ...rest],
  }),
  wrong('zip-1-missing', ['ZIP-1', 'ZIP-2'], 'There is no mimetype.', {
    entries: (entries) => entries.slice(1),
  }),
  wrong('zip-1-deflated', ['ZIP-1'], 'mimetype is compressed.', {
    entries: on('mimetype', { method: 8 }),
  }),
  wrong('zip-1-line-break', ['ZIP-1'], 'mimetype ends with a line break.', {
    entries: on('mimetype', { data: MEDIA_TYPE + '\n' }),
  }),
  wrong('zip-1-other-type', ['ZIP-1'], 'mimetype has another media type.', {
    entries: on('mimetype', { data: 'application/zip' }),
  }),
  wrong(
    'zip-1-same-length',
    ['ZIP-1'],
    'mimetype has another media type that is as long as ours.',
    {
      entries: on('mimetype', { data: MEDIA_TYPE.replace('+', '-') }),
    }
  ),
  wrong('zip-1-parameter', ['ZIP-1'], 'mimetype has a parameter behind the media type.', {
    entries: on('mimetype', { data: MEDIA_TYPE + ';version=1' }),
  }),
  wrong('zip-1-case', ['ZIP-1', 'ZIP-15'], 'The first entry is called Mimetype.', {
    entries: on('mimetype', { name: 'Mimetype' }),
  }),
  wrong('zip-2-third', ['ZIP-2'], 'ayr.json is the third entry.', {
    entries: ([a, b, c, ...rest]) => [a, c, b, ...rest],
  }),
  wrong('zip-2-missing', ['ZIP-2'], 'There is no ayr.json.', {
    entries: ([a, , ...rest]) => [a, ...rest],
  }),
  wrong('zip-2-deflated', ['ZIP-2'], 'ayr.json is compressed.', {
    entries: on('ayr.json', { method: 8 }),
  }),
  wrong('zip-2-case', ['ZIP-2', 'ZIP-15'], 'The second entry is called AYR.json.', {
    entries: on('ayr.json', { name: 'AYR.json' }),
  }),

  // ZIP-3 to ZIP-5
  ...[
    [9, 'Deflate64'],
    [12, 'bzip2'],
    [14, 'LZMA'],
    [93, 'Zstandard'],
  ].map(([method, name]) =>
    wrong(
      `zip-3-method-${method}`,
      ['ZIP-3'],
      `text.txt says that it is compressed with method ${method} (${name}).`,
      packed(deflate(Buffer.from(TEXT)), TEXT, { method })
    )
  ),
  wrong('zip-3-sound', ['ZIP-3'], 'A sound is compressed.', {
    files: { 'sound.wav': { data: SOUND, zip: { method: 8 } } },
  }),
  wrong('zip-3-film', ['ZIP-3'], 'An entry with the type video/webm is compressed.', {
    files: { 'film.webm': { data: Buffer.alloc(200), zip: { method: 8 } } },
  }),
  right(
    'zip-4-picture',
    ['ZIP-4'],
    'A PNG is compressed a second time.',
    { entries: on('media/cover.png', { method: 8 }) },
    { advice: true }
  ),
  wrong('zip-5-folder', ['ZIP-5', 'ZIP-11', 'LIST-3'], 'There is an entry for the folder media/.', {
    entries: plus({ name: 'media/', attributes: 0x10 }),
  }),
  wrong('zip-5-meta-inf', ['ZIP-5', 'ZIP-11'], 'The folder entry META-INF/ has content.', {
    entries: plus({ name: 'META-INF/', data: 'Something' }),
  }),
  ...[
    ['link', 0o120777, 'a symbolic link'],
    ['folder-mode', 0o040755, 'a folder'],
    ['device', 0o020666, 'a device'],
    ['pipe', 0o010644, 'a named pipe'],
  ].map(([name, mode, is]) =>
    wrong(`zip-5-${name}`, ['ZIP-5'], `The attributes say that index.html is ${is}.`, {
      entries: on(PAGE, { attributes: mode * 0x10000 }),
    })
  ),
  ...[
    ['link', 0o120777, 'a symbolic link'],
    ['device', 0o020666, 'a device'],
  ].map(([name, mode, is]) =>
    wrong(
      `zip-5-meta-inf-${name}`,
      ['ZIP-5'],
      `The attributes of META-INF/a.txt say that it is ${is}. The contents list has nothing of this folder.`,
      {
        files: { 'META-INF/a.txt': 'A' },
        entries: on('META-INF/a.txt', { attributes: mode * 0x10000 }),
      }
    )
  ),

  // ZIP-6: exactly one reading
  wrong(
    'zip-6-before',
    ['ZIP-6'],
    'There are bytes before the first entry, and every offset counts them.',
    { zip: { before: '#!/bin/sh\n' } }
  ),
  wrong(
    'zip-6-before-old-offsets',
    ['ZIP-6'],
    'There are bytes before the first entry, and the offsets are the old ones.',
    { bytes: (file) => Buffer.concat([Buffer.from('#!/bin/sh\n'), file]) }
  ),
  wrong('zip-6-gap', ['ZIP-6'], 'There are bytes between two entries.', {
    entries: on(PAGE, { after: Buffer.from('between') }),
  }),
  wrong(
    'zip-6-hidden-entry',
    ['ZIP-6'],
    'Between two entries is one more, and the central directory leaves it out.',
    {
      entries: plus({
        name: 'hidden.html',
        data: page('Hidden', 'A checker that reads only the central directory never sees this.'),
      }),
      zip: { central: (entries) => entries.filter(({ name }) => String(name) !== 'hidden.html') },
    }
  ),
  wrong(
    'zip-6-gap-before-central',
    ['ZIP-6'],
    'There are bytes between the last entry and the central directory.',
    { zip: { gap: 'between' } }
  ),
  wrong(
    'zip-6-gap-after-central',
    ['ZIP-6'],
    'There are bytes between the central directory and the end record.',
    { zip: { afterCentral: 'between' } }
  ),
  wrong('zip-6-after', ['ZIP-6'], 'There are four zero bytes after the end record.', {
    zip: { after: Buffer.alloc(4) },
  }),
  wrong(
    'zip-6-order',
    ['ZIP-6'],
    'The central directory lists the last two entries in the other order.',
    {
      zip: { central: (entries) => [...entries.slice(0, -2), entries.at(-1), entries.at(-2)] },
    }
  ),
  wrong(
    'zip-6-listed-twice',
    ['ZIP-6', 'ZIP-14'],
    'The central directory lists index.html twice, at the same place.',
    {
      zip: {
        central: (entries) =>
          entries.flatMap((entry) => (String(entry.name) === PAGE ? [entry, entry] : [entry])),
      },
    }
  ),
  wrong('zip-6-inside', ['ZIP-6'], 'inner.txt begins inside the data of outer.bin.', inside()),
  wrong(
    'zip-6-two-works',
    ['ZIP-6'],
    'There are two complete works, one behind the other. Who reads from the start finds the first, and who reads from the end the second.',
    (test) => ({
      zip: { before: work({ ...test, about: 'This is the first work.' }) },
    })
  ),
  ...[
    [
      'count',
      'number of entries',
      (end) => ({ entries: end.entries - 1, entriesHere: end.entries - 1 }),
      'one too low',
    ],
    [
      'count-more',
      'number of entries',
      (end) => ({ entries: end.entries + 1, entriesHere: end.entries + 1 }),
      'one too high',
    ],
    ['count-here', 'number of entries on this disk', (end) => ({ entriesHere: end.entries - 1 })],
    ['size', 'size of the central directory', (end) => ({ size: end.size - 1 })],
    ['offset', 'offset of the central directory', (end) => ({ offset: end.offset + 1 })],
  ].map(([name, field, change, how = 'wrong by one']) =>
    wrong(`zip-6-end-${name}`, ['ZIP-6'], `The ${field} in the end record is ${how}.`, {
      bytes: (file) => changeEnd(file, change),
    })
  ),
  ...[
    ['local', 'PK\x03\x04', 'header of the last entry'],
    ['central', 'PK\x01\x02', 'last record of the central directory'],
    ['end', 'PK\x05\x06', 'end record'],
  ].map(([name, signature, what]) =>
    wrong(`zip-6-signature-${name}`, ['ZIP-6'], `The ${what} begins with PK and two zeros.`, {
      bytes: (file) => {
        file.writeUInt16LE(0, file.lastIndexOf(signature) + 2);
        return file;
      },
    })
  ),
  wrong(
    'zip-6-cut',
    ['ZIP-6'],
    'The second half of the file is missing, as after a download that stopped.',
    { bytes: (file) => file.subarray(0, file.length >> 1) }
  ),
  wrong(
    'zip-6-offset',
    ['ZIP-6'],
    'The central directory says that text.txt begins where index.html does.',
    {
      files: { 'text.txt': TEXT },
      zip: {
        central: (entries) =>
          entries.map((entry) =>
            String(entry.name) === 'text.txt'
              ? { ...entry, start: entries.find(({ name }) => String(name) === PAGE).start }
              : entry
          ),
      },
    }
  ),

  // ZIP-7
  ...[
    [0, 'encrypted'],
    [3, 'followed by a data descriptor, which is there'],
    [4, 'compressed with a method that nobody has'],
    [5, 'a patch'],
    [6, 'encrypted with a strong method'],
    [7, 'something that ZIP has no meaning for'],
    [13, 'listed in an encrypted directory'],
    [15, 'something that ZIP has no meaning for'],
  ].map(([bit, meaning]) =>
    wrong(
      `zip-7-flag-${bit}`,
      ['ZIP-7'],
      `Bit ${bit} of the flags says that index.html is ${meaning}.`,
      {
        entries: (entries) =>
          on(
            PAGE,
            flagged(
              entries.find(({ name }) => name === PAGE),
              bit
            )
          )(entries),
      }
    )
  ),
  wrong(
    'zip-7-flag-3-alone',
    ['ZIP-7'],
    'Bit 3 of the flags says that a data descriptor follows index.html, and there is none.',
    { entries: on(PAGE, { flags: 1 << 3 }) }
  ),
  wrong('zip-7-comment', ['ZIP-7', 'ZIP-6'], 'The file has a comment.', {
    zip: { end: { comment: 'Hello' } },
  }),
  wrong(
    'zip-7-comment-end',
    ['ZIP-7', 'ZIP-6'],
    'The file has a comment that looks like an end record without entries.',
    { zip: { end: { comment: endRecord({ entries: 0, size: 0, offset: 0 }) } } }
  ),
  wrong('zip-7-entry-comment', ['ZIP-7'], 'index.html has a comment.', {
    entries: on(PAGE, { comment: 'Hello' }),
  }),
  wrong(
    'zip-7-disk',
    ['ZIP-7'],
    'The end record says that this is the second part of a file in parts.',
    { zip: { end: { disk: 1, centralDisk: 1 } } }
  ),
  wrong(
    'zip-7-disk-end',
    ['ZIP-7'],
    'The end record says that it is in the second part, and that the central directory begins in the first.',
    { zip: { end: { disk: 1 } } }
  ),
  wrong(
    'zip-7-disk-central',
    ['ZIP-7'],
    'The end record says that it is in the first part, and that the central directory begins in the second.',
    { zip: { end: { centralDisk: 1 } } }
  ),
  wrong(
    'zip-7-entry-disk',
    ['ZIP-7'],
    'The central directory says that index.html is in the second part.',
    { entries: on(PAGE, { disk: 1 }) }
  ),
  wrong(
    'zip-7-signature',
    ['ZIP-7', 'ZIP-6'],
    "A digital signature of ZIP's own is behind the central directory.",
    { zip: { afterCentral: pack('PK\x05\x05', [4, 2], 'none') } }
  ),
  wrong('zip-7-no-flag', ['ZIP-7'], 'Bit 11 is missing for the name größe.txt.', {
    files: { 'größe.txt': { data: 'A file.', zip: { flags: 0 } } },
  }),

  // ZIP-8: the local header says something else than the central directory
  ...[
    ['name', 'name', { name: 'Index.html' }],
    ['flags', 'flags', { flags: 0x0800 }],
    ['method', 'method', { method: 0 }],
    ['crc', 'CRC-32', { crc: 0 }],
    ['packed-size', 'compressed size', { packedSize: 1 }],
    ['size', 'size', { size: 1 }],
  ].map(([name, field, local]) =>
    wrong(
      `zip-8-${name}`,
      ['ZIP-8'],
      `The local header of index.html has another ${field} than the central directory.`,
      { entries: on(PAGE, { local }) }
    )
  ),

  wrong(
    'zip-8-stored-sizes',
    ['ZIP-8'],
    'cover.png is stored, and its size isn’t its compressed size.',
    {
      entries: (entries) =>
        entries.map((entry) =>
          entry.name === 'media/cover.png' ? { ...entry, size: entry.data.length + 1 } : entry
        ),
      listed: (files) =>
        files.map((file) =>
          file.path === 'media/cover.png' ? { ...file, size: file.size + 1 } : file
        ),
    }
  ),

  // ZIP-9
  wrong('zip-9-time-local', ['ZIP-9'], 'The local header has an extra field with a time.', {
    entries: on(PAGE, { local: { extra: extra(0x5455, Buffer.from([1, 0, 0, 0, 0])) } }),
  }),
  wrong('zip-9-time-central', ['ZIP-9'], 'The central directory has an extra field with a time.', {
    entries: on(PAGE, { central: { extra: extra(0x5455, Buffer.from([1, 0, 0, 0, 0])) } }),
  }),
  wrong('zip-9-name', ['ZIP-9'], 'An extra field gives index.html another name.', {
    entries: on(PAGE, {
      extra: extra(
        0x7075,
        Buffer.concat([Buffer.from([1]), pack([crc32(PAGE), 4]), Buffer.from('other.html')])
      ),
    }),
  }),
  wrong(
    'zip-9-extra-too-long',
    ['ZIP-9'],
    'The extra field of index.html says that it is longer than it is.',
    { entries: on(PAGE, { extra: pack([1, 2], [500, 2]) }) }
  ),
  wrong('zip-9-zip64-sizes', ['ZIP-9'], 'The sizes of index.html are in an extra field of ZIP64.', {
    entries: (entries) => on(PAGE, zip64Sizes(entries.find(({ name }) => name === PAGE)))(entries),
  }),
  wrong('zip-9-zip64-unused', ['ZIP-9'], 'index.html has an empty extra field of ZIP64.', {
    entries: on(PAGE, { extra: extra(1, Buffer.alloc(0)) }),
  }),
  wrong('zip-9-zip64-end', ['ZIP-9'], 'The file has the end records of ZIP64 too.', {
    zip: { zip64: true },
  }),
  wrong(
    'zip-9-zip64-end-only',
    ['ZIP-9'],
    'The file has the end records of ZIP64, and the classic one has only the values that point to them.',
    { zip: { zip64: true, end: { entries: 0xffff, size: 0xffffffff, offset: 0xffffffff } } }
  ),
  wrong(
    'zip-9-no-zip64',
    ['ZIP-9', 'ZIP-6'],
    'The sizes of index.html have the value that points to an extra field of ZIP64, and there is none.',
    { entries: on(PAGE, { packedSize: 0xffffffff, size: 0xffffffff }) },
    { answer: ['refuse', 'size'] }
  ),
  right(
    'zip-9-many',
    ['ZIP-9', 'ZIP-17'],
    '65,534 entries, the most that the format allows. All but four are in META-INF/, because the contents list has no room for so many.',
    () => ({ files: many(65530, 'META-INF/') }),
    { answer: ['open', 'size'], large: true }
  ),
  wrong(
    'zip-9-too-many',
    ['ZIP-9'],
    '65,535 entries. In the end record this number is the one that points to ZIP64.',
    () => ({ files: many(65531, 'META-INF/') }),
    { answer: ['refuse', 'size'], large: true }
  ),
  wrong(
    'zip-9-too-many-zip64',
    ['ZIP-9'],
    '65,536 entries, with the end records of ZIP64.',
    () => ({
      files: many(65532, 'META-INF/'),
      zip: { zip64: true, end: { entries: 0xffff, size: 0xffffffff, offset: 0xffffffff } },
    }),
    { answer: ['refuse', 'size'], large: true }
  ),

  // ZIP-10, ZIP-18 and ZIP-20: what only unpacking shows
  wrong(
    'zip-10-crc',
    ['ZIP-10', 'ZIP-20'],
    'Both headers have the same wrong CRC-32 for text.txt. Its size and SHA-256 are right.',
    packed(deflate(Buffer.from(TEXT)), TEXT, { crc: 1 }),
    DAMAGED
  ),
  wrong(
    'zip-10-crc-list',
    ['ZIP-10', 'ZIP-19'],
    'Both headers have the same wrong CRC-32 for ayr.json.',
    { entries: on('ayr.json', { crc: 1 }) }
  ),
  wrong(
    'zip-10-crc-meta-inf',
    ['ZIP-10'],
    'A file in META-INF/ that no reader knows has a wrong CRC-32. Nobody needs to unpack it.',
    {
      files: {
        'META-INF/unknown.txt': { data: 'Nobody knows what this is for.', zip: { crc: 1 } },
      },
    },
    { answer: ['open', 'damaged'], entry: 'META-INF/unknown.txt' }
  ),
  wrong(
    'zip-10-crc-mimetype',
    ['ZIP-10', 'ZIP-19'],
    'Both headers have the same wrong CRC-32 for mimetype.',
    { entries: on('mimetype', { crc: 1 }) }
  ),
  wrong(
    'zip-10-more-behind',
    ['ZIP-10', 'ZIP-20'],
    'Bytes follow after the last Deflate block of text.txt, inside its compressed size. What it unpacks to is right.',
    packed(Buffer.concat([deflate(Buffer.from(TEXT)), Buffer.from('hidden')]), TEXT),
    DAMAGED
  ),
  wrong(
    'zip-10-no-last-block',
    ['ZIP-10', 'ZIP-20'],
    'No Deflate block of text.txt says that it is the last one.',
    packed(deflate(Buffer.from(TEXT), { unfinished: true }), TEXT),
    DAMAGED
  ),
  wrong(
    'zip-10-cut',
    ['ZIP-10', 'ZIP-20'],
    'The second half of the Deflate data of text.txt is missing.',
    packed(half(deflate(Buffer.from(TEXT))), TEXT),
    DAMAGED
  ),
  wrong(
    'zip-10-broken',
    ['ZIP-10', 'ZIP-20'],
    'The Deflate data of text.txt begins with a kind of block that there isn’t.',
    packed(Buffer.from([7, 0, 0, 0]), TEXT),
    DAMAGED
  ),
  wrong(
    'zip-10-too-far',
    ['ZIP-10', 'ZIP-20'],
    'The Deflate data of text.txt repeats something from before its beginning.',
    packed(deflateTooFar(), Buffer.alloc(13, 65)),
    DAMAGED
  ),
  wrong(
    'zip-10-too-short',
    ['ZIP-10', 'ZIP-20'],
    'text.txt unpacks to 100 bytes less than its size. The SHA-256 is that of what comes out.',
    shorter(),
    DAMAGED
  ),
  wrong(
    'zip-18-more',
    ['ZIP-10', 'ZIP-18', 'ZIP-20'],
    'text.txt unpacks to more than its size. The SHA-256 is that of its first bytes, so who stops there and compares finds nothing.',
    {
      files: {
        'text.txt': {
          data: TEXT.slice(0, 500),
          zip: { method: 8, packed: deflate(Buffer.from(TEXT)) },
        },
      },
    },
    DAMAGED
  ),
  wrong(
    'zip-18-bomb',
    ['ZIP-10', 'ZIP-18', 'ZIP-20'],
    'text.txt says that it has 1,000 bytes, and unpacks to 64 MiB. A reader stops after 1,000.',
    packed(deflateRun(32, 64 * 2 ** 20), Buffer.alloc(1000, 32)),
    DAMAGED
  ),
  wrong(
    'zip-18-says-too-much',
    ['ZIP-10', 'ZIP-18'],
    'text.txt says that it has 4,000,000,000 bytes, and has 1,692. A reader sees the size before it unpacks anything.',
    {
      ...packed(deflate(Buffer.from(TEXT)), TEXT, { size: 4e9 }),
      listed: (files) =>
        files.map((file) => (file.path === 'text.txt' ? { ...file, size: 4e9 } : file)),
    },
    { answer: ['size', 'damaged'], entry: 'text.txt' }
  ),
  wrong(
    'zip-20-page',
    ['ZIP-20', 'LIST-3'],
    'index.html has another text than the one with the SHA-256 in the contents list. Its size and CRC-32 fit.',
    {
      entries: (entries) =>
        entries.map((entry) =>
          entry.name === PAGE
            ? {
                ...entry,
                data: Buffer.from(String(entry.data).replace('index.html', 'INDEX.HTML')),
              }
            : entry
        ),
    },
    { answer: ['damaged'], entry: PAGE }
  ),
  wrong(
    'zip-20-last-byte',
    ['ZIP-20', 'LIST-3'],
    'The last byte of data.bin, which has 1 MiB, isn’t the one with the SHA-256 in the contents list. The CRC-32 fits.',
    {
      files: {
        'data.bin': {
          data: Buffer.alloc(2 ** 20),
          zip: { method: 8, data: Buffer.concat([Buffer.alloc(2 ** 20 - 1), Buffer.from([1])]) },
        },
      },
    },
    { answer: ['damaged'], entry: 'data.bin' }
  ),
  wrong(
    'sec-16-signed',
    ['SEC-16', 'ZIP-20', 'LIST-3'],
    'text.txt has another content than the contents list says, and a file in META-INF/ claims that everything was checked.',
    {
      files: {
        'text.txt': { data: 'What was signed.', zip: { data: 'What was put in.' } },
        'META-INF/signatures.txt': 'Checked and found right.',
      },
    },
    DAMAGED
  ),

  // Names: names.json has all of them. These show that a reader looks at the names in a file too.
  right('right-long-name', ['ZIP-11'], 'A name in META-INF/ has 240 bytes.', {
    files: { [`META-INF/${'a'.repeat(231)}`]: 'A' },
  }),
  wrong(
    'zip-11-long',
    ['ZIP-11'],
    'A name in META-INF/ has 241 bytes. The contents list has nothing of this folder.',
    { files: { [`META-INF/${'a'.repeat(232)}`]: 'A' } }
  ),
  wrong(
    'zip-11-up',
    ['ZIP-11'],
    'A name leads out of the folder: ../outside.txt.',
    withName('../outside.txt')
  ),
  wrong(
    'zip-11-root',
    ['ZIP-11'],
    'A name begins at the root: /outside.txt.',
    withName('/outside.txt')
  ),
  raw(
    'zip-11-not-utf-8',
    ['ZIP-11'],
    'A name has the bytes FF FE, which are no UTF-8.',
    Buffer.from([0xff, 0xfe, 0x2e, 0x74, 0x78, 0x74]),
    '\ufffd\ufffd.txt'
  ),
  raw(
    'zip-11-overlong',
    ['ZIP-11'],
    'A name has a slash in two bytes (C0 AF), which is no UTF-8.',
    Buffer.from([0x2e, 0x2e, 0xc0, 0xaf, 0x61, 0x2e, 0x74, 0x78, 0x74]),
    '../a.txt'
  ),
  wrong(
    'zip-12-backslash',
    ['ZIP-12', 'LIST-2'],
    'A name has backslashes: ..\\outside.txt.',
    withName('..\\outside.txt')
  ),
  wrong(
    'zip-13-device',
    ['ZIP-13'],
    'A name is a device on Windows: aux.txt.',
    withName('aux.txt')
  ),
  wrong(
    'zip-14-twice',
    ['ZIP-14', 'LIST-3'],
    'Two entries have the name text.txt, with different texts.',
    { files: { 'text.txt': 'One' }, entries: plus({ name: 'text.txt', data: 'Two' }) }
  ),
  wrong('zip-14-case', ['ZIP-14'], 'Two names differ only in case: a.txt and A.txt.', {
    files: { 'a.txt': 'One', 'A.txt': 'Two' },
  }),
  wrong('zip-14-folder', ['ZIP-14'], 'A name is also a folder of another one: a and a/b.txt.', {
    files: { a: { data: 'One', type: 'text/plain' }, 'a/b.txt': 'Two' },
  }),
  wrong(
    'zip-15-ayr',
    ['ZIP-15'],
    'A file is in __ayr/, which belongs to players.',
    withName('__ayr/start.txt')
  ),
  wrong('zip-15-source', ['ZIP-15'], 'A file is in Source/.', withName('Source/a.txt')),
  wrong(
    'zip-15-source-file',
    ['ZIP-15'],
    'A file is called source, like the folder.',
    withName('source')
  ),
  wrong('zip-15-meta-inf', ['ZIP-15'], 'A file is in meta-inf/.', withName('meta-inf/a.txt')),

  // ZIP-16 and ZIP-17, from limits.json
  right(
    'zip-16-size',
    ['ZIP-16'],
    `The file has ${LIMITS.file} bytes, the most that every reader opens.`,
    fileOf(LIMITS.file),
    { large: true }
  ),
  right(
    'zip-16-entries',
    ['ZIP-16'],
    `The file has ${LIMITS.entries} entries, the most that every reader opens.`,
    () => ({ files: many(LIMITS.entries - 4) }),
    { large: true }
  ),
  right(
    'zip-16-entry',
    ['ZIP-16'],
    `One entry has ${LIMITS.entry} bytes after unpacking, the most that every reader opens.`,
    () => ({ files: zeros('fill.bin', LIMITS.entry) }),
    { large: true }
  ),
  right(
    'zip-16-unpacked',
    ['ZIP-16'],
    `The entries have ${LIMITS.unpacked} bytes after unpacking, the most that every reader opens. None is too large.`,
    unpackedTo(LIMITS.unpacked),
    { large: true }
  ),
  right(
    'zip-17-size',
    ['ZIP-17'],
    `The file has ${LIMITS.file + 1} bytes, one more than every reader has to open.`,
    fileOf(LIMITS.file + 1),
    { large: true, answer: ['open', 'size'] }
  ),
  right(
    'zip-17-entries',
    ['ZIP-17'],
    `The file has ${LIMITS.entries + 1} entries, one more than every reader has to open.`,
    () => ({ files: many(LIMITS.entries - 3) }),
    { large: true, answer: ['open', 'size'] }
  ),
  right(
    'zip-17-entry',
    ['ZIP-17'],
    `One entry has ${LIMITS.entry + 1} bytes after unpacking, one more than every reader has to open.`,
    () => ({ files: zeros('fill.bin', LIMITS.entry + 1) }),
    { large: true, answer: ['open', 'size'] }
  ),
  right(
    'zip-17-unpacked',
    ['ZIP-17'],
    `The entries have ${LIMITS.unpacked + 1} bytes after unpacking, one more than every reader has to open.`,
    unpackedTo(LIMITS.unpacked + 1),
    { large: true, answer: ['open', 'size'] }
  ),
];

function half(data) {
  return data.subarray(0, data.length >> 1);
}

/** text.txt with 100 bytes less than both size fields say. */
function shorter() {
  const data = Buffer.from(TEXT);
  return {
    files: {
      'text.txt': {
        data,
        zip: {
          method: 8,
          packed: deflate(data.subarray(0, -100)),
          crc: crc32(data.subarray(0, -100)),
        },
      },
    },
    listed: (files) =>
      files.map((file) =>
        file.path === 'text.txt' ? { ...file, sha256: sha256(data.subarray(0, -100)) } : file
      ),
  };
}

/** What a flag promises, as far as it is something that a file can have. */
function flagged(entry, bit) {
  const flags = 1 << bit;
  if (bit !== 3) return { flags };
  const packedData = deflate(Buffer.from(entry.data));
  const values = { crc: crc32(entry.data), packedSize: packedData.length, size: entry.data.length };
  return {
    flags,
    packed: packedData,
    local: { flags, crc: 0, packedSize: 0, size: 0 },
    after: pack('PK\x07\x08', [values.crc, 4], [values.packedSize, 4], [values.size, 4]),
  };
}

function zip64Sizes(entry) {
  const packedData = deflate(Buffer.from(entry.data));
  const field = extra(1, pack([entry.data.length, 8], [packedData.length, 8]));
  return { packed: packedData, size: 0xffffffff, packedSize: 0xffffffff, extra: field };
}

/** outer.bin is stored, and in its data is the whole of inner.txt, header and all. */
function inside() {
  const data = Buffer.from('A file in a file.');
  const name = Buffer.from('inner.txt');
  const inner = pack(
    'PK\x03\x04',
    [20, 2],
    [0, 2],
    [0, 2],
    [0, 2],
    [0x21, 2],
    [crc32(data), 4],
    [data.length, 4],
    [data.length, 4],
    [name.length, 2],
    [0, 2],
    name,
    data
  );
  return {
    files: {
      'inner.txt': { data, zip: { method: 0 } },
      'outer.bin': Buffer.concat([Buffer.from('before'), inner, Buffer.from('behind')]),
    },
    entries: on('inner.txt', { onlyListed: true }),
    zip: {
      // What the central directory says of inner.txt points into outer.bin.
      central: (entries) => {
        const outer = entries.find((entry) => String(entry.name) === 'outer.bin');
        const start = outer.start + 30 + outer.name.length + 'before'.length;
        return entries.map((entry) =>
          String(entry.name) === 'inner.txt' ? { ...entry, start } : entry
        );
      },
    },
  };
}

/** The end record of a file, changed. */
function changeEnd(file, change) {
  const at = file.length - 22;
  const end = {
    entries: file.readUInt16LE(at + 10),
    size: file.readUInt32LE(at + 12),
    offset: file.readUInt32LE(at + 16),
  };
  return Buffer.concat([file.subarray(0, at), endRecord({ ...end, ...change(end) })]);
}

/** That many small files, without the four entries of every work. */
function many(count, folder = 'many/') {
  return Object.fromEntries(
    Array.from({ length: count }, (_, i) => [`${folder}${i}.txt`, String(i)])
  );
}

/** A file of that many zeros, which are small when they are compressed. */
function zeros(name, length) {
  return {
    [name]: { data: Buffer.alloc(length), zip: { method: 8, packed: deflateRun(0, length) } },
  };
}

/** A work whose last file brings `measure` to exactly `wanted`. */
function filled(measure, wanted, files) {
  // What is around the file has the same length whenever its size has as many digits.
  const guess = wanted - 10000;
  return (test) => ({
    files: files(guess + wanted - measure(build({ ...test, change: { files: files(guess) } }))),
  });
}

/** A work whose file has exactly that many bytes. */
function fileOf(bytes) {
  return filled(
    (file) => file.length,
    bytes,
    (length) => ({ 'fill.bin': Buffer.alloc(length) })
  );
}

/** A work whose entries have exactly that many bytes after unpacking, in files that are as large as they can be. */
function unpackedTo(bytes) {
  const full = Math.floor((bytes - 20000) / LIMITS.entry);
  const unpacked = (file) => {
    let sum = 0;
    for (
      let at = file.readUInt32LE(file.length - 6);
      file.readUInt32LE(at) === 0x02014b50;
      at += 46 + file.readUInt16LE(at + 28)
    )
      sum += file.readUInt32LE(at + 24);
    return sum;
  };
  return filled(unpacked, bytes, (length) => ({
    ...Object.assign(
      {},
      ...Array.from({ length: full }, (_, i) => zeros(`full-${i}.bin`, LIMITS.entry))
    ),
    ...zeros('rest.bin', length - full * LIMITS.entry),
  }));
}

export { TEXT, SOUND, on, png };
