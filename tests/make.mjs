// Makes the files of the test collection. The cases are in make/, and names.json and lists.json have more of them.
//
//   node tests/make.mjs               writes tests/files/, tests/players/, tests/works/ and their lists
//   node tests/make.mjs --check       says what differs from what is there
//   node tests/make.mjs --all <dir>   writes every case for readers as a file into an empty folder: also the large ones,
//                                     those of names.json and lists.json, and those that edges.mjs makes from the schema
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { container } from './make/container.mjs';
import { contents } from './make/contents.mjs';
import { details } from './make/details.mjs';
import { edges } from './make/edges.mjs';
import { tests, works } from './make/players.mjs';
import { COVER } from './make/picture.mjs';
import { FORMAT, build, page } from './make/work.mjs';
import { works as played } from './make/works.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const read = (name) => JSON.parse(readFileSync(join(HERE, name), 'utf8'));

export const cases = [...container, ...contents, ...details];

/** The files that `base` in lists.json describes. */
export const BASE = {
  'index.html': page('A work', 'What it is.'),
  'media/cover.png': COVER,
  'second.html': page('A work', 'The second page.'),
  'texts/license.txt': 'You can do with it what you want.\n',
};

/** What files.json says of a case: everything but how it is made. */
export const entry = ({ change, ...test }) => ({
  id: test.id,
  rules: test.rules,
  about: test.about,
  file: `files/${test.id}.ayr`,
  valid: test.valid,
  answer: test.answer,
  ...test,
});

const index = (tests) =>
  `{\n  "format": "${FORMAT}",\n  "tests": [\n${tests.map((test) => `    ${JSON.stringify(entry(test))}`).join(',\n')}\n  ]\n}\n`;

const lines = (all) => all.map((one) => `    ${JSON.stringify(one)}`).join(',\n');
/** What players.json says: the works that check a player, and the steps in which they are opened. */
const players = () => `{
  "format": "${FORMAT}",
  "works": [
${lines(works.map(({ id, about, valid = true }) => ({ id, file: `players/${id}.ayr`, about, valid })))}
  ],
  "tests": [
${tests
  .map(
    ({ steps, ...test }) =>
      `    ${JSON.stringify(test).slice(0, -1)},"steps":[\n${steps.map((step) => `      ${JSON.stringify(step)}`).join(',\n')}\n    ]}`
  )
  .join(',\n')}
  ]
}
`;

/** What works.json says: the works for programs that play a work and say what is wrong with it. */
const playedIndex = () =>
  `{\n  "format": "${FORMAT}",\n  "tests": [\n${lines(played.map(({ change, id, rules, about, ...work }) => ({ id, rules, about, file: `works/${id}.ayr`, ...work })))}\n  ]\n}\n`;

const FILE = {
  type: 'text/plain',
  size: 7,
  sha256: '0f5f68fe7b1e4cad18ad1421970893611d8a071068756f2512849161b4c2a27f',
};

/** The names of names.json, as cases like the others. */
const names = () =>
  read('names.json').tests.map(({ names: all, ...test }) => ({
    ...test,
    answer: [test.valid ? 'open' : 'refuse'],
    change: {
      entries: (entries) => [...entries, ...all.map((name) => ({ name, data: 'A file.' }))],
      listed: (files) => [...files, ...all.map((path) => ({ ...FILE, path }))],
    },
  }));

/** The lists of lists.json, each with the files of the base. */
const lists = () => {
  const { base, tests } = read('lists.json');
  return tests.map(({ with: other, without = [], ...test }) => ({
    ...test,
    change: {
      files: BASE,
      text: () =>
        JSON.stringify(
          Object.fromEntries(
            Object.entries({ ...base, ...other }).filter(([name]) => !without.includes(name))
          )
        ),
    },
  }));
};

/** Every case for readers, also those that are only made when somebody asks for them. */
export const everyCase = () => [...cases, ...names(), ...lists(), ...edges];

function main() {
  const { values } = parseArgs({
    options: { check: { type: 'boolean' }, all: { type: 'string' } },
  });
  if (values.all) {
    if (existsSync(values.all) && readdirSync(values.all).length)
      throw new Error(`${values.all} isn't empty`);
    mkdirSync(join(values.all, 'files'), { recursive: true });
    const all = everyCase();
    for (const test of all) writeFileSync(join(values.all, entry(test).file), build(test));
    writeFileSync(join(values.all, 'files.json'), index(all));
    console.log(`${all.length} files in ${values.all}`);
    return;
  }
  const wanted = new Map([
    ['files.json', Buffer.from(index(cases))],
    ['players.json', Buffer.from(players())],
    ['works.json', Buffer.from(playedIndex())],
  ]);
  for (const test of cases) if (!test.large) wanted.set(entry(test).file, build(test));
  for (const work of played) wanted.set(`works/${work.id}.ayr`, build(work));
  for (const work of works) wanted.set(`players/${work.id}.ayr`, build(work));
  const there = ['files', 'players', 'works'].flatMap((folder) =>
    existsSync(join(HERE, folder))
      ? readdirSync(join(HERE, folder)).map((name) => `${folder}/${name}`)
      : []
  );
  const tooMany = there.filter((name) => !wanted.has(name));
  const other = [...wanted].filter(
    ([name, data]) => !existsSync(join(HERE, name)) || !readFileSync(join(HERE, name)).equals(data)
  );
  if (values.check) {
    for (const name of tooMany) console.error(`tests/${name} belongs to no case`);
    for (const [name] of other) console.error(`tests/${name} isn't what its case makes`);
    if (tooMany.length + other.length) {
      console.error('Run node tests/make.mjs');
      process.exit(1);
    }
  } else {
    for (const folder of ['files', 'players', 'works'])
      mkdirSync(join(HERE, folder), { recursive: true });
    for (const name of tooMany) rmSync(join(HERE, name));
    for (const [name, data] of other) writeFileSync(join(HERE, name), data);
  }
  console.log(`${wanted.size - 3} test files`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
