// What is hidden in pictures, sounds, films and drawings (SEC-23): found in every way that programs write it, and taken out without a
// change to what people see and hear. The names, numbers and folders are made up.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { crc32, deflateSync } from 'node:zlib';
import { build } from '../../../tests/make/work.mjs';
import { COVER } from '../../../tests/make/picture.mjs';
import { hiddenIn, madeAs } from '../dist/details.js';
import { check, open, withoutDetails } from '../dist/index.js';
import { small } from './cases.mjs';

const folder = new URL('../../../tests/make/details/', import.meta.url);
const read = (name) => readFileSync(new URL(name, folder));
const media = readdirSync(folder).filter((name) => !name.endsWith('.py'));
const bytes = (...parts) =>
  Buffer.concat(
    parts.map((part) =>
      typeof part === 'string' ? Buffer.from(part, 'latin1') : Buffer.from(part)
    )
  );
const latin1 = (content) => Buffer.from(content).toString('latin1');
const says = (name, content, known = []) => hiddenIn(name, content, known)?.hidden ?? [];
/** Takes everything out, looks whether nothing is left, and gives the rest as text. */
const clean = (name, content) => {
  const before = Buffer.from(content);
  const after = withoutDetails(name, content);
  assert.ok(after, `${name} can't be cleaned`);
  assert.deepEqual(says(name, after), [], name);
  assert.ok(before.equals(content), 'what was given has changed');
  return latin1(after);
};

const u16 = (value) => [value >> 8, value & 0xff];
const u32 = (value) => [...u16(value >>> 16), ...u16(value & 0xffff)];
const little = (value) => u32(value).reverse();
/** A part of a JPEG behind the start of the file, or several. */
const JPEG = read('iptc.jpg');
const jpeg = (...parts) =>
  bytes(
    [0xff, 0xd8],
    ...parts.map(([marker, ...data]) => {
      const all = bytes(...data);
      return bytes([0xff, marker, ...u16(all.length + 2)], all);
    }),
    JPEG.subarray(JPEG.indexOf(Buffer.from([0xff, 0xdb])))
  );
/** Exif with these texts, each under its number. */
function exif(tags, more = []) {
  let at = 8 + 2 + 12 * (Object.keys(tags).length + more.length) + 4;
  const [list, values] = [[], []];
  for (const [id, text] of Object.entries(tags)) {
    const value = bytes(text, '\0'.repeat(8));
    list.push(bytes(u16(Number(id)), u16(2), u32(value.length), u32(at)));
    values.push(value);
    at += value.length;
  }
  return bytes(
    'MM\0*',
    u32(8),
    u16(list.length + more.length),
    ...list,
    ...more,
    u32(0),
    ...values
  );
}
const ARTIST = { 0x013b: 'Jane Example' };
const pngPart = (type, ...data) => {
  const all = bytes(type, ...data);
  return bytes(u32(all.length - 4), all, u32(crc32(all)));
};
const png = (...parts) => bytes(COVER.subarray(0, 33), ...parts, COVER.subarray(33));
const XMP = 'http://ns.adobe.com/xap/1.0/\0';
const packet = (inside) =>
  `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description>${inside}</rdf:Description></rdf:RDF></x:xmpmeta>`;
const CREATOR = '<dc:creator><rdf:Seq><rdf:li>Jane Example</rdf:li></rdf:Seq></dc:creator>';
const AI = 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia';

test('takes everything out of the files of the collection, and nothing else', () => {
  /** Where the picture or the sound itself is. */
  const PLAYED = {
    jpg: /\xff\xda[^]*$/,
    png: /IDAT[^]*$/,
    webp: /VP8L[^]{40}/,
    avif: /\x12\0\x0a[^]*$/,
    gif: /,\0\0\0\0[^]*$/,
    mp3: /\xff[\xe0-\xff][^]*$/,
    wav: /data[^]*$/,
    ogg: /OggS\0\x04[^]*$/,
    mp4: /mdat[^]{600}/,
    webm: /\x1f\x43\xb6\x75[^]{300}/,
  };
  for (const name of media) {
    const content = read(name);
    if (name === 'nothing.jpg') assert.equal(withoutDetails(name, content), content);
    else {
      assert.notDeepEqual(says(name, content), [], name);
      const after = clean(name, content);
      assert.equal(after.length, content.length, name);
      assert.doesNotMatch(after, /jane|0012345|48\.8767|\.psd/i, name);
      const [played] = PLAYED[name.split('.').pop()].exec(latin1(content));
      assert.ok(played.length > 30 && after.includes(played), name);
    }
  }
});

