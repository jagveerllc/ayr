/**
 * What a reader says about a file, in the words of the test collection:
 *
 * - `open`: it follows every rule that a reader checks
 * - `refuse`: it breaks one of them
 * - `damaged`: something in it isn't what its contents list says
 * - `version`: it is of a version of the format that this reader doesn't know
 * - `size`: it is larger than this reader opens. Nothing is wrong with it
 */
export type Answer = 'open' | 'refuse' | 'damaged' | 'version' | 'size';

/** What a file can say without showing it: where it was made, by whom, with which device, and in whose home folder. */
export type Hidden = 'place' | 'name' | 'serial' | 'home';

export interface Problem {
  /** An `error` breaks a rule, or keeps a work from being packed. A `warning` is worth a look. */
  level: 'error' | 'warning';
  /** The number of the rule, such as `ZIP-3`. */
  rule: string;
  /** A sentence for a person, which stands alone. What it quotes from the file was written by a stranger. */
  message: string;
  /** The name of the entry it is about. */
  entry?: string;
  /** For something that looks like a password or a key (SEC-23): what `pack` takes in `allow` to let exactly this in. */
  allow?: string;
  /** What a picture, a sound, a film or a drawing says without showing it (SEC-23). */
  hidden?: Hidden[];
  /** `withoutDetails` can take all of that out. */
  removable?: true;
}

export const error = (rule: string, message: string, entry?: string): Problem => ({
  level: 'error',
  rule,
  message,
  ...(entry !== undefined && { entry }),
});

export const warning = (rule: string, message: string, entry?: string): Problem => ({
  ...error(rule, message, entry),
  level: 'warning',
});

/** A file, or an entry of it, that can't be used. The message is that of the first problem. */
export class Refused extends Error {
  override name = 'Refused';
  constructor(
    readonly answer: Exclude<Answer, 'open'>,
    readonly problems: Problem[],
    /** The version of the format that the file follows, when that can be read. */
    readonly format: string | null = null
  ) {
    const [first] = problems;
    super(
      first ? `${first.entry ? `${first.entry}: ` : ''}${first.message} [${first.rule}]` : answer
    );
  }
}

/** Something from the file inside a sentence, cut to a length that leaves the sentence readable. */
export function quote(value: unknown): string {
  const text = typeof value === 'string' ? value : (JSON.stringify(value) ?? 'nothing');
  const start = [...text.slice(0, 200)].slice(0, 60).join('');
  return `"${start}${start.length < text.length ? '…' : ''}"`;
}

/** `a, b or c`. */
export const either = (words: readonly string[]): string =>
  words.length < 2 ? words.join() : `${words.slice(0, -1).join(', ')} or ${words.at(-1)}`;
