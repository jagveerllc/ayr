// Writes packages/file/src/tables.ts: which characters Unicode 15.1 has, how it folds case, and the names of SPDX.
// Needs the network, and is run by hand when the specification takes a newer Unicode, or for SPDX's new names.
//
//   node tools/tables.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const UNICODE = 'https://www.unicode.org/Public/15.1.0/ucd';
const SPDX = 'https://raw.githubusercontent.com/spdx/license-list-data/v3.29.0/json';

const get = async (address) => {
  const answer = await fetch(address);
  if (!answer.ok) throw new Error(`${address}: ${answer.status}`);
  return answer.text();
};
const short = (numbers) => numbers.map((number) => number.toString(36)).join(' ');

/** The ranges of assigned characters: how many aren't, how many are, and so on. */
function assigned(text) {
  const ranges = [];
  let first = null;
  for (const line of text.trim().split('\n')) {
    const [hex, name] = line.split(';');
    const code = parseInt(hex, 16);
    if (name.endsWith(', First>')) first = code;
    else {
      const from = first ?? code;
      const last = ranges.at(-1);
      if (last && last[1] + 1 === from) last[1] = code;
      else ranges.push([from, code]);
      first = null;
    }
  }
  let at = 0;
  return ranges.flatMap(([from, to]) => {
    const both = [from - at, to - from + 1];
    at = to + 1;
    return both;
  });
}

/** Runs of characters that fold in the same way: the distance to the run, its length, its step and what is added. */
function folding(text) {
  const runs = [];
  for (const line of text.split('\n')) {
    const [hex, status, to] = line
      .split('#')[0]
      .split(';')
      .map((part) => part.trim());
    if (status !== 'C' && status !== 'S') continue;
    const code = parseInt(hex, 16);
    const add = parseInt(to, 16) - code;
    const run = runs.at(-1);
    const step = run && code - run.last;
    if (run && run.add === add && (run.count === 1 ? step <= 2 : step === run.step))
      Object.assign(run, { last: code, step, count: run.count + 1 });
    else runs.push({ from: code, last: code, step: 1, count: 1, add });
  }
  let at = 0;
  return runs.flatMap(({ from, last, step, count, add }) => {
    const numbers = [from - at, count, step, add];
    at = last;
    return numbers;
  });
}

const [data, cases, licenses, exceptions] = await Promise.all([
  get(`${UNICODE}/UnicodeData.txt`),
  get(`${UNICODE}/CaseFolding.txt`),
  get(`${SPDX}/licenses.json`).then(JSON.parse),
  get(`${SPDX}/exceptions.json`).then(JSON.parse),
]);
const lines = (text) => {
  const all = text.match(/.{1,92}(?: |$)/g).map((line) => `  ${JSON.stringify(line)}`);
  return `\n${all.join(' +\n')}`;
};
const constant = (about, name, text) => `/** ${about} */\nexport const ${name} =${lines(text)};\n`;
writeFileSync(
  fileURLToPath(new URL('../packages/file/src/tables.ts', import.meta.url)),
  [
    `// Written by tools/tables.mjs. From the Unicode Character Database 15.1.0, Copyright © 1991-2023 Unicode, Inc., under the
// license in UNICODE-LICENSE.txt, and from the SPDX License List ${licenses.licenseListVersion}, which is in the public domain (CC0-1.0).\n`,
    constant(
      'How many characters in a row are not assigned, how many are, and so on, in base 36.',
      'ASSIGNED',
      short(assigned(data))
    ),
    constant(
      'The simple case folding (C and S): distance, count, step and what to add, in base 36.',
      'FOLDING',
      short(folding(cases))
    ),
    `export const SPDX_VERSION = '${licenses.licenseListVersion}';\n`,
    constant(
      'The names of licenses.',
      'LICENSES',
      licenses.licenses
        .map(({ licenseId }) => licenseId)
        .sort()
        .join(' ')
    ),
    constant(
      'The names of exceptions, which stand behind WITH.',
      'EXCEPTIONS',
      exceptions.exceptions
        .map(({ licenseExceptionId }) => licenseExceptionId)
        .sort()
        .join(' ')
    ),
  ].join('\n')
);