test('a checked file says what can go, and a name that the work tells is no secret', async () => {
  const of = async (id) =>
    (await check(build(small.find((one) => one.id === id)))).problems.filter(
      ({ hidden }) => hidden
    );
  const [{ level, message, removable, allow }] = await of('sec-23-jpeg-xmp');
  assert.deepEqual([level, removable, allow], ['warning', true, undefined]);
  assert.match(
    message,
    /a place, a name \("Jane Example"\), the serial number .* \("\/Users\/janeexample"\)/
  );
  assert.deepEqual(await of('sec-23-creator'), []);
  const picture = jpeg([0xe1, 'Exif\0\0', exif({ ...ARTIST, 0x8298: '(c) 2026 Jane Example' })]);
  assert.deepEqual(says('a.jpg', picture, ['JANE EXAMPLE']), []);
  assert.deepEqual(says('a.jpg', picture, ['Mara Example', '']), ['name']);
});

test('keeps how a picture lies, its colors and that a model made it', () => {
  const turned = bytes(u16(0x0112), u16(3), u32(1), u16(6), u16(0));
  const picture = jpeg(
    [0xe1, 'Exif\0\0', exif(ARTIST, [turned])],
    [
      0xe1,
      XMP,
      packet(
        `<Iptc4xmpExt:DigitalSourceType>${AI}</Iptc4xmpExt:DigitalSourceType>${CREATOR}${' '.repeat(300)}`
      ),
    ],
    [0xe2, 'ICC_PROFILE\0\x01\x01 Colors'],
    [0xee, 'Adobe\0d\0\0\0\0\x01']
  );
  const after = clean('a.jpg', picture);
  assert.match(after, /Exif\0\0II\*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0\x06\0/);
  assert.match(after, /ICC_PROFILE\0\x01\x01 Colors/);
  assert.match(after, /Adobe\0d\0\0\0\0\x01/);
  assert.equal(madeAs(Buffer.from(after, 'latin1')), 'trainedAlgorithmicMedia');
});

test('keeps the light of a bright picture, and takes the film behind it', () => {
  const light = `hdrgm:Version='1.0' hdrgm:GainMapMax="2.5"`;
  const film = bytes(
    u32(16),
    'ftypisom\0\0\0\0',
    u32(36),
    'moov',
    u32(28),
    'udta',
    u32(20),
    '\xa9xyz\0\x0a\x15\xc7-48-123/'
  );
  const first = jpeg([0xe1, XMP, packet(`<a ${light}/>${CREATOR}${' '.repeat(300)}`)]);
  const second = jpeg([0xe1, XMP, packet(`<a ${light}/>`)]);
  const picture = bytes(first, second, film);
  assert.deepEqual(says('a.jpg', picture), ['place', 'name']);
  const after = clean('a.jpg', picture);
  assert.equal(after.length, first.length + second.length);
  assert.equal(after.split('hdrgm:GainMapMax="2.5"').length, 3);
  // Without room for that light, it stays as it is.
  const tight = jpeg([0xe1, XMP, packet(`<a hdrgm:Version="1"/>${CREATOR}`).slice(0, 190)]);
  assert.equal(withoutDetails('a.jpg', tight), null);
});

test('gives up when the word about a model would be lost', () => {
  const signed = (room) =>
    jpeg(
      [0xe1, 'Exif\0\0', exif(ARTIST)],
      [0xeb, `JP\0\0 jumb c2pa "digitalSourceType":"${AI}"`, '\0'.repeat(room)]
    );
  const after = clean('a.jpg', signed(900));
  assert.equal(madeAs(Buffer.from(after, 'latin1')), 'trainedAlgorithmicMedia');
  assert.doesNotMatch(after, /c2pa/);
  assert.equal(withoutDetails('a.jpg', signed(0)), null);
});

