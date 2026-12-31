// The parts that the test collection doesn't reach, and what has to agree with the specification.
import Ajv from 'ajv/dist/2020.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { build } from '../../../tests/make/work.mjs';
import { licenseProblem } from '../dist/license.js';
import { readJson } from '../dist/json.js';
import { Checker } from '../dist/schema.js';
import { isWaiting, linksOfPage, linksOfScript, linksOfStyle, target } from '../dist/links.js';
import { FORMS, secretsIn } from '../dist/secrets.js';
import { Sha256 } from '../dist/sha256.js';
import * as words from '../dist/words.js';
import { COVER } from '../../../tests/make/picture.mjs';
import { FORMAT, LIMITS, check, compareVersions, pictureOf, typeOf } from '../dist/index.js';

const text = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
const schema = JSON.parse(text('spec/ayr.schema.json'));

test('needs nothing that only Node or only a browser has', () => {
  const folder = new URL('../dist/', import.meta.url);
  for (const name of readdirSync(folder).filter((name) => name.endsWith('.js'))) {
    const code = readFileSync(new URL(name, folder), 'utf8');
    for (const [, from] of code.matchAll(/\bfrom '([^']+)'/g))
      assert.ok(from.startsWith('./') || from === 'fflate', `${name} takes ${from}`);
    assert.doesNotMatch(code, /\b(process|Buffer|document|window)\.|\beval\(|new Function/, name);
  }
});

test('has the version, the limits and the words of the specification', () => {
  assert.equal(FORMAT, schema.properties.format.const);
  assert.deepEqual(LIMITS, limits());
  const [contents, playing, messages] = ['contents', 'playing', 'messages'].map((name) =>
    text(`spec/${name}.md`)
  );
  const inTicks = (all) => [...all.matchAll(/`([^`]+)`/g)].map(([, word]) => word);
  const row = (page, name) =>
    inTicks(page.split('\n').find((line) => line.startsWith(`| \`${name}\` |`)));
  const firsts = (page, title) =>
    page
      .split(new RegExp(`^#+ ${title}$`, 'm'))[1]
      .split(/^#/m)[0]
      .split('\n')
      .flatMap((line) => /^\| (`[^|]+) \|/.exec(line)?.[1] ?? [])
      .flatMap(inTicks);
  assert.deepEqual([...new Set(row(contents, 'action').slice(1))], words.ACTIONS);
  assert.deepEqual(row(contents, 'categories').slice(1), words.CATEGORIES);
  assert.deepEqual(row(contents, 'display').slice(6, 10), words.INPUTS);
  assert.deepEqual(firsts(playing, 'Features').sort(), words.FEATURES.toSorted());
  assert.deepEqual(firsts(messages, 'Services').sort(), words.SERVICES.toSorted());
});

/** The limits as the test collection has them, which are compared with the text of the specification there. */
function limits() {
  const { file, entries, entry, unpacked } = JSON.parse(text('tests/limits.json'));
  return { file, entries, entry, unpacked };
}

/** Changes one place in a value in one of many ways, always the same ones for the same number. */
function spoil(value, seed) {
  const random = (most) => (seed = (seed * 48271) % 0x7fffffff) % most;
  const copy = structuredClone(value);
  const places = [];
  const walk = (inside) => {
    for (const key of Object.keys(inside)) {
      places.push([inside, key]);
      if (inside[key] && typeof inside[key] === 'object') walk(inside[key]);
    }
  };
  walk(copy);
  const [inside, key] = places[random(places.length)];
  const old = inside[key];
  const ways = [
    () => (Array.isArray(inside) ? inside.splice(key, 1) : delete inside[key]),
    () => (inside[key] = [null, 1.5, -1, '', ' ', 'x', true, {}, [], 1e21][random(10)]),
    () => (inside[key] = [old]),
    () => (inside[key] = `${old} `),
    () => (inside[key] = `${old}\n`),
    () => (inside[key] = 'é'.repeat([64, 65, 200, 201, 5000][random(5)])),
    () => (inside['somethingNew'] = old),
    () => Array.isArray(old) && old.push(structuredClone(old[0] ?? 1)),
  ];
  ways[random(ways.length)]();
  return copy;
}

test('finds the same lists right as another program for schemas', () => {
  const other = new Ajv({ strict: false }).compile(schema);
  const { base, tests } = JSON.parse(text('tests/lists.json'));
  const lists = tests.map(({ with: more, without = [] }) => {
    const list = { ...base, ...more };
    for (const name of without) delete list[name];
    return list;
  });
  const counts = { right: 0, wrong: 0 };
  const compare = (list) => {
    const checker = new Checker(schema);
    checker.check(schema, list);
    const right = other(list);
    counts[right ? 'right' : 'wrong']++;
    const said = JSON.stringify([checker.wrong, other.errors, list]);
    assert.equal(checker.wrong.length === 0, right, said);
  };
  lists.forEach(compare);
  for (let i = 1; i <= 5000; i++) compare(spoil(lists[i % lists.length], i));
  assert.ok(counts.right > 500 && counts.wrong > 500, JSON.stringify(counts));
});

test('reads JSON in one way', () => {
  const wrong = (json) => readJson(Buffer.from(json)).wrong;
  assert.equal(wrong('{"a": {"b": 1}, "c": [{"b": 1}, {"b": "a\\"b"}]}'), undefined);
  assert.match(wrong('{"a": 1, "\\u0061": 2}'), /"a"/);
  assert.match(wrong('{"a": "\\ud800"}'), /half/i);
  assert.equal(wrong('{"a": "\\ud83c\\udf19"}'), undefined);
  assert.match(wrong('[1]'), /one object/);
  assert.match(wrong('\ufeff{}'), /byte order mark/);
  assert.match(wrong('{"a": 1,}'), /isn't JSON/);
});

test('knows expressions for licenses', () => {
  for (const right of [
    'MIT',
    'mit',
    'Apache-2.0 OR MIT',
    '(MIT AND CC-BY-4.0) OR GPL-2.0-only WITH Classpath-exception-2.0',
    'GPL-2.0+',
  ])
    assert.equal(licenseProblem(right), null, right);
  for (const wrong of ['', 'MIT OR', '(MIT', 'MIT)', 'MIT CC0-1.0', 'OR MIT', 'MIT WITH'])
    assert.ok(licenseProblem(wrong) && !licenseProblem(wrong).unknown, wrong);
  assert.equal(licenseProblem('MTI').unknown, true);
});

test('takes a word in a story for no secret', () => {
  const found = (code, name = 'a.js') => secretsIn(name, Buffer.from(code)).length > 0;
  for (const code of [
    'const password = "swordfish";',
    'password: "the old lighthouse",',
    'if (key === "ArrowUp") secret = "behind the door";',
    'const apiKey = "YOUR_API_KEY_GOES_HERE";',
    'say("My password is: open sesame 1234");',
  ])
    assert.equal(found(code), false, code);
  // In two parts, so that nobody who searches this repository for keys finds one.
  const secret = ['4f9a7c21d8', 'e34b0f9a6c'].join('');
  for (const code of ['password = "hunter2hunter2"', `"client_secret": "${secret}"`])
    assert.equal(found(code), true, code);
  assert.equal(found('', '.env.example'), false);
  // In the middle of a large file, across the border of two pieces.
  const key = `const apiKey = "${secret}";`;
  assert.equal(found(' '.repeat(2 ** 20 - 20) + key), true);
});

test('finds the usual mistakes with passwords and keys', () => {
  // Every value is made here from its length, so that this file has nothing that looks like one.
  const fill = (length, from = 'k7Qw2ZpX9mLt4Rb') => from.repeat(9).slice(0, length);
  const [digits, hex] = [
    (length) => fill(length, '5820461937'),
    (length) => fill(length, '9c4e07ab1f'),
  ];
  const lines = `${fill(64)}\n${fill(64)}`;
  const mistakes = {
    'private-key': [
      `-----BEGIN ${'PRIVATE'} KEY-----\n${lines}\n-----END`,
      `"-----BEGIN RSA ${'PRIVATE'} KEY-----\\nProc-Type: 4,ENCRYPTED\\n\\n${fill(64)}\\n`,
    ],
    'aws-key': [['AK', 'IA', fill(16, 'Q7ZX2M')].join('')],
    'google-secret': [`GOCSPX-${fill(28)}`],
    'azure-key': [`AccountName=x;AccountKey=${fill(86)}==;`],
    'github-token': [`ghp_${fill(36)}`],
    'npm-token': [`npm_${fill(36)}`],
    webhook: [
      `https://hooks.slack.com/services/${fill(40)}`,
      `https://discord.com/api/webhooks/${digits(18)}/${fill(68)}`,
    ],
    'discord-token': [`"M${fill(23)}.${fill(6)}.${fill(38)}"`],
    'telegram-token': [`https://api.telegram.org/bot${digits(10)}:AA${fill(33)}/x`],
    'stripe-key': [`sk_live_${fill(24)}`, `whsec_${fill(32)}`],
    'mail-key': [`SG.${fill(22)}.${fill(43)}`, `key-${hex(32)}`],
    'ai-key': [`sk-${fill(48)}`, `hf_${fill(34)}`, `sk_${hex(48)}`],
    'service-key': [
      `example_key_${fill(43)}`,
      `figd_${fill(40)}`,
      `sk.ey${'J'}${fill(40)}.${fill(22)}`,
    ],
    'signed-token': [`ey${'J'}${fill(20)}.ey${'J'}${fill(700)}.${fill(43)}`],
    header: [
      `{"Authorization": "Bearer ${fill(40)}"}`,
      `["Authorization: Basic ${fill(24)}"]`,
      `xhr.setRequestHeader('X-Api-Key', '${fill(20)}')`,
      `["x-api-key: ${fill(20)}"]`,
    ],
    password: [
      `postgres://app:${fill(20)}@db.example.com/app`,
      `https://ada:${fill(9)}@example.com`,
      `const db = { password: "${fill(12)}" };`,
      `var PASSWORD := "${fill(12)}"`,
      `auth: { user: "ada", pass: "${fill(12)}" }`,
    ],
    'named-key': [
      `https://api.example.com/?appid=${hex(32)}`,
      `const API_KEY := "${fill(32)}"`,
      `const API_KEY: String = "${fill(32)}"`,
      `const apiKey: string | undefined = '${fill(32)}'`,
      `'api_key' => '${fill(32)}'`,
      `const API_KEY := &"${fill(32)}"`,
      `const apiKey = process.env["KEY"] || "${fill(32)}";`,
      `const token = "${fill(24)}";`,
      `headers["access_token"] = "${fill(32)}"`,
      `"{\\"apiKey\\": \\"${fill(32)}\\"}"`,
    ],
    'source-map': ['x = 1;\n//# sourceMappingURL=data:application/json;base64,e30='],
  };
  const kinds = (text, name = 'a.js') =>
    secretsIn(name, Buffer.from(text)).map(({ allow }) => allow.split(':')[0]);
  for (const [kind, texts] of Object.entries(mistakes))
    for (const text of texts) assert.deepEqual(kinds(text), [kind], text);
  assert.deepEqual(kinds(Buffer.from(`\ufeff${mistakes['private-key'][0]}`, 'utf16le')), [
    'private-key',
  ]);

  // Without quotes only in files for settings, because in a script that is a name for something else.
  const settings = {
    'env.txt': `DB_PASSWORD=${fill(12)}\n`,
    'a.ini': `[default]\r\naws_secret_access_key = ${fill(40)}\r\n`,
    'a.yml': 'database:\n  password: correct-horse-battery # mine\n',
    'config/env': `export SECRET_KEY_BASE=${hex(128)}`,
    'publish.sh': `export API_KEY=${fill(32)}\n`,
    'publish.bat': `set API_KEY=${fill(32)}\r\n`,
  };
  for (const [name, text] of Object.entries(settings)) {
    assert.equal(kinds(text, name).length, 1, name);
    assert.deepEqual(kinds(text), [], name);
  }

  for (const quiet of [
    // What reads a key has its first line, and TLS in the engine of a game does too.
    `if (text.startsWith("-----BEGIN ${'PRIVATE'} KEY-----")) return read(text);`,
    `-----BEGIN ${'PRIVATE'} KEY-----\0-----BEGIN EC ${'PRIVATE'} KEY-----\0${lines}`,
    'RESET_PASSWORD = "/v1/accounts:resetPassword"',
    'password: `test-${run}-1`',
    'https://user:password@example.com and https://example.com:8080/a@2',
    'Authorization: "Bearer " + token1',
    '"a11y_accesskey","a11y_aria_activedescendant_has_tabindex_1"',
    '//# sourceMappingURL=index.js.map',
    'const vue_type_template_id_7ba5bd90_scoped_true_lang_js = 1',
    'export_Everything_does_not_export_a_default_1195',
    'const token = "keyword.operator.new2"; const pass = "shadow1"; TOKEN = "/v1/accounts:signInWithCustomToken"',
    'output_token:"StreamDescription.Shards[-1].ShardId"',
  ])
    assert.deepEqual(kinds(quiet), [], quiet);
});

