// License expressions of SPDX 3.0.1 (LIST-9): names, `+`, WITH, AND, OR and parentheses.
import { quote } from './problem.js';
import { EXCEPTIONS, LICENSES, SPDX_VERSION } from './tables.js';

const small = (names: string) => new Set(names.toLowerCase().split(' '));
let known: { licenses: Set<string>; exceptions: Set<string> } | undefined;

/**
 * What is wrong with an expression. `unknown` is for a name that isn't on the list as it is in this package: it can be a
 * typing mistake or a newer name.
 */
export function licenseProblem(text: string): { wrong: string; unknown?: true } | null {
  known ??= { licenses: small(LICENSES), exceptions: small(EXCEPTIONS) };
  const { licenses, exceptions } = known;
  const words = text.match(/[()]|[^() ]+/g) ?? [];
  let at = 0;
  const odd: string[] = [];
  const operator = (word: string | undefined, name: string) =>
    word === name || word === name.toLowerCase();
  const isName = (word: string | undefined): word is string =>
    word !== undefined && !/^([()+]|and|or|with)$/i.test(word);

  /** One license, or an expression in parentheses. Returns what is wrong. */
  const one = (): string | null => {
    const word = words[at++];
    if (word === '(') {
      const wrong = all();
      return wrong ?? (words[at++] === ')' ? null : 'a parenthesis stays open');
    }
    if (!isName(word))
      return word ? `there is no license before ${quote(word)}` : 'a license is missing at the end';
    if (/^(LicenseRef|DocumentRef)-/i.test(word))
      return `${quote(word)} isn't on SPDX's list. Give the license a "name" and its text in a "file" instead`;
    if (!licenses.has(word.toLowerCase().replace(/\+$/, ''))) odd.push(word);
    if (operator(words[at], 'WITH')) {
      at++;
      const exception = words[at++];
      if (!isName(exception)) return 'an exception is missing behind WITH';
      if (!exceptions.has(exception.toLowerCase())) odd.push(exception);
    }
    return null;
  };
  const all = (): string | null => {
    for (;;) {
      const wrong = one();
      if (wrong) return wrong;
      if (!operator(words[at], 'AND') && !operator(words[at], 'OR')) return null;
      at++;
    }
  };

  let wrong = all();
  if (!wrong && at < words.length)
    wrong =
      words[at] === ')'
        ? 'there is a parenthesis too many'
        : `AND or OR is missing before ${quote(words[at])}`;
  if (wrong) return { wrong: `${quote(text)} isn't a license expression: ${wrong}.` };
  return odd.length
    ? { wrong: `${quote(odd[0])} isn't on the SPDX License List ${SPDX_VERSION}.`, unknown: true }
    : null;
}
