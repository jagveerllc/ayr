# The Ayrport Player for the desktop

The [Ayrport Player](../../packages/player/README.md) as an app for macOS, Windows and Linux. It opens `.ayr` files with a double click, keeps
them with your progress, and needs no network. No work can reach the internet in it.

- [Install it](#install-it)
- [How it is made](#how-it-is-made)
- [Work on it](#work-on-it)
- [Test it](#test-it)

## Install it

The files are on [the page of the newest version](https://github.com/jagveerllc/ayr/releases/latest):

| System | File |
| --- | --- |
| macOS with an Apple chip | `Ayrport-Player-mac-arm64.dmg` |
| macOS with an Intel chip | `Ayrport-Player-mac-x64.dmg` |
| Windows | `Ayrport-Player-windows-x64.exe` |
| Debian, Ubuntu and others with `.deb` | `Ayrport-Player-linux-x64.deb` |
| Fedora, openSUSE and others with `.rpm` | `Ayrport-Player-linux-x64.rpm` |

Once a day the app asks GitHub for the number of the newest version, and says nothing about you or your files. On macOS and Windows it gets that
version and takes it when you close the app. On Linux it says that there is one. You can turn this off under "About this player". The app knows
no other name on the internet, so behind a proxy that has a name it finds no newer versions: look at the page above then.

A work can keep every key for itself. **Alt+←**, on a Mac **⌘[**, always pauses it, and a second time closes it. **F11**, on a Mac **⌃⌘F**, fills
the screen. When a work takes the full screen, the app says that **Esc** leaves it. **Ctrl** with **+** or **−**, on a Mac **⌘**, makes everything
larger or smaller. For a work that keeps every key, pause it first.

When you remove the app, the files that it kept and your progress stay on the computer, and are there again when you install it anew. To
remove them too, delete this folder afterwards:

| System | Folder |
| --- | --- |
| macOS | `~/Library/Application Support/Ayrport Player` |
| Windows | `%APPDATA%\Ayrport Player` |
| Linux | `~/.config/Ayrport Player` |

You can write it like this into **Go to Folder** in the Finder, or into the address bar of the Explorer.

## How it is made

It is [Electron](https://www.electronjs.org/) around the same page that a browser gets, not one line of it changed. With Chromium in the app, a work
looks the same on all three systems, and the only engine that can close every way to the internet is always there.

- [`src/session.ts`](src/session.ts) answers all addresses itself, from what [`packages/player`](../../packages/player/src/answers.ts) says: the page is
  at `https://player`, and works are at `https://s0.player` to `https://s15.player`. There is no server and no port. Each work has a process of
  its own, and no two addresses share a cookie.
- Everything else that a page asks for is refused by the headers of the player, by the app, and by a proxy that doesn't exist. The names of other
  computers are unknown to the app, but for GitHub's.
- The page gets a few functions of the app ([`src/preload.ts`](src/preload.ts)), and a work gets nothing. Neither has Node.
- A window never goes to another website. A link opens in your browser, and only when it is a website.

What people keep belongs to the address `https://player` and to the app's identifier. Changing one of them would take it away.

## Work on it

It has dependencies of its own, so that nobody has to get Electron to work on the format:

```sh
tools/desktop.sh build                     # the player and the app
cd apps/desktop && npm start               # after a change in src
npm start -- ../../tests/players/silent.ayr
tools/desktop.sh package                   # what people install, in apps/desktop/artifacts
```

What you package yourself isn't signed. macOS opens it only after you allow it in System Settings, under Privacy & Security.
[Releases](../../docs/release.md#signatures-of-the-app) says how the signed ones are made.

## Test it

```sh
tools/desktop.sh test
```

This runs the tests of the player in the app, among them every work of [the test collection](../../tests/README.md#test-a-player) and the works that
try to get at others, and then what only the app has. Playwright starts Chromium with parts of it turned off, and
[`as-installed.cjs`](tests/as-installed.cjs) turns them on again, so that the tests see what people get. Linux needs `xvfb-run` for it. `tools/desktop.sh install` installs the packaged app and opens
a file with it: use it only on a computer that you don't need any more. A pull request does both on all three systems.
