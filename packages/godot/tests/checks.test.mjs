// What the add-on checks before it exports, compared with what `ayrport check` finds. They have to say the same, because the
// add-on is in GDScript and can't use the other's code. Needs GODOT, the command of Godot.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Checker } from '../../file/dist/schema.js';
import { secretsIn } from '../../file/dist/secrets.js';
import { everyList, listTests } from '../../file/tests/lists.mjs';
import { mistakes, quiet, settings } from '../../file/tests/secrets.mjs';

const { GODOT } = process.env;
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const schema = JSON.parse(await readFile(here('../../../spec/ayr.schema.json'), 'utf8'));

/** The names of files with what is in them. */
const FILES = {
  ...settings,
  ...Object.fromEntries(
    [...Object.values(mistakes).flat(), ...quiet].map((text, i) => [`${i}.gd`, text])
  ),
  'windows.gd': Buffer.from(`\ufeffvar a := 1\n\n${mistakes['github-token']}\n`, 'utf16le'),
  'many.txt': Array.from({ length: 30 }, (_, i) => `ghp_${String(i).padStart(36, 'a')}`).join('\n'),
  'maps/index.js.map': '{}',
  '.env': 'A=1',
  id_rsa: 'x',
  'empty.txt': '',
};

/** The rules about a contents list that the add-on checks. */
const RULES = [
  ...['LIST-2', 'LIST-4', 'LIST-5', 'LIST-6', 'LIST-11', 'LIST-14'],
  ...['PRE-1', 'PRE-9', 'ACC-1', 'VER-7'],
];
/** Vocabularies that grow without the format. A word that they don't have is a warning. */
const GROW = /^(features|hazards|controls|digitalSourceType) /;

test('the add-on has the version of its package', async () => {
  const { version } = JSON.parse(await readFile(here('../package.json'), 'utf8'));
  const plugin = await readFile(here('../addons/ayrport/plugin.cfg'), 'utf8');
  assert.equal(/^version="(.*)"$/m.exec(plugin)[1], version);
});

describe('the checks of the export', { skip: GODOT ? false : 'GODOT is not set' }, () => {
  const lists = everyList(1500);
  // What an export puts into a list by itself, or never writes, isn't compared: licenses, and the list of the files.
  const works = listTests.filter(({ rules }) => rules.some((rule) => RULES.includes(rule)));
  let folder;
  let answers;

  before(async () => {
    folder = await mkdtemp(join(tmpdir(), 'ayrport-godot-'));
    await cp(here('../addons'), join(folder, 'addons'), { recursive: true });
    await writeFile(join(folder, 'project.godot'), 'config_version=5\n');
    for (const [name, content] of Object.entries(FILES)) {
      await mkdir(dirname(join(folder, name)), { recursive: true });
      await writeFile(join(folder, name), content);
    }
    const questions = {
      files: Object.keys(FILES).map((name) => `res://${name}`),
      lists,
      works: works.map(({ list }) => list),
    };
    await writeFile(join(folder, 'questions.json'), JSON.stringify(questions));
    const { stdout, stderr } = await promisify(execFile)(GODOT, [
      ...['--headless', '--path', folder, '--script', here('ask.gd'), '--'],
      ...[join(folder, 'questions.json'), join(folder, 'answers.json')],
    ]);
    assert.doesNotMatch(stdout + stderr, /SCRIPT ERROR/);
    answers = JSON.parse(await readFile(join(folder, 'answers.json'), 'utf8'));
  });
  after(() => rm(folder, { recursive: true, force: true }));

  test('find the same passwords and keys', () => {
    for (const [name, content] of Object.entries(FILES)) {
      const said = answers.files[`res://${name}`];
      const found = secretsIn(name, Buffer.from(content));
      assert.equal(said.length, found.length, `${name}: ${said}`);
      for (const [i, { allow, message }] of found.entries())
        assert.ok(
          said[i].includes(allow) && said[i].includes(message.slice(0, -1)),
          `${said[i]} ${message} ${allow}`
        );
    }
  });

  test('find the same mistakes in a contents list', () => {
    // The place and the kind of each mistake. How a value is quoted is up to each.
    const short = (wrong) => wrong.map((text) => text.split(' ').slice(0, 2).join(' ')).sort();
    for (const [i, list] of lists.entries()) {
      const text = JSON.stringify(list);
      // Godot reads the character with the number 0 as another one, and writes that into the file.
      if (text.includes('\\u0000')) continue;
      const checker = new Checker(schema);
      checker.check(schema, list);
      const { wrong, unknown } = answers.lists[i];
      assert.deepEqual(short(wrong), short(checker.wrong), `${wrong} ${checker.wrong} ${text}`);
      assert.deepEqual(unknown.sort(), checker.unknown.map(({ path }) => path).sort(), text);
    }
  });
  test('refuse the lists that the test collection refuses', () => {
    // The first two get a sentence or a value elsewhere. Godot reads the third as another character.
    const others = ['id is missing', 'files is missing', 'title has a zero'];
    const wrong = works.flatMap(({ about, valid }, i) =>
      others.includes(about) || GROW.test(about) || valid === !answers.works[i].length
        ? []
        : [`${about}: ${valid} ${answers.works[i]}`]
    );
    assert.deepEqual(wrong, []);
  });
});