test('reads what cameras and programs write into pictures', () => {
  const home = '/home/janeexample/a.xcf';
  const raw = (kind, data) => `\n${kind}\n      ${data.length}\n${data.toString('hex')}\n`;
  const news = bytes('8BIM\x04\x04\0\0', u32(17), '\x1c\x02\x50\0\x0cJane Example\0');
  for (const [about, name, content, expected] of [
    [
      'the notes of a maker',
      'a.jpg',
      jpeg([0xe1, 'Exif\0\0', exif({ 0x927c: `Example${'\x01'.repeat(120)}` })]),
      ['serial'],
    ],
    [
      'the notes of a phone',
      'a.jpg',
      jpeg([0xe1, 'Exif\0\0', exif({ 0x927c: `Apple iOS\0${'\x01'.repeat(120)}` })]),
      [],
    ],
    [
      'a comment in UTF-16',
      'a.jpg',
      jpeg([0xe1, 'Exif\0\0', exif({ 0x9286: bytes('UNICODE\0', Buffer.from(home, 'utf16le')) })]),
      ['home'],
    ],
    [
      'a comment in the other UTF-16',
      'a.jpg',
      jpeg([
        0xe1,
        'Exif\0\0',
        exif({ 0x9286: bytes('UNICODE\0', Buffer.from(home, 'utf16le').swap16()) }),
      ]),
      ['home'],
    ],
    ['a comment', 'a.jpg', jpeg([0xfe, `Made from ${home}`]), ['home']],
    [
      'a part of its own',
      'a.jpg',
      jpeg([0xec, `Source: C:\\Users\\Jane Example\\a.psd`]),
      ['home'],
    ],
    [
      'a longer packet',
      'a.jpg',
      jpeg([0xe1, 'http://ns.adobe.com/xmp/extension/\0', packet(CREATOR)]),
      ['name'],
    ],
    [
      'Content Credentials',
      'a.jpg',
      jpeg([0xeb, 'JP', '{"@type":"Person","name":"Jane Example"}']),
      ['name'],
    ],
    [
      'a packed text',
      'a.png',
      png(pngPart('zTXt', 'Author\0\0', deflateSync('Jane Example'))),
      ['name'],
    ],
    [
      'a text in UTF-8',
      'a.png',
      png(pngPart('iTXt', 'Source\0\0\0en\0\0', `file://${home}`)),
      ['home'],
    ],
    [
      'a packet',
      'a.png',
      png(pngPart('iTXt', 'XML:com.adobe.xmp\0\0\0\0\0', packet(CREATOR))),
      ['name'],
    ],
    [
      'a packed packet',
      'a.png',
      png(pngPart('iTXt', 'XML:com.adobe.xmp\0\x01\0\0\0', deflateSync(packet(CREATOR)))),
      ['name'],
    ],
    [
      'Exif as numbers',
      'a.png',
      png(
        pngPart(
          'zTXt',
          'Raw profile type exif\0\0',
          deflateSync(raw('exif', bytes('Exif\0\0', exif(ARTIST))))
        )
      ),
      ['name'],
    ],
    [
      'old notes as numbers',
      'a.png',
      png(pngPart('tEXt', 'Raw profile type iptc\0', raw('iptc', news))),
      ['name'],
    ],
    [
      'a picture of a phone',
      'source/a.heic',
      bytes(u32(20), 'ftypheic\0\0\0\0mif1', u32(200), 'mdatExif\0\0', exif(ARTIST)),
      ['name'],
    ],
    [
      'a packet in a GIF',
      'a.gif',
      bytes(read('comment.gif').subarray(0, -1), '!\xff\x0bXMP DataXMP', packet(CREATOR), '\0;'),
      ['name', 'home'],
    ],
  ]) {
    assert.deepEqual(says(name, content), expected, about);
    if (expected.length) assert.doesNotMatch(clean(name, content), /jane/i, about);
  }
});

test('a cleaned PNG has the right checksums', () => {
  const after = Buffer.from(
    clean('a.png', png(pngPart('tEXt', 'Author\0Jane Example'), pngPart('eXIf', exif(ARTIST)))),
    'latin1'
  );
  for (let at = 8; at < after.length;) {
    const end = at + 8 + after.readUInt32BE(at);
    assert.equal(after.readUInt32BE(end), crc32(after.subarray(at + 4, end)));
    at = end + 4;
  }
});

