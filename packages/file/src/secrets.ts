// What nobody wants to give away with a file (SEC-23): passwords, keys, settings and source maps. It finds what looks like one,
// in the files that play and in the source, and can miss others. All that it knows is in the two tables, so that another
// program can take them from here. No form needs more than named groups, `(?=`, `(?!` and `(?<!` with one character.
import { PIECE } from './bytes.js';
import { Sha256 } from './sha256.js';

export interface Finding {
  /** A sentence with the place. What was found is never in it. */
  message: string;
  /** What lets exactly this in: its kind, and a short hash of what was found. Something else of the kind has another one. */
  allow: string;
}

export interface Name {
  kind: string;
  name: RegExp;
  sentence: string;
  /** The permission is for the name of the file, because the content changes with every build. Otherwise it is for the content. */
  byName?: true;
}

/** Files that say by their name what they are. */
export const NAMES: readonly Name[] = [
  {
    kind: 'settings',
    name: /^\.env(?!\.(example|sample|template)$)(\..*)?$/i,
    sentence: 'Settings like these often have passwords in them.',
  },
  {
    kind: 'key-file',
    name: /^(id_(rsa|dsa|ecdsa|ed25519)|.*\.(p12|pfx|jks|keystore|ppk|kdbx))$/i,
    sentence: 'A file with this name usually has a private key or passwords in it.',
  },
  {
    kind: 'login-file',
    name: /^(\.npmrc|\.pypirc|[._]netrc|\.git-credentials|\.htpasswd|export_credentials\.cfg)$/i,
    sentence: 'A file with this name usually has a password or a key in it.',
  },
  {
    kind: 'source-map',
    name: /\.map$/i,
    sentence: 'A source map can have the whole source in it.',
    byName: true,
  },
];

export interface Form {
  kind: string;
  /** The group `value` is what the permission is for, or everything when there is none. */
  form: RegExp;
  /** `{name}` is what the group `name` found. */
  what: string;
  /** Only files with such a name are searched for it. */
  files?: RegExp;
  byName?: true;
}

/** Characters with a digit and a letter among them, as real keys have. A word in a story isn't one. */
const mixed = (characters: string, least: number, most = 200) =>
  `(?=${characters}{0,${most}}\\d)(?=${characters}{0,${most}}[a-z])(?<value>${characters}{${least},${most}})`;
const KEY =
  '(?<name>api[_-]?(?:key|token)|access[_-]?key|private[_-]?key|(?:encryption|signing|master)[_-]?key|secret(?:[_-]?key)?|(?:auth|access|refresh|bot)[_-]?token|bearer)';
const PASSWORD = '(?<name>password|passwd|passphrase|pwd)';
/** Short names that also stand for other things, so their values have to look more like real ones. */
const [TOKEN, PASS] = [
  '(?<name>[Tt]oken|TOKEN)',
  '(?<![\\w-])(?<name>(?:\\w{1,20}_)?(?:pass|PASS))',
];
const random = (characters: string, least: number) =>
  `(?=${characters}{0,200}\\d)(?=${characters}{0,200}[a-z])(?=${characters}{0,200}[A-Z])(?<value>${characters}{${least},200})`;
/**
 * Between a name and its value in quotes, also with a type as in GDScript and TypeScript, with something that comes first when it is
 * set, and in a text inside a text.
 */
const IS = `\\\\?["'\`]?\\]?\\s*(?::[\\w\\s&'.<>|]{0,40}=|=>|[:=])\\s*(?:[\\w.?["'\\]]{1,80}\\s{0,9}(?:\\|\\||\\?\\?)\\s*)?[&^@]?\\\\?(?<quote>["'\`])`;
const QUOTED = `[^"'\`\\s\\\\]`;
/** Not a text that gets its value only when it runs. */
const FILLED = '(?![^"\'`\\s]{0,200}\\$\\{)';
/** Settings with one value in a line, without quotes. */
const SETTINGS =
  /(^|\/)([^./]+|\.?[^/]*\.?env(\.[^/]*)?|[^/]*\.(ini|cfg|conf|config|properties|toml|ya?ml|txt|sh|bat|cmd))$/i;
const VALUE = `[^\\s"'\`#;<>{}$]`;
const LINE = '(?:^|\\n)[ \\t]*(?:(?:export|set)[ \\t]+|-[ \\t]+)?[\\w.-]{0,60}?';
const END = '(?=[ \\t]*(?:[#;][^\\n]*)?(?:\\r?\\n|$))';

/**
 * What shows in a text. A known form comes before a name, so that a key behind the name `apiKey` is found once. Each is taken to
 * its end, because some begin with the number of an account.
 */
