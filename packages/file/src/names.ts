// The names of entries (ZIP-11 to ZIP-15), by the tables of Unicode 15.1, so that the answer is the same in every browser.
import { type Problem, error, quote } from './problem.js';
import { ASSIGNED, FOLDING } from './tables.js';

const numbers = (text: string) => text.split(' ').map((number) => parseInt(number, 36));

/** The first and the last of each range of assigned characters. */
const ranges: [number, number][] = [];
for (let all = numbers(ASSIGNED), i = 0, at = 0; i < all.length; i += 2) {
  const from = at + all[i]!;
  at = from + all[i + 1]!;
  ranges.push([from, at - 1]);
}

const folded = new Map<string, string>();
for (let all = numbers(FOLDING), i = 0, at = 0; i < all.length; i += 4) {
  const [distance, count, step, add] = all.slice(i, i + 4) as [number, number, number, number];
  at += distance;
  for (let n = 0; n < count; n++)
    folded.set(String.fromCodePoint(at + n * step), String.fromCodePoint(at + n * step + add));
  at += (count - 1) * step;
}

/** Unicode's simple case folding: equal for two names that some systems take for the same. */
export const fold = (text: string): string => {
  let all = '';
  for (const character of text) all += folded.get(character) ?? character;
  return all;
};

function isAssigned(code: number): boolean {
  let [low, high] = [0, ranges.length - 1];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (ranges[middle]![1] < code) low = middle + 1;
    else high = middle;
  }
  return code >= ranges[low]![0] && code <= ranges[low]![1];
}

/** The table of ZIP-12. */
const FORBIDDEN =
  /[\\:*?"<>|#%\u0000-\u001f\u007f-\u00a0\u00ad\u034f\u061c\u115f\u1160\u1680\u17b4\u17b5\u180b-\u180f\u2000-\u200f\u2028-\u202f\u205f-\u206f\u2800\u3000\u3164\ud800-\uf8ff\ufdd0-\ufdef\ufe00-\ufe0f\ufeff\uffa0\ufff0-\uffff\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{10ffff}]/u;
const DEVICES = /^(con|prn|aux|nul|conin\$|conout\$|(com|lpt)[0-9¹²³]) *$/i;

/** What a character is called in a sentence. Many of those that aren't allowed can't be seen. */
const nameOf = (character: string) =>
  /[!-~]/.test(character)
    ? character
    : `U+${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;

/** What is wrong with a name by itself. `META-INF/`, the one entry for a folder, isn't for this function. */
export function nameProblem(name: string): Problem | null {
  const no = (rule: string, message: string) => error(rule, message, name);
  if (!name) return no('ZIP-11', 'An entry has no name.');
  if (new TextEncoder().encode(name).length > 240)
    return no('ZIP-11', 'The name is longer than 240 bytes.');
  const parts = name.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..'))
    return no(
      'ZIP-11',
      name.endsWith('/')
        ? 'A folder has an entry of its own. Only files have one.'
        : `The name isn't a path inside the work: it begins with "/", or a part of it is empty, "." or "..".`
    );
  const forbidden = FORBIDDEN.exec(name)?.[0];
  if (forbidden)
    return no('ZIP-12', `The name has a character that isn't allowed: ${nameOf(forbidden)}.`);
  for (const character of name)
    if (!isAssigned(character.codePointAt(0)!))
      return no(
        'ZIP-12',
        `The name has a character that Unicode 15.1 doesn't have: ${nameOf(character)}.`
      );
  if (name.normalize('NFC') !== name)
    return no(
      'ZIP-12',
      "The name isn't in Unicode's normal form C. An accent is a character of its own in it."
    );
  for (const part of parts) {
    if (/^ | $|\.$/.test(part))
      return no('ZIP-13', 'A part of the name begins or ends with a space, or ends with a dot.');
    const start = part.split('.', 1)[0]!;
    if (DEVICES.test(start))
      return no(
        'ZIP-13',
        `Windows can't have a file with this name: ${quote(start.trimEnd())} is a device there.`
      );
  }
  return null;
}

/** The names at the root that have a meaning (ZIP-15). */
const FILES = ['mimetype', 'ayr.json'];
const FOLDERS = ['source', 'META-INF'];
const RESERVED = new Map([...FILES, ...FOLDERS, '__ayr'].map((name) => [fold(name), name]));

/** What is wrong between names: two that are the same somewhere, and those that have a meaning. */
export function namesProblems(names: readonly string[]): Problem[] {
  const problems: Problem[] = [];
  const files = new Map<string, string>();
  const folders = new Map<string, string>();
  for (const name of names) {
    const [first, ...others] = name.split('/') as [string, ...string[]];
    const meaning = RESERVED.get(fold(first));
    const right = others.length ? FOLDERS.includes(first) : FILES.includes(first);
    if (meaning && !right)
      problems.push(
        error(
          'ZIP-15',
          `Only the format itself can use the name ${quote(meaning)} at the root.`,
          name
        )
      );
    const same = fold(name);
    if (files.has(same))
      problems.push(
        error(
          'ZIP-14',
          files.get(same) === name
            ? 'The name is there twice.'
            : `The name differs from ${quote(files.get(same))} only in case.`,
          name
        )
      );
    files.set(same, name);
    for (let at = same.indexOf('/'); at > 0; at = same.indexOf('/', at + 1))
      folders.set(same.slice(0, at), name);
  }
  for (const [same, name] of files) {
    const inside = folders.get(same);
    if (inside)
      problems.push(
        error('ZIP-14', `The name is also that of a folder, in ${quote(inside)}.`, name)
      );
  }
  return problems;
}
