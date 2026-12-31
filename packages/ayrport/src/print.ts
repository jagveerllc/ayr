// What the commands print. Names and texts in a work are a stranger's, and some characters would steer the terminal or turn the
// line around, so those are shown as their numbers.
import type { Problem } from '@jagveerllc/ayrport-file';

/** Controls but for the line break, and the characters that change the direction of a text. */
const STEERING = /[\0-\x09\x0b-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g;
const number = (character: string) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`;

/** Several lines, whose line breaks are ours. */
export const plain = (text: string) => text.replace(STEERING, number);
/** A text for one line. */
export const line = (text: string) => plain(text).replaceAll('\n', number);
/** Escaped in this way, it is still the same JSON. */
export const json = (value: unknown) => plain(JSON.stringify(value));

export const say = (text: string) => console.log(text);

/** The errors and then the warnings. The same one about several files is one line. Behind a secret is what lets it in. */
export function problemLines(problems: readonly Problem[]): string[] {
  const groups = new Map<string, Problem & { entries: string[] }>();
  for (const problem of problems) {
    const key = JSON.stringify([problem.level, problem.rule, problem.message, problem.allow]);
    const group = groups.get(key) ?? { ...problem, entries: [] };
    if (problem.entry !== undefined) group.entries.push(problem.entry);
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort((a, b) => Number(a.level === 'warning') - Number(b.level === 'warning'))
    .map(({ level, rule, message, allow, entries }) => {
      const where = entries.length ? `${some(entries)}: ` : '';
      const permission = allow && level === 'error' ? ` --allow ${line(allow)}` : '';
      return `     ${level}: ${where}${line(message)} [${rule}]${permission}`;
    });
}

/** The problems about hidden details, and what helps when they can go. */
export const hiddenLines = (problems: readonly Problem[]): string[] => [
  ...problemLines(problems),
  ...(problems.some(({ removable }) => removable)
    ? ['     ayrport pack --without-details takes that out, and your own files stay as they are.']
    : []),
];

/** The first of these names, and how many there are besides. */
export function some(names: readonly string[], shown = 3): string {
  const few = names.length > shown + 1 ? names.slice(0, shown) : names;
  const others = names.length - few.length;
  return `${few.map(line).join(', ')}${others ? ` and ${others} more` : ''}`;
}

/** The title and the version of a work, as far as its list has them. */
export function titleOf(contents: { title?: unknown; version?: unknown } | null): string {
  return [contents?.title, contents?.version]
    .filter((text) => typeof text === 'string')
    .map((text) => line([...text].slice(0, 80).join('')))
    .join(' ');
}

export function sizeOf(bytes: number): string {
  if (bytes < 1000) return `${bytes} bytes`;
  if (bytes < 2 ** 20) return `${(bytes / 2 ** 10).toFixed(1)} KiB`;
  return `${(bytes / 2 ** 20).toFixed(1)} MiB`;
}

export const RULES = 'What each rule says: https://github.com/jagveerllc/ayr/tree/main/spec#readme';