export const FORMS: readonly Form[] = [
  {
    kind: 'private-key',
    // Programs that read keys have the first line of one in them. A key has long lines behind it.
    form: /-----BEGIN (?:[A-Z]+ ){0,2}PRIVATE KEY(?: BLOCK)?-----(?<value>(?:[^\0-]|-(?!----)){0,300}?[A-Za-z0-9+/=]{40}(?:[^\0-]|-(?!----)){0,16000})/g,
    what: 'a private key',
  },
  { kind: 'aws-key', form: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, what: 'a key of Amazon Web Services' },
  { kind: 'google-key', form: /\bAIza[\w-]{35}/g, what: 'a key of Google' },
  { kind: 'google-secret', form: /\bGOCSPX-[\w-]{28}/g, what: 'a secret of Google' },
  {
    kind: 'azure-key',
    form: /\bAccountKey=(?<value>[A-Za-z0-9+/]{86}==)/g,
    what: 'a key of Microsoft Azure',
  },
  {
    kind: 'github-token',
    form: /\b(?:gh[oprsu]_[A-Za-z0-9]{36,250}|github_pat_\w{60,250})/g,
    what: 'a token of GitHub',
  },
  { kind: 'gitlab-token', form: /\bglpat-[\w-]{20,250}/g, what: 'a token of GitLab' },
  { kind: 'npm-token', form: /\bnpm_[A-Za-z0-9]{36,250}/g, what: 'a token of npm' },
  { kind: 'slack-token', form: /\bxox[abeoprs]-[\w-]{20,250}/g, what: 'a token of Slack' },
  {
    kind: 'webhook',
    form: /\bhttps:\/\/(?:hooks\.slack\.com\/(?:services|workflows|triggers)\/[\w/-]{20,250}|(?:\w{1,20}\.)?discord(?:app)?\.com\/api\/(?:v\d{1,2}\/)?webhooks\/\d{15,25}\/[\w-]{40,250})/g,
    what: 'the address of a webhook',
  },
  {
    kind: 'discord-token',
    form: /\b[MNO][\w-]{23,27}\.[\w-]{6}\.[\w-]{27,60}(?![\w-])/g,
    what: 'a token of a bot for Discord',
  },
  {
    kind: 'telegram-token',
    form: /(?<!\d)\d{8,10}:AA[\w-]{33}(?![\w-])/g,
    what: 'a token of a bot for Telegram',
  },
  {
    kind: 'stripe-key',
    form: /\b(?:[rs]k_live_[A-Za-z0-9]{16,250}|whsec_[A-Za-z0-9+/=]{32,250})/g,
    what: 'a key of Stripe',
  },
  {
    kind: 'mail-key',
    form: /\b(?:SG\.[\w-]{22}\.[\w-]{43}|key-[0-9a-f]{32})(?![\w-])/g,
    what: 'a key of a service for e-mail',
  },
  {
    kind: 'ai-key',
    form: /\b(?:sk-(?:ant-|proj-)?[\w-]{32,250}|hf_[A-Za-z0-9]{34,250}|gsk_[A-Za-z0-9]{40,250}|xai-[A-Za-z0-9]{40,250}|r8_[A-Za-z0-9]{37,250}|sk_[0-9a-f]{48})(?![\w-])/g,
    what: 'a key of an AI service',
  },
  {
    kind: 'service-key',
    // Many services put a name in front of 32 random bytes in Base64.
    // A sentence that a program has made a name of has more words than they have.
    form: /\b[a-z]{2,12}_(?:[a-z]{2,8}_)?(?!(?:[A-Za-z0-9]{0,20}_){4})(?=(?:[\w-]{0,40}?\d){2})(?=[\w-]{0,40}[A-Z])(?=[\w-]{0,40}[a-z])[\w-]{40,64}(?![\w-])/g,
    what: 'something that looks like a key of a service',
  },
  {
    kind: 'service-key',
    form: /\b(?:shp(?:at|ca|pa|ss)_[0-9a-f]{32}|dop_v1_[0-9a-f]{64}|dckr_pat_[\w-]{27}|figd_[\w-]{40}|pypi-[\w-]{60,250}|sk\.eyJ[\w-]{20,250}\.[\w-]{20,40})(?![\w-])/g,
    what: 'a key of a service',
  },
  { kind: 'supabase-key', form: /\bsb_secret_[\w-]{20,250}/g, what: 'a secret key of Supabase' },
  {
    kind: 'signed-token',
    form: /\beyJ[\w-]{10,500}\.eyJ[\w-]{10,4000}\.[\w-]{20,700}/g,
    what: 'a signed token (JWT)',
  },
  {
    kind: 'header',
    form: new RegExp(
      `(?<name>authorization)\\\\?["'\`]?\\s*[:=,\\]]\\s*(?:=\\s*)?\\\\?["'\`]?(?:basic|bearer|token)\\s+${mixed('[\\w.~+/=-]', 16, 2000)}`,
      'gi'
    ),
    what: 'a login behind "{name}"',
  },
  {
    kind: 'header',
    form: new RegExp(
      `\\b(?<name>(?:[a-z]{1,20}-){0,2}(?:api-key|auth-token|access-token))(?::|\\\\?["'\`]\\s*,)\\s*\\\\?["'\`]?${mixed('[\\w.~+/=-]', 16)}`,
      'gi'
    ),
    what: 'a key behind "{name}"',
  },
  {
    kind: 'password',
    form: new RegExp(
      `:\\/\\/[^\\s:/@"'\`<>]{0,100}:${mixed(`[^\\s:/@"'\`<>{}$]`, 6)}@(?=[\\w[])`,
      'gi'
    ),
    what: 'an address with a password',
  },
  {
    kind: 'named-key',
    form: new RegExp(
      `[?&](?<name>app_?id|(?:app|api)?_?key|(?:auth_|access_)?token|(?:client_)?secret)=${mixed('[\\w-]', 16)}`,
      'gi'
    ),
    what: 'an address with a value named "{name}" that looks like a real one',
  },
  {
    kind: 'named-key',
    form: new RegExp(`${KEY}${IS}${FILLED}${mixed(QUOTED, 16)}\\\\?\\k<quote>`, 'gi'),
    what: 'a value named "{name}" that looks like a real one',
  },
  {
    kind: 'password',
    // What begins like a path is the address of a page for passwords.
    form: new RegExp(`${PASSWORD}${IS}${FILLED}(?!\\.?/)${mixed(QUOTED, 8)}\\\\?\\k<quote>`, 'gi'),
    what: 'a value named "{name}" that looks like a real one',
  },
  {
    kind: 'named-key',
    form: new RegExp(
      `${TOKEN}${IS}${FILLED}(?!\\.?/)${random('[\\w.~+/=:-]', 20)}\\\\?\\k<quote>`,
      'g'
    ),
    what: 'a value named "{name}" that looks like a real one',
  },
  {
    kind: 'password',
    form: new RegExp(`${PASS}${IS}${FILLED}(?!\\.?/)${random(QUOTED, 8)}\\\\?\\k<quote>`, 'g'),
    what: 'a value named "{name}" that looks like a real one',
  },
  {
    kind: 'named-key',
    form: new RegExp(
      `${LINE}${KEY}[\\w-]{0,30}[ \\t]*[:=][ \\t]*(?!\\.{0,2}/)${mixed(VALUE, 16)}${END}`,
      'gi'
    ),
    what: 'a value named "{name}" that looks like a real one',
    files: SETTINGS,
  },
  {
    kind: 'password',
    // Here also words with something between them, such as correct-horse-battery.
    form: new RegExp(
      `${LINE}${PASSWORD}[ \\t]*[:=][ \\t]*(?!\\.?/)(?:${mixed(VALUE, 8)}|(?<words>[a-z]{2,30}(?:[-_!@$%^&*+][a-z]{2,30}){2,9}))${END}`,
      'gi'
    ),
    what: 'a value named "{name}" that looks like a real one',
    files: SETTINGS,
  },
  {
    kind: 'source-map',
    form: /(?:\/\/|\/\*)[#@]\s{0,9}sourceMappingURL=data:/g,
    what: 'a source map, which can have the whole source in it,',
    byName: true,
  },
];

/** Longer than everything above, so that nothing is cut in two at the end of a piece. */
const OVERLAP = 2 ** 15;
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

function* search(path: string, given: Uint8Array): Generator<Seen> {
  const file = path.slice(path.lastIndexOf('/') + 1);
  for (const { kind, name, sentence, byName } of NAMES)
    if (name.test(file)) yield { kind, ...(byName && { value: path }), message: () => sentence };

  const bytes = inUtf8(given);
  const forms = FORMS.filter(({ files }) => !files || files.test(path));
  // All of them are ASCII, so every kind of file can be read in this way, piece by piece.
  const decoder = new TextDecoder('latin1');
  for (let start = 0; start < bytes.length; start += PIECE) {
    const text = decoder.decode(bytes.subarray(start, start + PIECE + OVERLAP));
    const known = new Set<string>();
    for (const { kind, form, what, byName } of forms)
      for (const { 0: all, index, groups } of text.matchAll(form)) {
        // It belongs to the next piece, which has all of it.
        if (index >= PIECE) break;
        const { name = '', value = groups?.['words'] ?? all } = groups ?? {};
        if (known.has(value)) continue;
        known.add(value);
        const at = start + index + Math.max(0, all.indexOf(name));
        yield {
          kind,
          value: byName ? path : value,
          message: () => `There is ${what.replace('{name}', name)} ${placeOf(bytes, at)}.`,
        };
      }
  }
}

/** A text in UTF-16, which some editors on Windows write, in the characters that everything here looks for. */
function inUtf8(bytes: Uint8Array): Uint8Array {
  const [first, second] = bytes;
  const label =
    first === 0xff && second === 0xfe
      ? 'utf-16le'
      : first === 0xfe && second === 0xff
        ? 'utf-16be'
        : null;
  return label ? new TextEncoder().encode(new TextDecoder(label).decode(bytes)) : bytes;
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
