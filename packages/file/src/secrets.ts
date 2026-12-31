// What nobody wants to give away with a file (SEC-23): passwords, keys, settings and source maps. It finds what looks like one,
// in the files that play and in the source, and can miss others.
import { PIECE } from './bytes.js';
import { Sha256 } from './sha256.js';

export interface Finding {
  /** A sentence with the place. What was found is never in it. */
  message: string;
  /** What lets exactly this in: its kind, and a short hash of what was found. Something else of the kind has another one. */
  allow: string;
}

/** Files that say by their name what they are. A permission is for their content, and for a source map only for its name. */
const NAMES: [kind: string, name: RegExp, sentence: string][] = [
  [
    'settings',
    /^\.env(?!\.(example|sample|template)$)(\..*)?$/i,
    'Settings like these often have passwords in them.',
  ],
  [
    'key-file',
    /^(id_(rsa|dsa|ecdsa|ed25519)|.*\.(p12|pfx|jks|keystore|ppk|kdbx))$/i,
    'A file with this name usually has a private key or passwords in it.',
  ],
  [
    'login-file',
    /^(\.npmrc|\.pypirc|[._]netrc|\.git-credentials|\.htpasswd|export_credentials\.cfg)$/i,
    'A file with this name usually has a password or a key in it.',
  ],
  ['source-map', /\.map$/i, 'A source map can have the whole source in it.'],
];

const PRIVATE_KEY = 'private-key';
/** Keys that show by their form what they are. Each is taken to its end, because some begin with the number of an account. */
const KEYS: [kind: string, form: RegExp, what: string][] = [
  [PRIVATE_KEY, /-----BEGIN (?:[A-Z]+ ){0,2}PRIVATE KEY(?: BLOCK)?-----/g, 'a private key'],
  ['aws-key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, 'a key of Amazon Web Services'],
  ['google-key', /\bAIza[\w-]{35}/g, 'a key of Google'],
  [
    'github-token',
    /\b(?:gh[oprsu]_[A-Za-z0-9]{36,250}|github_pat_\w{60,250})/g,
    'a token of GitHub',
  ],
  ['gitlab-token', /\bglpat-[\w-]{20,250}/g, 'a token of GitLab'],
  ['npm-token', /\bnpm_[A-Za-z0-9]{36}/g, 'a token of npm'],
  ['slack-token', /\bxox[abeoprs]-[\w-]{20,250}/g, 'a token of Slack'],
  ['stripe-key', /\b[rs]k_live_[A-Za-z0-9]{16,250}/g, 'a key of Stripe'],
  ['ai-key', /\bsk-(?:ant-|proj-)?[\w-]{32,250}/g, 'a key of an AI service'],
];

/** A text in quotes behind a name such as `apiKey` or `password`. */
const NAMED =
  /(?<name>api[_-]?key|access[_-]?key|private[_-]?key|secret(?:[_-]?key)?|auth[_-]?token|access[_-]?token|bearer|passwd|password)["']?\s*[:=]\s*(?<quote>["'`])(?<value>[^"'`\s]{8,200})\k<quote>/gi;

/** Longer than everything above, so that nothing is cut in two at the end of a piece. */
const OVERLAP = 512;
/** How many are named for a file. With more, somebody has to allow the whole of it, as it is. */
const MOST = 20;

/** What a file has that shouldn't be given away. */
export function secretsIn(path: string, bytes: Uint8Array): Finding[] {
  const found = new Map<string, Finding>();
  for (const { kind, value, message } of search(path, bytes)) {
    const known = `${kind}:${value}`;
    if (found.has(known)) continue;
    if (found.size === MOST) {
      const allow = `more:${hashOf(bytes)}`;
      return [...found.values(), { message: 'It has more of these than are named here.', allow }];
    }
    found.set(known, { message: message(), allow: `${kind}:${hashOf(value ?? bytes)}` });
  }
  return [...found.values()];
}

/** Short, because it only has to tell what somebody has looked at from what they haven't. */
const hashOf = (value: Uint8Array | string) =>
  new Sha256()
    .add(typeof value === 'string' ? new TextEncoder().encode(value) : value)
    .end()
    .slice(0, 8);

interface Seen {
  kind: string;
  /** Without one, it is the whole file. */
  value?: string;
  message(): string;
}

function* search(path: string, bytes: Uint8Array): Generator<Seen> {
  const name = path.slice(path.lastIndexOf('/') + 1);
  for (const [kind, is, sentence] of NAMES)
    if (is.test(name))
      yield { kind, ...(kind === 'source-map' && { value: path }), message: () => sentence };

  // All of them are ASCII, so every kind of file can be read in this way, piece by piece.
  const decoder = new TextDecoder('latin1');
  for (let start = 0; start < bytes.length; start += PIECE) {
    const text = decoder.decode(bytes.subarray(start, start + PIECE + OVERLAP));
    const keys = new Set<string>();
    for (const [kind, form, what] of KEYS)
      for (const { 0: key, index } of text.matchAll(form)) {
        // It belongs to the next piece, which has all of it.
        if (index >= PIECE) break;
        const at = start + index;
        let value = key;
        if (kind === PRIVATE_KEY) {
          const [from, to] = [index + key.length, text.indexOf('-----', index + key.length)];
          value = inside(
            to < 0
              ? decoder.decode(bytes.subarray(start + from, start + from + 2 ** 16))
              : text.slice(from, to)
          );
        }
        keys.add(value);
        yield { kind, value, message: () => `It has ${what} in it, ${placeOf(bytes, at)}.` };
      }
    for (const { groups, index } of text.matchAll(NAMED)) {
      if (index >= PIECE) break;
      const { name, value } = groups as { name: string; value: string };
      const isPassword = /^pass/i.test(name);
      if (isRandom(value, isPassword ? 8 : 16) && !keys.has(value))
        yield {
          kind: isPassword ? 'password' : 'named-key',
          value,
          message: () =>
            `It has a value named "${name}" that looks like a real one, ${placeOf(bytes, start + index)}.`,
        };
    }
  }
}

/** Long enough, and with letters and digits, as real keys have. A word in a story isn't one. */
const isRandom = (value: string, length: number) =>
  value.length >= length && /\d/.test(value) && /[a-z]/i.test(value);

/** What makes a private key this one: its long lines, or else what stands there. `text` is what comes behind its first line. */
function inside(text: string): string {
  const [key = ''] = text.split('-----', 1);
  return key.match(/[A-Za-z0-9+/=]{40,}/g)?.join('') ?? text.slice(0, 100);
}

/** Where a person finds it: the line, and also the byte when that line is long or when there are no lines. */
function placeOf(bytes: Uint8Array, at: number): string {
  if (bytes.includes(0)) return `at byte ${at}`;
  let [line, start] = [1, 0];
  for (let end = bytes.indexOf(10); end >= 0 && end < at; end = bytes.indexOf(10, start)) {
    line++;
    start = end + 1;
  }
  return `in line ${line}${at - start > 200 ? ` at byte ${at - start}` : ''}`;
}
