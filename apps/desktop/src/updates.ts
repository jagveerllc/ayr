// Newer versions of the app. It asks the page of the releases on GitHub for the number of the newest one, and says nothing about the
// person. Where the app is signed, it gets that version itself, and takes it when the person closes it: macOS lets only
// signed apps do so. Everywhere else it says where to get it. On Linux, the system installs programs.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, net } from 'electron';
import updater from 'electron-updater';

export interface Newer {
  version: string;
  address?: string;
}

const DAY = 24 * 3600_000;
const RELEASES = 'https://github.com/jagveerllc/ayr/releases';
const FILE = join(app.getPath('userData'), 'app.json');

/** What packaging.mjs writes into package.json. */
const { installs = false }: { installs?: boolean } = JSON.parse(
  await readFile(join(app.getAppPath(), 'package.json'), 'utf8')
);

/** For each system, the file that says what is newest, and the end of the name of what to install. */
const [LIST, KIND] = {
  darwin: ['latest-mac.yml', `mac-${process.arch}.dmg`],
  win32: ['latest.yml', 'windows-x64.exe'],
}[process.platform as string] ?? ['latest-linux.yml', 'linux-x64'];

/** A deb or an rpm: the package says so itself. */
const kindOfLinux = () =>
  readFile(join(process.resourcesPath, 'package-type'), 'utf8').then(
    (text) => (text.trim() === 'rpm' ? '.rpm' : '.deb'),
    () => '.deb'
  );

let tell: (newer: Newer) => void;
/** Comes when there is a newer version. */
export const newer = new Promise<Newer>((done) => (tell = done));

/** `1.0.0` is also newer than a version to try before it, such as `1.0.0-rc.1`. */
function isNewer(version: string) {
  const [own, isToTry] = app.getVersion().split('-') as [string, string?];
  const order = version.localeCompare(own, 'en', { numeric: true });
  return order > 0 || (order === 0 && Boolean(isToTry));
}

/** Whether the person wants this. With an answer, it keeps that. */
export async function looks(answer?: boolean): Promise<boolean> {
  if (answer === undefined)
    return readFile(FILE, 'utf8')
      .then((text) => JSON.parse(text).looks !== false)
      .catch(() => true);
  await writeFile(FILE, JSON.stringify({ looks: answer }));
  if (answer) again();
  return answer;
}

async function look() {
  if (!(await looks())) return;
  if (installs) {
    await updater.autoUpdater.checkForUpdates();
    return;
  }
  const answer = await net.fetch(`${RELEASES}/latest/download/${LIST}`);
  const [, version] = (answer.ok && /^version: (\d+\.\d+\.\d+)$/m.exec(await answer.text())) || [];
  if (!version || !isNewer(version)) return;
  const kind = process.platform === 'linux' ? KIND + (await kindOfLinux()) : KIND;
  tell({ version, address: `${RELEASES}/latest/download/Ayrport-Player-${kind}` });
}

/** Without a network, it is the next time. */
const again = () => void look().catch(() => {});

export function lookForUpdates() {
  if (!app.isPackaged) return;
  if (installs) {
    const { autoUpdater } = updater;
    autoUpdater.logger = null;
    // Who has a version to try gets the next one for everybody too.
    autoUpdater.allowPrerelease = false;
    // It would send a number of its own that stays the same for each computer.
    autoUpdater.requestHeaders = { 'x-user-staging-id': '' };
    autoUpdater.on('update-downloaded', ({ version }) => tell({ version }));
    autoUpdater.on('error', () => {});
  }
  again();
  setInterval(again, DAY).unref();
}
