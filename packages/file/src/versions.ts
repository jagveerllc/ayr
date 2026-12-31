/**
 * Which of two versions of a work is newer, by Semantic Versioning 2.0: more than 0 when `a` is, less than 0 when `b` is, and
 * 0 when they are the same.
 */
export function compareVersions(a: string, b: string): number {
  const [left, right] = [parts(a), parts(b)];
  // What comes behind a hyphen is before the version itself: 1.0.0-beta, then 1.0.0.
  if (!left.before.length !== !right.before.length && !compare(left.numbers, right.numbers))
    return left.before.length ? -1 : 1;
  return compare(left.numbers, right.numbers) || compare(left.before, right.before);
}

function parts(version: string): { numbers: string[]; before: string[] } {
  const [, numbers = '', before] = /^([^-]*)(?:-(.*))?$/s.exec(version) ?? [];
  return { numbers: numbers.split('.'), before: before?.split('.') ?? [] };
}

function compare(a: readonly string[], b: readonly string[]): number {
  for (const [i, left] of a.entries()) {
    const right = b[i];
    if (right === undefined) return 1;
    if (left === right) continue;
    const [one, other] = [left, right].map((part) => /^\d+$/.test(part));
    // Numbers come before words. They can be longer than what JavaScript counts exactly.
    if (one !== other) return one ? -1 : 1;
    return (one && left.length - right.length) || (left < right ? -1 : 1);
  }
  return a.length - b.length;
}