test('reads what programs write into sounds and films', () => {
  const frame = (id, ...data) => {
    const all = bytes(...data);
    return bytes(id, u32(all.length), [0, 0], all);
  };
  const id3 = (flags, ...frames) => {
    const all = bytes(...frames, '\0'.repeat(20));
    return bytes(
      'ID3\x03\0',
      [flags, 0, 0, all.length >> 7, all.length & 0x7f],
      all,
      '\xff\xfb\x90\0'
    );
  };
  const wide = bytes([1, 0xff, 0xfe], Buffer.from('Jane Example', 'utf16le'));
  const wav = (type, ...data) => {
    const all = bytes(...data);
    return bytes('RIFF', little(12 + all.length), 'WAVE', type, little(all.length), all);
  };
  const box = (type, ...data) => {
    const all = bytes(...data);
    return bytes(u32(all.length + 8), type, all);
  };
  const film = (...inside) => bytes(box('ftyp', 'isom\0\0\0\0'), box('moov', ...inside));
  for (const [about, name, content, expected] of [
    ['UTF-16', 'a.mp3', id3(0, frame('TPE1', wide)), ['name']],
    // Behind each 0xff is a 0, so its real length is one less.
    [
      'a spread tag',
      'a.mp3',
      id3(
        0x80,
        'TPE1\0\0\0\x1b\0\0',
        bytes([1, 0xff, 0, 0xfe], Buffer.from('Jane Example', 'utf16le'))
      ),
      ['name'],
    ],
    [
      'a text with its name',
      'a.mp3',
      id3(0, frame('TXXX', '\0Source\0/Users/janeexample/a.wav')),
      ['home'],
    ],
    [
      'the oldest kind',
      'a.mp3',
      bytes(
        '\xff\xfb\x90\0',
        'TAG',
        'A song'.padEnd(30, '\0'),
        'Jane Example'.padEnd(30, '\0'),
        '\0'.repeat(65)
      ),
      ['name'],
    ],
    ['a recorder', 'a.wav', wav('bext', '/Users/janeexample/a.wav'.padEnd(256, '\0')), ['home']],
    [
      'who recorded it',
      'a.wav',
      wav('bext', '\0'.repeat(256), 'Jane Example'.padEnd(32, '\0'), '\0'.repeat(314)),
      ['name'],
    ],
    [
      'the number of a recorder',
      'a.wav',
      wav('bext', '\0'.repeat(288), 'USEXA0012345'.padEnd(32, '\0'), '\0'.repeat(282)),
      ['serial'],
    ],
    ['a packet in a WAV', 'a.wav', wav('_PMX', packet(CREATOR)), ['name']],
    [
      'an MP3 tag in a WAV',
      'a.wav',
      wav('id3 ', id3(0, frame('TPE1', '\0Jane Example'))),
      ['name'],
    ],
    [
      'a player for music',
      'a.m4a',
      film(
        box(
          'udta',
          box(
            'meta',
            '\0\0\0\0',
            box('hdlr', '\0'.repeat(25)),
            box('ilst', box('\xa9ART', box('data', '\0\0\0\x01\0\0\0\0Jane Example')))
          )
        )
      ),
      ['name'],
    ],
    [
      'an old film',
      'source/a.mov',
      film(box('udta', box('\xa9aut', '\0\x0c\0\0Jane Example'))).subarray(16),
      ['name'],
    ],
    [
      'a packet in a film',
      'a.mp4',
      bytes(film(), box('uuid', [0xbe, 0x7a, 0xcf, 0xcb], '\0'.repeat(12), packet(CREATOR))),
      ['name'],
    ],
  ]) {
    assert.deepEqual(says(name, content), expected, about);
    const after = clean(name, content);
    assert.equal(after.length, content.length, about);
    assert.doesNotMatch(after, /jane|j\0a\0n\0e/i, about);
  }
});

