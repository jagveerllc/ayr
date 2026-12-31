import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anchor, rules, specProblems } from './spec.mjs';

const page = (body) => `---\ntitle: Names\ndescription: "How files are named."\n---\n\n${body}\n`;
const problems = (body, schema) => specProblems(new Map([['names.md', page(body)]]), schema);

test('a good page has nothing wrong', () => {
  const body = [
    '## Names',
    '**ZIP-1** (file) A name MUST be short,',
    'on one line.',
    '',
    '- **ZIP-2** (player, tool) A player MAY show it. See ZIP-1.',
    '',
    '```json ayr.json',
    '{"title": "A"}',
    '```',
  ].join('\n');
  const schema = { type: 'object', properties: { title: { type: 'string' } } };
  assert.deepEqual(problems(body, schema), []);
  const [first, second] = rules('names.md', body);
  assert.equal(first.text, 'A name MUST be short, on one line.');
  assert.deepEqual(second.who, ['player', 'tool']);
  assert.deepEqual(second.strength, ['MAY']);
});

for (const [name, body, expected] of [
  ['a demand without a number', 'A name MUST be short.', /MUST outside a rule/],
  ['a rule that demands nothing', '**ZIP-1** (file) A name is short.', /doesn't say MUST/],
  [
    'a number that is there twice',
    '**ZIP-1** (file) It MUST.\n\n**ZIP-1** (file) It MAY.',
    /ZIP-1/,
  ],
  [
    'two kinds of rules on a page',
    '**ZIP-2** (file) It MUST.\n\n**SEC-1** (file) It MAY.',
    /page of ZIP rules/,
  ],
  ['a rule for nobody we know', '**ZIP-1** (server) It MUST.', /is for "server"/],
  ['a rule that is not there', 'See ZIP-9.', /no rule ZIP-9/],
  ['HTML', 'A <b>name</b>.', /HTML/],
  ['a title of its own', '# Names', /first-level heading/],
  ['an example that is no JSON', '```json\n{\n```', /isn't JSON/],
])
  test(`refuses ${name}`, () => assert.match(problems(body).join('\n'), expected));

test('refuses an example that the schema refuses', () => {
  const found = problems('```json ayr.json\n{"title": 1}\n```', {
    type: 'object',
    properties: { title: { type: 'string' } },
  });
  assert.match(found.join('\n'), /isn't valid/);
});

test('refuses a page without a description', () => {
  assert.match(specProblems(new Map([['a.md', 'Text.']])).join('\n'), /no quoted description/);
});

test('anchors are the ones of GitHub', () => {
  assert.equal(anchor('## What a player does, first'), 'what-a-player-does-first');
});
