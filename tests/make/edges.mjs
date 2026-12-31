// Cases on both sides of everything that ayr.schema.json says, made from the schema: each limit, each form, each member that
// has to be there. They begin with a list that has every member, and change one place in it.
import { readFileSync } from 'node:fs';
import { everything, sourceWritten } from './contents.mjs';
import { build, json, page } from './work.mjs';

const schema = JSON.parse(readFileSync(new URL('../../spec/ayr.schema.json', import.meta.url)));

/** Texts that a pattern allows and forbids, by the name of what `$ref` refers to, or else by that of the member. */
const FORMS = {
  uuid: { wrong: ['my-work', '3B1F8A52-7C4E-4D0A-9F26-5E8C1A7D4B90'] },
  version: { wrong: ['1.0'] },
  line: { wrong: ['One line.\nAnother one.'] },
  text: { wrong: ['A\ttab.'] },
  id: { right: ['a'.repeat(64)], wrong: ['a'.repeat(65), 'a b', '-a'] },
  name: { wrong: ['two words'] },
  language: { wrong: ['de_AT'] },
  address: { wrong: ['ftp://example.com/'] },
  date: {
    right: ['2026-01-01', '2026-10-10', '2026-12-31'],
    wrong: ['2026-00-01', '2026-13-01', '2026-01-00', '2026-01-32', '26-01-01'],
  },
  color: { wrong: ['#1C2A4F', '#1c2a4', '#1c2a4f0'] },
  path: { wrong: ['media\\cover.png'] },
  entry: { wrong: ['index.html?a b'] },
  type: { wrong: ['text', 'Text/plain'] },
  sha256: { wrong: ['0'.repeat(63), '0'.repeat(65), 'A'.repeat(64)] },
  spdx: { wrong: ['MIT/X11'] },
  digitalSourceType: { wrong: ['a'.repeat(65), 'digital-creation'] },
};
const fill = (text, length, sign = 'x') => text + sign.repeat(length - [...text].length);
/** Makes a text of that length. A moon is one character, and two units of UTF-16. */
const LONG = {
  line: (length, text) => fill(text, length, '🌙'),
  text: (length, text) => fill(text, length, '🌙'),
  name: (length) => fill('example.com:', length),
  language: (length) => `de${'-abcdefgh'.repeat(length)}`.slice(0, length),
  entry: (length, text) => fill(/[?#]/.test(text) ? text : `${text}?`, length),
  spdx: (length) => {
    const times = Math.floor((length - 3) / 7);
    const last = ['ISC', '0BSD', '(ISC)', '(0BSD)', '((ISC))', '((0BSD))', '(((ISC)))'];
    return 'ISC OR '.repeat(times) + last[length - 3 - times * 7];
  },
};
const OTHER = { string: 7, integer: '1', boolean: 'true', array: {}, object: [] };
/** Everything that a license and a list of makers can have, wherever they are. */
const FULL = {
  license: { spdx: 'MIT', name: 'My own license', file: 'texts/license.txt' },
  creators: [{ name: 'Olga Example', role: 'Words', homepage: 'https://example.com/olga' }],
};

// What other rules want of the list, so that a case has one fault, or none.
/** The files in the ZIP decide about these, and no other value would be right. */
const decided = (at, form) => form === 'path' || /^files(\.item\.(size|type))?$/.test(at);
/** A work for adults has to say why. */
const LEAST = { 'content.notes': 1 };
/** A preview goes on at a chapter. */
const WITHOUT = { chapters: ['previews'] };

function resolve({ $ref, ...node }) {
  if (!$ref) return { node };
  const names = $ref.split('/').slice(1);
  const found = resolve(names.reduce((at, name) => at[name], schema));
  return {
    node: { ...found.node, ...node },
    form: names[0] === '$defs' ? names.at(-1) : undefined,
  };
}

/** One more item for a list. */
function another([first], form, number) {
  if (form === 'name') return `example.com:n${number}`;
  if (typeof first === 'string') return `${first} ${number}`;
  return {
    ...first,
    ...(first.title && first.id?.length < 36 && { id: `${first.id}-${number}` }),
    ...(first.entry && { entry: `index.html?n=${number}` }),
  };
}

const count = (number) => (number === 1 ? 'one item' : `${number} items`);
const without = (value, names) =>
  Object.fromEntries(Object.entries(value).filter(([name]) => !names.includes(name)));

/**
 * All changes of one place, as `[at, name, right, about, list]`. `value` is what is there, and `put` makes the list with
 * something else instead.
 */
function* changes(ref, value, at, put) {
  const { node, form } = resolve(ref);
  value = FULL[form] ?? value;
  const right = (name, about, other) => [at, name, true, about, put(other)];
  const wrong = (name, about, other) => [at, name, false, about, put(other)];
  const free = !decided(at, form);
  if (at) {
    yield wrong('null', 'is null', null);
    const type = node.type ?? 'string';
    yield wrong('type', `is ${JSON.stringify(OTHER[type])}`, OTHER[type]);
  }
  if (node.enum) {
    for (const word of node.enum) yield right(`is-${word}`, `is ${word}`, word);
    yield wrong('no-word', 'is a word that there isn’t', `${value}s`);
  }
  if (node.type === 'integer') yield* numbers(node, value, right, wrong, free);
  if (node.type === 'string') yield* texts();
  if (node.type === 'array') yield* items();
  if (node.type === 'object') yield* members(value);

  function* texts() {
    const kind = /^(basedOn\.item\.)?id$/.test(at) ? 'uuid' : (form ?? at.split('.').at(-1));
    yield wrong('empty', 'is empty', '');
    const { right: good = [], wrong: bad } = FORMS[kind];
    if (at !== 'previews.item.continueAt')
      for (const [i, text] of good.entries()) yield right(`form-${i + 1}`, `is ${text}`, text);
    for (const [i, text] of bad.entries())
      yield wrong(`no-form-${i + 1}`, `is ${JSON.stringify(text)}`, text);
    const { maxLength: most } = node;
    if (!most) return;
    const long = LONG[kind] ?? ((length, text) => fill(text, length));
    if (free) yield right('longest', `has ${most} characters`, long(most, value));
    yield wrong('too-long', `has ${most + 1} characters`, long(most + 1, value));
  }

  function* items() {
    const { form: kind } = resolve(node.items);
    const many = (length) => Array.from({ length }, (_, i) => value[i] ?? another(value, kind, i));
    if (free) {
      const least = LEAST[at] ?? node.minItems ?? 0;
      yield right('fewest', `has ${count(least)}`, many(least));
      if (least) yield wrong('too-few', `has ${count(least - 1)}`, many(least - 1));
      if (node.maxItems) {
        yield right('most', `has ${count(node.maxItems)}`, many(node.maxItems));
        yield wrong('too-many', `has ${count(node.maxItems + 1)}`, many(node.maxItems + 1));
      }
    }
    if (node.uniqueItems) yield wrong('twice', 'has an item twice', [...many(2), many(1)[0]]);
    // The item with the most members stands for all.
    const size = (one) => Object.keys(one).length;
    const [chosen] = many(Math.max(value.length, 1)).sort((a, b) => size(b) - size(a));
    const place = Math.max(value.indexOf(chosen), 0);
    yield* changes(node.items, chosen, `${at}.item`, (other) =>
      put(Object.assign([...value], { [place]: other }))
    );
  }

  function* members(all) {
    const { properties = {}, required = [], anyOf = [], additionalProperties: more } = node;
    if (!more)
      yield right('addition', 'has a member of an addition', { ...all, 'example.com:x': [1] });
    for (const name of required) yield wrong(`no-${name}`, `has no ${name}`, without(all, [name]));
    if (node.then) {
      const [[name, { const: word }]] = Object.entries(node.if.properties);
      const less = {
        ...without(all, node.then.required ?? []),
        ...Object.fromEntries(Object.keys(node.then.properties ?? {}).map((list) => [list, []])),
      };
      const what = node.then.required ?? Object.keys(node.then.properties);
      for (const other of properties[name].enum)
        yield (other === word ? wrong : right)(
          `${other}-without`,
          `has the ${name} ${other} and nothing in ${what}`,
          { ...less, [name]: other }
        );
    }
    if (!anyOf.length && !more) {
      const needed = [...required, ...(node.then?.required ?? [])];
      const rest = Object.keys(all).filter((name) => !needed.includes(name));
      yield right('least', 'has only the members that it must have', without(all, rest));
    }
    for (const { required: names } of anyOf) {
      const rest = Object.keys(all).filter((name) => !names.includes(name));
      yield right(`only-${names.join('-')}`, `has only ${names.join(' and ')}`, without(all, rest));
      for (const name of names)
        yield wrong(
          `only-${names.join('-')}-no-${name}`,
          `has only ${names.join(' and ')}, but no ${name}`,
          without(all, [...rest, name])
        );
    }
    if (more) {
      const [[name, one]] = Object.entries(all);
      const many = (length) =>
        Object.fromEntries(
          Array.from({ length }, (_, i) => [
            `q${String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26))}`,
            one,
          ])
        );
      const { maxProperties: most } = node;
      yield right('none', 'has no members', {});
      yield right('most', `has ${most} members`, many(most));
      yield wrong('too-many', `has ${most + 1} members`, many(most + 1));
      for (const [, what, fits, about, other] of changes(
        node.propertyNames,
        name,
        'name',
        (x) => x
      ))
        if (typeof other === 'string')
          yield (fits ? right : wrong)(`name-${what}`, `has a name that ${about}`, {
            [other]: one,
          });
      yield* changes(more, one, `${at}.item`, (other) => put({ [name]: other }));
    }
    for (const [name, inner] of Object.entries(properties)) {
      if (!at && name === 'format') continue; // versions.md has rules of its own for it.
      if (!(name in all)) throw new Error(`Nothing in ${at || 'the list'} has the member ${name}`);
      const rest = at ? all : without(all, WITHOUT[name] ?? []);
      yield* changes(inner, all[name], at ? `${at}.${name}` : name, (other) =>
        put({ ...rest, [name]: other })
      );
    }
  }
}

function* numbers({ minimum, maximum }, value, right, wrong, free) {
  yield wrong('part', `is ${value + 0.5}`, value + 0.5);
  if (!free) return;
  yield right('smallest', `is ${minimum}`, minimum);
  yield wrong('too-small', `is ${minimum - 1}`, minimum - 1);
  yield right('largest', `is ${maximum}`, maximum);
  yield wrong('too-large', `is ${maximum + 1}`, maximum + 1);
}

const cases = (name, rule, about, all, change) =>
  all.map(([at, what, valid, says, list]) => ({
    id: ['edge', name, ...at.split('.'), what].filter(Boolean).join('-'),
    rules: [rule],
    about: `${at || about} ${says}`,
    valid,
    answer: [valid ? 'open' : 'refuse'],
    change: change(list),
  }));

/** The files stay the same in all of them, so that the list tells the truth about each. The source part is left out. */
const work = {
  ...everything,
  files: {
    ...without(everything.files, Object.keys(sourceWritten((text) => text).files)),
    'index.html': page('Everything at once', 'What it is.'),
  },
};
let list;
build({ id: 'edges', about: '', change: { ...work, text: (all) => json((list = all)) } });
let part;
sourceWritten((text) => {
  part = { ...JSON.parse(text), tool: { name: 'A tool', version: '1.0' } };
  return text;
});

export const edges = [
  ...cases(
    '',
    'LIST-2',
    'The contents list',
    [...changes(schema, list, '', (all) => all)],
    (all) => ({
      ...work,
      text: () => json(all),
    })
  ),
  ...cases(
    'source-list',
    'SRC-1',
    'The list of the source part',
    [...changes({ $ref: '#/$defs/sourceList' }, part, '', (all) => all)],
    (all) => sourceWritten(() => json(all))
  ),
];
