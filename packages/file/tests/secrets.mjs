// The usual mistakes with passwords and keys, and what looks like one and isn't. Also for the search in the add-on for Godot.

// Every value is made here from its length, so that this file has nothing that looks like one.
const fill = (length, from = 'k7Qw2ZpX9mLt4Rb') => from.repeat(9).slice(0, length);
const [digits, hex] = [
  (length) => fill(length, '5820461937'),
  (length) => fill(length, '9c4e07ab1f'),
];
const lines = `${fill(64)}\n${fill(64)}`;
/** The kind, and the texts that have one. */
export const mistakes = {
  'private-key': [
    `-----BEGIN ${'PRIVATE'} KEY-----\n${lines}\n-----END`,
    `"-----BEGIN RSA ${'PRIVATE'} KEY-----\\nProc-Type: 4,ENCRYPTED\\n\\n${fill(64)}\\n`,
  ],
  'aws-key': [['AK', 'IA', fill(16, 'Q7ZX2M')].join('')],
  'google-secret': [`GOCSPX-${fill(28)}`],
  'azure-key': [`AccountName=x;AccountKey=${fill(86)}==;`],
  'github-token': [`ghp_${fill(36)}`],
  'npm-token': [`npm_${fill(36)}`],
  webhook: [
    `https://hooks.slack.com/services/${fill(40)}`,
    `https://discord.com/api/webhooks/${digits(18)}/${fill(68)}`,
  ],
  'discord-token': [`"M${fill(23)}.${fill(6)}.${fill(38)}"`],
  'telegram-token': [`https://api.telegram.org/bot${digits(10)}:AA${fill(33)}/x`],
  'stripe-key': [`sk_live_${fill(24)}`, `whsec_${fill(32)}`],
  'mail-key': [`SG.${fill(22)}.${fill(43)}`, `key-${hex(32)}`],
  'ai-key': [`sk-${fill(48)}`, `hf_${fill(34)}`, `sk_${hex(48)}`],
  'service-key': [
    `example_key_${fill(43)}`,
    `figd_${fill(40)}`,
    `sk.ey${'J'}${fill(40)}.${fill(22)}`,
  ],
  'signed-token': [`ey${'J'}${fill(20)}.ey${'J'}${fill(700)}.${fill(43)}`],
  header: [
    `{"Authorization": "Bearer ${fill(40)}"}`,
    `["Authorization: Basic ${fill(24)}"]`,
    `xhr.setRequestHeader('X-Api-Key', '${fill(20)}')`,
    `["x-api-key: ${fill(20)}"]`,
  ],
  password: [
    `postgres://app:${fill(20)}@db.example.com/app`,
    `https://ada:${fill(9)}@example.com`,
    `const db = { password: "${fill(12)}" };`,
    `var PASSWORD := "${fill(12)}"`,
    `auth: { user: "ada", pass: "${fill(12)}" }`,
  ],
  'named-key': [
    `https://api.example.com/?appid=${hex(32)}`,
    `const API_KEY := "${fill(32)}"`,
    `const API_KEY: String = "${fill(32)}"`,
    `const apiKey: string | undefined = '${fill(32)}'`,
    `'api_key' => '${fill(32)}'`,
    `const API_KEY := &"${fill(32)}"`,
    `const apiKey = process.env["KEY"] || "${fill(32)}";`,
    `const token = "${fill(24)}";`,
    `headers["access_token"] = "${fill(32)}"`,
    `"{\\"apiKey\\": \\"${fill(32)}\\"}"`,
  ],
  'source-map': ['x = 1;\n//# sourceMappingURL=data:application/json;base64,e30='],
};

// Without quotes only in files for settings, because in a script that is a name for something else.
export const settings = {
  'env.txt': `DB_PASSWORD=${fill(12)}\n`,
  'a.ini': `[default]\r\naws_secret_access_key = ${fill(40)}\r\n`,
  'a.yml': 'database:\n  password: correct-horse-battery # mine\n',
  'config/env': `export SECRET_KEY_BASE=${hex(128)}`,
  'publish.sh': `export API_KEY=${fill(32)}\n`,
  'publish.bat': `set API_KEY=${fill(32)}\r\n`,
};

export const quiet = [
  // What reads a key has its first line, and TLS in the engine of a game does too.
  `if (text.startsWith("-----BEGIN ${'PRIVATE'} KEY-----")) return read(text);`,
  `-----BEGIN ${'PRIVATE'} KEY-----\0-----BEGIN EC ${'PRIVATE'} KEY-----\0${lines}`,
  'RESET_PASSWORD = "/v1/accounts:resetPassword"',
  'password: `test-${run}-1`',
  'https://user:password@example.com and https://example.com:8080/a@2',
  'Authorization: "Bearer " + token1',
  '"a11y_accesskey","a11y_aria_activedescendant_has_tabindex_1"',
  '//# sourceMappingURL=index.js.map',
  'const vue_type_template_id_7ba5bd90_scoped_true_lang_js = 1',
  'export_Everything_does_not_export_a_default_1195',
  'const token = "keyword.operator.new2"; const pass = "shadow1"; TOKEN = "/v1/accounts:signInWithCustomToken"',
  'output_token:"StreamDescription.Shards[-1].ShardId"',
];