test('has forms for secrets that other programs can use', () => {
  for (const { kind, form, what } of FORMS) {
    assert.match(form.flags, /^gi?$/, kind);
    assert.doesNotMatch(form.source, /\(\?<=|\\p\{/, kind);
    assert.equal(what.includes('{name}'), form.source.includes('(?<name>'), kind);
  }
});

test('finds what a page and a style sheet load', () => {
  const page = `<!doctype html><BASE href="a/"><!-- <img src="no.png"> --><title><img src="no.png"></title>
    <link rel="stylesheet" href=one.css><link rel="canonical" href="no.html"><a href="no.html">
    <script>const html = '<img src="no.png">';</script><script type="module" src='two.js?v=1&amp;w'></script>
    <img alt="a > b" srcset="three.png 1x, four.png 2x" src="data:image/png;base64,AAAA">
    <p style="background: url(&quot;five.png&quot;)"><style>@import "six.css"; p { cursor: url( seven.png ) }</style>
    <video poster="eight.png"><source src="nine.webm">`;
  const { addresses, base, scripts } = linksOfPage(page);
  assert.equal(base, 'a/');
  assert.deepEqual(scripts, [`const html = '<img src="no.png">';`]);
  assert.deepEqual(addresses, [
    'one.css',
    'two.js?v=1&w',
    'data:image/png;base64,AAAA',
    'three.png',
    'four.png',
    'five.png',
    'six.css',
    'seven.png',
    'eight.png',
    'nine.webm',
  ]);
  assert.deepEqual(
    [
      ...linksOfStyle(
        `/* url(no.png) */@namespace url(http://no.example/);@import"a.css";@import url("b.css") print;
        p::before { content: "\\"url(no.png)" } p { background: url("c/*.png") } b { background: image-set('d.png' 1x) }
        .before\\:content-\\[\\'\\']::before { content: "" } p { background: url("e.png") }`
      ),
    ],
    ['a.css', 'b.css', 'c/*.png', 'd.png', 'e.png']
  );

  // As a browser reads them, although something is wrong or unusual.
  for (const [page, expected] of [
    ['<img src=><img src=a.png>', ['a.png']],
    ['<p = "x"><p a = b><img src = "a.png">', ['a.png']],
    ['<p title="a""><img/src=a.png>', ['a.png']],
    ['<img src="a.png"><p title="b><img src=no.png>', ['a.png']],
    [
      '<!--><img src=a.png><!---><img src=b.png><!-- <img src=no.png> --!><img src=c.png>',
      ['a.png', 'b.png', 'c.png'],
    ],
    ['<!x <img src=no.png><?x <img src=no.png></p <img src=no.png>', []],
    [
      '<style></styles>p { background: url(a.png) }</style><noscript><img src=no.png></noscript>',
      ['a.png'],
    ],
    [
      '<img src="it&#x27;s&#47;a.png"><img src="b.png?c=1&copy=2&amp;d">',
      ["it's/a.png", 'b.png?c=1&copy=2&d'],
    ],
    [
      '<img srcset="w_1,h_2/a.png 1x,b.png 2x, c.png,, data:image/png;base64,AA== 3x">',
      ['w_1,h_2/a.png', 'b.png', 'c.png', 'data:image/png;base64,AA=='],
    ],
    [
      `<iframe src="no.html" srcdoc="<img src='a.png'>"></iframe><body background=b.png>`,
      ['a.png', 'b.png'],
    ],
    [
      '<script type="text/template" src="no.js">import "https://no.example/"</script><script nomodule src="no.js"></script>',
      [],
    ],
    [
      `<script type="importmap">{"imports": {"three": "https://cdn.example/three.js", "own": "./own.js", "own/": "./own/"},
        "scopes": {"/a/": {"b/": "https://cdn.example/b/"}}}</script><script type="importmap">{</script>`,
      ['https://cdn.example/three.js', './own.js', 'https://cdn.example/b/'],
    ],
    [
      '<script type="module">import * as THREE from "https://cdn.example/three.js"; import "three"</script>',
      ['https://cdn.example/three.js'],
    ],
  ])
    assert.deepEqual(linksOfPage(page).addresses, expected, page);
  assert.deepEqual(
    linksOfPage(
      '<svg><title/><style/><script href=a.js /></svg><script src=b.js /><img src=no.png></script><img src=c.png>'
    ).addresses,
    ['a.js', 'b.js', 'c.png']
  );
  assert.equal(linksOfPage('<base target="_blank"><base href=""><base href="/no/">').base, '');

  assert.deepEqual(
    [
      ...linksOfScript(`/*! A tool */import"https://cdn.example/1.js";import{a}from'https://cdn.example/2.js'
        // import "https://no.example/"
        /**
         * import "https://no.example/"
         */ export * from "//cdn.example/3.js"
        await import(/* webpackIgnore: true */ \`https://cdn.example/4.js\`); importScripts("https://cdn.example/5.js");
        import "three"; import("./own.js"); const from = "https://no.example/"; fetch("https://no.example/")`),
    ],
    [1, 2, 3, 4, 5].map((i) => `${i === 3 ? '' : 'https:'}//cdn.example/${i}.js`)
  );

  // Pages that never end anything take no longer than others.
  for (const piece of [
    '<a ',
    '<!--',
    '<a x="',
    '<script>',
    '<title></titl',
    '<a = ',
    '/*',
    'url( ',
    '\\"',
    ' ',
    '\n/*',
    'import(/*',
    ',',
  ])
    for (const before of ['', '<img srcset="', '"', 'import'])
      for (const look of [linksOfPage, linksOfStyle, linksOfScript])
        for (const _ of [look(before + piece.repeat(2 ** 18))].flat());

  const to = (address, from = 'pages/one.html', base) => target(address, from, base);
  assert.deepEqual(to('../media/a%20b.png?x#y'), { name: 'media/a b.png' });
  assert.deepEqual(to('/b.png', 'ä/#.html'), { name: 'b.png' });
  assert.deepEqual(to('b.png', 'one.html', 'media/'), { name: 'media/b.png' });
  assert.deepEqual(to('#moon'), { name: 'pages/one.html' });
  for (const far of [
    'https://cdn.example.com/a.js',
    '//cdn.example.com/a.js',
    'http://localhost/a',
  ])
    assert.deepEqual(to(far), { url: far.replace(/^\/\//, 'https://') });
  assert.deepEqual(to('b.png', 'one.html', 'https://cdn.example.com/'), {
    url: 'https://cdn.example.com/b.png',
  });
  for (const none of [
    'data:,x',
    'blob:x',
    'about:blank',
    'javascript:0',
    '{{picture}}',
    '%ff',
    'https://',
  ])
    assert.equal(to(none), null, none);
});

test('knows a request that stops a page (RUN-24)', () => {
  for (const [script, expected] of [
    ['r.open("GET", new URL("a", b), false);', true],
    ["r.open('GET',u,!1),r.send()", true],
    ['r.open("GET", u); go(a, false);', false],
    ['r.open("GET",u),r.send(),go(a,!1)', false],
    ['r.open("GET", u, true)', false],
    // What Emscripten writes into every program. It only does this in a worker.
    ['if (typeof WorkerGlobalScope != "undefined") r.open("GET", u, false);', false],
  ])
    assert.equal(isWaiting(script), expected, script);
});

test('knows which version of a work is newer', () => {
  const order = [
    '0.9.0',
    '1.0.0-alpha',
    '1.0.0-alpha.1',
    '1.0.0-alpha.beta',
    '1.0.0-beta',
    '1.0.0-beta.2',
    '1.0.0-beta.11',
    '1.0.0-rc.1',
    '1.0.0-rc-1',
    '1.0.0',
    '1.0.1-1',
    '1.0.1-99999999999999999998',
    '1.0.1-99999999999999999999',
    '1.0.1',
    '1.10.0',
    '2.9.0',
    '2.10.0',
  ];
  for (const [i, a] of order.entries())
    for (const [j, b] of order.entries())
      assert.equal(Math.sign(compareVersions(a, b)), Math.sign(i - j), `${a} and ${b}`);
});

test('names each thing that looks like a key by itself, with its place and never with its value', () => {
  const key = (end) => ['AIza', 'x'.repeat(34), end].join('');
  const seen = (text, name = 'a.js') => secretsIn(name, Buffer.from(text));
  const [one, two, ...others] = seen(`a\n"${key(1)}" "${key(1)}"\n${' '.repeat(300)}${key(2)}`);
  assert.deepEqual(others, []);
  assert.equal(one.message, 'There is a key of Google in line 2.');
  assert.equal(two.message, 'There is a key of Google in line 3 at byte 300.');
  assert.match(one.allow, /^google-key:[0-9a-f]{8}$/);
  assert.notEqual(one.allow, two.allow);
  // The same key is the same wherever it is, also behind a name and in a file that has no lines.
  const [moved, ...none] = seen(`\0\n const apiKey = "${key(1)}";`, 'index.pck');
  assert.deepEqual([moved.allow, none], [one.allow, []]);
  assert.equal(moved.message, 'There is a key of Google at byte 19.');

  // A private key begins like every other, and a token of a service often with the number of the account.
  const pem = (letter) =>
    `-----BEGIN ${'PRIVATE'} KEY-----\n${letter.repeat(64)}\n-----END ${'PRIVATE'} KEY-----`;
  const token = (end) => ['xoxb', '1'.repeat(12), '2'.repeat(12), end.repeat(24)].join('-');
  for (const text of [pem, token]) {
    assert.equal(seen(text('a'))[0].allow, seen(`x = "${text('a')}"`)[0].allow);
    assert.notEqual(seen(text('a'))[0].allow, seen(text('b'))[0].allow);
  }
  // At the border of two pieces it is found once.
  for (const at of [2 ** 20 - 10, 2 ** 20 - 1, 2 ** 20, 2 ** 20 + 300])
    assert.deepEqual(
      seen(' '.repeat(at) + key(1)).map(({ allow }) => allow),
      [one.allow]
    );

  // Of a file that is a key only its content counts, and of a source map its name, because that changes with every build.
  const same = (name) => seen('a', name)[0].allow === seen('b', name)[0].allow;
  assert.deepEqual([same('.env'), same('a.js.map')], [false, true]);
  // Nobody reads hundreds of lines. The last one is for the file as it is.
  const many = (end) => seen(Array.from({ length: 30 }, (_, i) => key(i % 9) + i).join(' ') + end);
  const all = (count) =>
    seen(Array.from({ length: count }, (_, i) => `password: "abcdefg${i + 10}"`).join('\n'));
  assert.equal(many('').length, 9);
  assert.equal(all(20).length, 20);
  assert.equal(all(21).length, 21);
  assert.match(all(21).at(-1).allow, /^more:/);
  assert.notEqual(all(21).at(-1).allow, all(22).at(-1).allow);
});

test('hashes in pieces what the hash of Node gives for the whole', () => {
  const bytes = Buffer.from(Array.from({ length: 700 }, (_, i) => (i * 7919) >> 3));
  for (let size = 0; size <= 200; size++)
    for (const piece of [1, 63, 64, 65, 700]) {
      const hash = new Sha256();
      for (let at = 0; at < size; at += piece)
        hash.add(bytes.subarray(at, Math.min(at + piece, size)));
      const whole = createHash('sha256').update(bytes.subarray(0, size)).digest('hex');
      assert.equal(hash.end(), whole, `${size} in pieces of ${piece}`);
    }
  // Its length in bits doesn't fit into four bytes any more.
  const [ours, theirs, mib] = [new Sha256(), createHash('sha256'), Buffer.alloc(2 ** 20, 'ayr')];
  for (let i = 0; i < 513; i++) theirs.update(mib) && ours.add(mib);
  assert.equal(ours.end(), theirs.digest('hex'));
});

test('knows the types of files and the sizes of pictures', () => {
  assert.equal(typeOf('a/B.PNG'), 'image/png');
  assert.equal(typeOf('a.b/c'), 'application/octet-stream');
  const webm = (codecs) => Buffer.from(`\x1a\x45\xdf\xa3 ${codecs}`, 'latin1');
  assert.equal(typeOf('a.webm', webm('A_OPUS')), 'audio/webm');
  assert.equal(typeOf('a.webm', webm('V_VP9 A_OPUS')), 'video/webm');
  const { width, height, ...cover } = pictureOf(COVER);
  assert.deepEqual(cover, { type: 'image/png', moves: false });
  assert.deepEqual([width, height], [COVER.readUInt32BE(16), COVER.readUInt32BE(20)]);
  // Another first part than the one with the size, no size, the end of the file in a header, and pictures that aren't for this.
  const change = (at, bytes) => Buffer.concat([COVER.subarray(0, at), Buffer.from(bytes)]);
  for (const wrong of [
    change(12, 'IDAT'),
    Buffer.concat([change(16, [0, 0, 0, 0]), COVER.subarray(20)]),
    COVER.subarray(0, 20),
    Buffer.from('GIF89a\x01\0\x01\0', 'latin1'),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    Buffer.alloc(0),
  ])
    assert.equal(pictureOf(wrong), null);
});

test('says what a file is that is no .ayr file', async () => {
  for (const bytes of ['', 'x', 'x'.repeat(100)]) {
    const { ok, answer, problems, contents } = await check(Buffer.from(bytes));
    assert.deepEqual([ok, answer, contents], [false, 'refuse', null]);
    assert.equal(problems.length, 1);
  }
});

test('reads the media type and the version before everything else', async () => {
  const right = build({ id: 'right', about: 'x', change: {} });
  const change = (...changes) => {
    const bytes = Buffer.from(right);
    for (const [from, to] of changes) {
      let at = -1;
      while ((at = bytes.indexOf(from, at + 1)) >= 0) bytes.write(to, at, 'latin1');
    }
    return bytes;
  };
  const crc = (at) => right.subarray(at, at + 4);
  assert.equal((await check(right)).answer, 'open');
  const other = await check(change(['ayrport.ayr+zip', '\xef\xbb\xbf ayr+zip   ']));
  assert.deepEqual([other.answer, other.problems[0].rule], ['refuse', 'ZIP-1']);
  // The first entry has a CRC-32 that is wrong in both of its headers.
  const damaged = await check(change([crc(14), 'abcd']));
  assert.deepEqual([damaged.answer, damaged.problems[0].rule], ['refuse', 'ZIP-10']);
});
