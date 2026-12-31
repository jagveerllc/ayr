// Installs what `npm run package` has made, as a person does, opens a file with it and plays that to its end. It is for a machine
// that nobody needs any more, because the app stays there: node tests/installed.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { arch, env, platform } from 'node:process';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { LISTEN, Player } from '../../../packages/player/tests/player.mjs';
import { signatureOf } from '../signing.mjs';
import { PLAYER } from './desktop.mjs';

const PORT = 9229;
/** A release is signed when package.json says so. Whatever else has a signature needs a right one too. */
const { signed } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const mustBeSigned = signed && Boolean(env.TAG_NAME);
const REGISTER =
  '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
const file = fileURLToPath(new URL('../../../tests/players/silent.ayr', import.meta.url));
const made = (name) =>
  fileURLToPath(new URL(`../artifacts/Ayrport-Player-${name}`, import.meta.url));
const run = (program, ...words) => execFileSync(program, words, { encoding: 'utf8' });

/** Installs it, checks that the system knows its files, and says how to open one. */
const SYSTEMS = {
  linux() {
    // `gio` is what desktops ask. A machine without one may not have it.
    run('sudo', 'apt-get', 'install', '-y', 'libglib2.0-bin', made('linux-x64.deb'));
    const kind = run('gio', 'info', '-a', 'standard::content-type', file);
    assert.match(kind, /application\/vnd\.ayrport\.ayr\+zip/);
    const app = run('xdg-mime', 'query', 'default', 'application/vnd.ayrport.ayr+zip');
    assert.match(app, /ayrport-player\.desktop/);
    return ['ayrport-player', (words) => [file, ...words]];
  },
  async win32() {
    const { status } = await signatureOf(made('windows-x64.exe'));
    if (mustBeSigned || status !== 'NotSigned') assert.equal(status, 'Valid');
    run(made('windows-x64.exe'), '/S');
    const kind = /REG_SZ\s+(.+)/.exec(
      run('reg', 'query', 'HKCU\\Software\\Classes\\.ayr', '/ve')
    )[1];
    const key = `HKCU\\Software\\Classes\\${kind.trim()}\\shell\\open\\command`;
    const [, program] = /REG_SZ\s+"([^"]+)"/.exec(run('reg', 'query', key, '/ve'));
    return [program, (words) => [file, ...words]];
  },
  darwin() {
    const volume = mkdtempSync(join(tmpdir(), 'ayr-volume-'));
    run('hdiutil', 'attach', '-nobrowse', '-mountpoint', volume, made(`mac-${arch}.dmg`));
    run('cp', '-R', join(volume, 'Ayrport Player.app'), '/Applications/');
    run('hdiutil', 'detach', volume);
    const app = '/Applications/Ayrport Player.app';
    run('codesign', '--verify', '--deep', '--strict', app);
    const { stderr } = spawnSync('codesign', ['--display', '--verbose=2', app], {
      encoding: 'utf8',
    });
    if (mustBeSigned || !stderr.includes('Signature=adhoc'))
      run('spctl', '--assess', '--type', 'execute', app);
    // Finder tells the system about an app that a person puts there.
    run(REGISTER, '-f', app);
    // Without the name of an app: the system has to know which one is for this file.
    return ['open', (words) => ['-W', file, '--args', ...words]];
  },
};

const [program, words] = await SYSTEMS[platform]();
const store = mkdtempSync(join(tmpdir(), 'ayr-installed-'));
const app = spawn(
  program,
  words([
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${store}`,
    ...(env.NO_SANDBOX ? ['--no-sandbox'] : []),
  ]),
  { stdio: 'inherit' }
);
// The file is on the screen when the app itself says so. Playwright comes only when nothing moves there any more: while frames
// load, it can take one of them for the page.
let [before, now] = ['', ''];
for (let left = 60; !now.includes(`${PLAYER}#work=`) || now !== before; left--) {
  assert.ok(left, `the app doesn’t open the file: ${now}`);
  await setTimeout(1000);
  before = now;
  now = await fetch(`http://127.0.0.1:${PORT}/json/list`).then(
    (answer) => answer.text(),
    () => ''
  );
}
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
const [context] = browser.contexts();
context.setDefaultTimeout(20_000);
const page = context.pages()[0] ?? (await context.waitForEvent('page'));
await page.locator('#start').waitFor();
await page.addInitScript(LISTEN);
await page.goto(PLAYER);
const player = new Player(page);
await player.choose(file);
await player.start();
const { result, details } = await player.result();
assert.equal(result, 'won', JSON.stringify(details));
console.log(
  `${await page.evaluate(() => navigator.userAgent)}\nIt opens a file, and the work ends as it should.`
);
await browser.close();
app.kill();
if (platform === 'darwin') run('osascript', '-e', 'quit app "Ayrport Player"');
await setTimeout(1000);
rmSync(store, { recursive: true, force: true, maxRetries: 5 });
process.exit();
