// What nobody wants to give away with a file (SEC-23): passwords, keys, settings and source maps. It finds what looks like one,
// in the files that play and in the source, and can miss others.

const NAMES: [RegExp, string][] = [
  [
    /^\.env(?!\.(example|sample|template)$)(\..*)?$/i,
    'Settings like these often have passwords in them.',
  ],
  [
    /^(id_(rsa|dsa|ecdsa|ed25519)|.*\.(p12|pfx|jks|keystore|ppk|kdbx))$/i,
    'A file with this name usually has a private key or passwords in it.',
  ],
  [
    /^(\.npmrc|\.pypirc|[._]netrc|\.git-credentials|\.htpasswd|export_credentials\.cfg)$/i,
    'A file with this name usually has a password or a key in it.',
  ],
  [/\.map$/i, 'A source map can have the whole source in it.'],
];

/** Keys that show by their form what they are. */
const KEYS: [RegExp, string][] = [
  [/-----BEGIN (?:[A-Z]+ ){0,2}PRIVATE KEY(?: BLOCK)?-----/, 'a private key'],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/, 'a key of Amazon Web Services'],
  [/\bAIza[\w-]{35}/, 'a key of Google'],
  [/\b(?:gh[oprsu]_[A-Za-z0-9]{36}|github_pat_\w{60})/, 'a token of GitHub'],
  [/\bglpat-[\w-]{20}/, 'a token of GitLab'],
  [/\bnpm_[A-Za-z0-9]{36}/, 'a token of npm'],
  [/\bxox[abeoprs]-[\w-]{20}/, 'a token of Slack'],
  [/\b[rs]k_live_[A-Za-z0-9]{16}/, 'a key of Stripe'],
  [/\bsk-(?:ant-|proj-)?[\w-]{32}/, 'a key of an AI service'],
];

/** A text in quotes behind a name such as `apiKey` or `password`. */
const NAMED =
  /(?<name>api[_-]?key|access[_-]?key|private[_-]?key|secret(?:[_-]?key)?|auth[_-]?token|access[_-]?token|bearer|passwd|password)["']?\s*[:=]\s*(?<quote>["'`])(?<value>[^"'`\s]{8,200})\k<quote>/gi;

const PIECE = 2 ** 20;
const OVERLAP = 512;

/** What a file has that shouldn't be given away, each a sentence. */
export function secretsIn(path: string, bytes: Uint8Array): string[] {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const found = new Set(NAMES.filter(([is]) => is.test(name)).map(([, sentence]) => sentence));
  // All of them are ASCII, so every kind of file can be read in this way, piece by piece.
  const decoder = new TextDecoder('latin1');
  for (let at = 0; at < bytes.length; at += PIECE) {
    const text = decoder.decode(bytes.subarray(at, at + PIECE + OVERLAP));
    for (const [is, what] of KEYS) if (is.test(text)) found.add(`It has ${what} in it.`);
    for (const { groups } of text.matchAll(NAMED)) {
      const { name, value } = groups as { name: string; value: string };
      if (isRandom(value, /^pass/i.test(name) ? 8 : 16))
        found.add(`It has a value named "${name}" that looks like a real one.`);
    }
  }
  return [...found];
}

/** Long enough, and with letters and digits, as real keys have. A word in a story isn't one. */
const isRandom = (value: string, length: number) =>
  value.length >= length && /\d/.test(value) && /[a-z]/i.test(value);
