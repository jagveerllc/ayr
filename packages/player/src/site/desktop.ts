// The app for the desktop shows this page too, and puts `ayrportDesktop` into it. Here is what the two say to each other, and the
// files that people get it with.

declare const VERSION: string;

/** What the app says when there is a newer version of it. */
export interface Newer {
  version: string;
  /** Where to get it. Without this, the app has it already, and takes it when the person closes the app. */
  address?: string;
}

export interface Desktop {
  isMac: boolean;
  /** Whether something of the player is over the work. In the app, `inert` doesn't keep the keys from it. */
  covers(is: boolean): void;
  /** What its key for the way back does. A work can fill the history, so the app doesn't use that. */
  onBack(run: () => void): void;
  /** Whether it looks for newer versions. With an answer of the person, it keeps that. */
  looks(answer?: boolean): Promise<boolean>;
  /** Comes when there is one. */
  newer(): Promise<Newer>;
  /** Opens the licenses of what others made and is in the app. */
  licenses(): void;
}

export const desktop = (globalThis as { ayrportDesktop?: Desktop }).ayrportDesktop;

const { userAgent, maxTouchPoints } = navigator;
/** An iPad says that it is a Mac. */
export const isApple =
  /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);

const PROJECT = 'https://github.com/jagveerllc/ayr';

/** What people can do as long as the app has no signature, for each system. */
export const GUIDE = `${PROJECT}/blob/main/apps/desktop/README.md#not-signed-yet`;

type System = 'Mac' | 'Windows' | 'Linux';
/** A system, and its files: which computers each is for, and its name. The names are those of apps/desktop/packaging.mjs. */
const SYSTEMS: [name: System, sign: RegExp, files: [who: string, file: string][]][] = [
  [
    'Mac',
    /Macintosh/,
    [
      ['Apple chip', 'Ayrport-Player-mac-arm64.dmg'],
      ['Intel chip', 'Ayrport-Player-mac-x64.dmg'],
    ],
  ],
  ['Windows', /Windows/, [['', 'Ayrport-Player-windows-x64.exe']]],
  [
    'Linux',
    /X11; Linux|Wayland; Linux/,
    [
      ['Debian, Ubuntu', 'Ayrport-Player-linux-x64.deb'],
      ['Fedora, openSUSE', 'Ayrport-Player-linux-x64.rpm'],
    ],
  ],
];

export interface Download {
  label: string;
  address: string;
}

/** Which system this computer has, what it can take, and then what others can. Nothing for a system that has no app. */
export function downloads(): { system: System; here: Download[]; others: Download[] } | null {
  const mine = !isApple && SYSTEMS.find(([, sign]) => sign.test(userAgent));
  if (!mine) return null;
  // The page of the newest version stays at one address. A version to try has only its own.
  const files = VERSION.includes('-') ? `download/v${VERSION}` : 'latest/download';
  const of = ([name, , each]: (typeof SYSTEMS)[number]) =>
    each.map(([who, file]) => ({
      label: who ? `${name} (${who})` : name,
      address: `${PROJECT}/releases/${files}/${file}`,
    }));
  const others = SYSTEMS.filter((one) => one !== mine).flatMap(of);
  return { system: mine[0], here: of(mine), others };
}