test('reads FLAC, and the cover of a sound as the picture that it is', () => {
  const photo = read('exif.jpg');
  const all = ['place', 'name', 'serial'];
  const long = (...data) => {
    const content = bytes(...data);
    return bytes(little(content.length), content);
  };
  const comments = (...texts) =>
    bytes(long('A program'), little(texts.length), ...texts.map((text) => long(text)));
  const cover = bytes(
    u32(3),
    u32(10),
    'image/jpeg',
    u32(5),
    'Cover',
    '\0'.repeat(16),
    u32(photo.length),
    photo
  );
  const flac = (...blocks) =>
    bytes(
      'fLaC',
      ...blocks.map(([type, content], i) =>
        bytes(u32(content.length + (type + (i === blocks.length - 1 ? 128 : 0)) * 2 ** 24), content)
      ),
      '\xff\xf8 the sound'
    );
  const id3 = (version, id, ...data) => {
    const content = bytes(...data);
    const size = version < 3 ? u32(content.length).slice(1) : [...u32(content.length), 0, 0];
    const frame = bytes(id, size, content, '\0'.repeat(12));
    return bytes(
      'ID3',
      [version, 0, 0, 0, 0, frame.length >> 7, frame.length & 0x7f],
      frame,
      '\xff\xfb\x90\0'
    );
  };
  const box = (type, ...data) => {
    const content = bytes(...data);
    return bytes(u32(content.length + 8), type, content);
  };
  /** One page of Ogg. Its checksum is for the cleaning to write. */
  const page = (packet) => {
    const lengths = [...Array(Math.floor(packet.length / 255)).fill(255), packet.length % 255];
    return bytes('OggS\0\0', '\0'.repeat(20), [lengths.length, ...lengths], packet);
  };
  const base64 = `METADATA_BLOCK_PICTURE=${cover.toString('base64')}`;
  for (const [about, name, content, expected] of [
    [
      'FLAC',
      'a.flac',
      flac([0, bytes('\0'.repeat(34))], [4, comments('TITLE=A song', 'ARTIST=Jane Example')]),
      ['name'],
    ],
    [
      'FLAC behind ID3',
      'a.flac',
      bytes(id3(3, 'TIT2', '\0A song').subarray(0, -4), flac([4, comments('ARTIST=Jane Example')])),
      ['name'],
    ],
    [
      'FLAC in Ogg',
      'a.oga',
      bytes(page(bytes('\x7fFLAC')), page(bytes([0x84, 0, 0, 0], comments('ARTIST=Jane Example')))),
      ['name'],
    ],
    ['a cover in FLAC', 'a.flac', flac([6, cover]), all],
    ['a cover in Ogg', 'a.ogg', page(bytes('OpusTags', comments('TITLE=A song', base64))), all],
    ['a cover in ID3', 'a.mp3', id3(3, 'APIC', '\0image/jpeg\0\x03\0', photo), all],
    ['a cover in the oldest ID3', 'a.mp3', id3(2, 'PIC', '\0JPG\x03\0', photo), all],
    [
      'a cover in MP4',
      'a.m4a',
      bytes(
        box('ftyp', 'M4A \0\0\0\0'),
        box(
          'moov',
          box(
            'udta',
            box(
              'meta',
              '\0\0\0\0',
              box('ilst', box('covr', box('data', '\0\0\0\x0d\0\0\0\0', photo)))
            )
          )
        )
      ),
      all,
    ],
  ]) {
    assert.deepEqual(says(name, content), expected, about);
    const after = Buffer.from(clean(name, content), 'latin1');
    assert.equal(after.length, content.length, about);
    if (/song/.test(latin1(content))) assert.match(latin1(after), /A song/, about);
    if (expected !== all) continue;
    // The picture on it is still there, as it is without its notes.
    const picture = Buffer.from(clean('a.jpg', photo), 'latin1');
    const packed = /PICTURE=([\w+/=]+)/.exec(latin1(after))?.[1];
    assert.ok((packed ? Buffer.from(packed, 'base64') : after).includes(picture), about);
  }
});

test('a drawing stays a drawing, and what is written in it is nothing hidden', () => {
  const drawing = (inside, more = '') =>
    `<svg xmlns="http://www.w3.org/2000/svg"${more}>${inside}</svg>`;
  const text = '<text>By Jane Example, /home/janeexample/a</text>';
  assert.deepEqual(says('a.svg', bytes(drawing(text))), []);
  const picture = `<image href="data:image/png;base64,${'/home/a/'.repeat(9)}"/>`;
  assert.deepEqual(says('a.svg', bytes(drawing(picture))), []);
  for (const [content, rest] of [
    [drawing(`${text}<!-- C:\\Users\\janeexample\\a.ai -->`), drawing(text)],
    [drawing(`<a>${CREATOR}</a>`), drawing('<a></a>')],
    [drawing('', " aux:SerialNumber='77'"), drawing('', ' ')],
    [drawing('', ' inkscape:export-filename="/home/janeexample/a.png"'), drawing('', ' ')],
    [drawing('<image xlink:href="file:///C:/Users/Jane%20Example/a.png"/>'), drawing('<image />')],
    [drawing('<x:from>/Users/janeexample/a</x:from>'), drawing('')],
    [
      drawing(`<c2pa:manifest>${btoa('"@type":"Person","name":"Jane Example"')}</c2pa:manifest>`),
      drawing(''),
    ],
  ]) {
    const after = clean('a.svg', bytes(content));
    assert.equal(after.replace(/ +/g, ' ').replace('> <', '><'), rest.replace(/ +/g, ' '), content);
  }
});

test('says nothing about what is nobody’s secret', () => {
  const notes = (tags) => says('a.jpg', jpeg([0xe1, 'Exif\0\0', exif(tags)]));
  for (const text of [
    '',
    ' ',
    '2026',
    '(c) 2026',
    'Copyright',
    'CC BY 4.0',
    'CC0',
    'Public domain',
    'All rights reserved',
    'Unknown Artist',
    'None',
  ])
    assert.deepEqual(notes({ 0x8298: text, 0x013b: text }), [], text);
  for (const text of [
    'Zoë',
    'Жанна',
    '© 2026 Jane Example',
    'Copyright 2026, Jane Example. All rights reserved',
  ])
    assert.deepEqual(notes({ 0x8298: Buffer.from(text) }), ['name'], text);
  for (const text of [
    '/home/runner/work/a',
    '/Users/Shared/a',
    'C:\\Users\\Public\\a',
    'https://example.com/home/jane/a',
    '~/home/jane/a',
    '/home/',
    '/usr/home',
    'at home/ or /home/ and away',
  ])
    assert.deepEqual(notes({ 0x9286: text }), [], text);
});

test('broken and hostile files take no harm and little time', () => {
  // A list in Exif that names itself.
  const self = exif(ARTIST, [bytes(u16(0x8769), u16(4), u32(1), u32(8))]);
  assert.deepEqual(says('a.jpg', jpeg([0xe1, 'Exif\0\0', self])), ['name']);
  const much = 2 ** 21;
  for (const [name, start, again] of [
    ['a.svg', '<svg>', '<a:b>'],
    ['a.svg', '<svg>', '<dc:creator>'],
    ['a.svg', '<svg>', ' dc:creator="'],
    ['a.svg', '<svg>', 'href=\'a href="b'],
    ['a.svg', '<svg>', '<!--/home/'],
    ['a.avif', '\0\0\0\x18ftypavif', '<x:xmpmeta'],
    ['a.mp3', 'ID3\x03\0\x80\x7f\x7f\x7f\x7f', 'TPE1\0\0\0\x02\0\0\0a'],
    ['a.mp4', '\0\0\0\x10ftypisom\0\0\0\0', '\0\0\0\0moov'],
    ['a.gif', 'GIF89a\x01\0\x01\0\0\0\0', '!\xfe\x01/'],
  ]) {
    const content = bytes(start, again.repeat(much / again.length));
    const from = performance.now();
    withoutDetails(name, content);
    assert.ok(performance.now() - from < 10_000, `${name} ${again}`);
  }
  // The same numbers each time, so that a failure can be seen again.
  let seed = 7;
  const any = (most) => (seed = (seed * 48271) % 2147483647) % most;
  for (let i = 0; i < 3000; i++) {
    const name = media[i % media.length];
    let content = new Uint8Array(read(name));
    for (let changes = 1 + any(5); changes; changes--) {
      const at = any(any(2) ? content.length : 300);
      const way = any(4);
      if (way === 0) content = content.slice(0, at + 1);
      else if (way === 1) content.fill(255, at, at + 4);
      else if (way === 2) content.copyWithin(at, any(content.length), any(content.length));
      else content[at] = any(256);
    }
    const after = withoutDetails(name, content);
    if (after) assert.deepEqual(says(name, after), [], `${name}, ${i}`);
  }
});

test('a work with it opens, and the open file has the same bytes', async () => {
  const one = small.find(({ id }) => id === 'sec-23-png');
  const work = await open(build(one));
  assert.deepEqual(Buffer.from(await work.read('media/picture.png')), read('texts.png'));
});
