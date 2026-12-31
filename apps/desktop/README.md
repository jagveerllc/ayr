# The Ayrport Player for the desktop

The [Ayrport Player](../../packages/player/README.md) as an app for macOS, Windows and Linux. It opens `.ayr` files with a double click, keeps
them with your progress, and needs no network. No work can reach the internet in it.

- [Install it](#install-it)
- [Not signed yet](#not-signed-yet): what your system says about it, and how to open it
- [Newer versions](#newer-versions)
- [Keys](#keys)
- [Remove it](#remove-it)
- [How it is made](#how-it-is-made)
- [Work on it](#work-on-it)
- [Test it](#test-it)

## Install it

The files are with the newest version, on [the page of the releases](https://github.com/jagveerllc/ayr/releases):

| System | File |
| --- | --- |
| macOS with an Apple chip | `Ayrport-Player-mac-arm64.dmg` |
| macOS with an Intel chip | `Ayrport-Player-mac-x64.dmg` |
| Windows | `Ayrport-Player-windows-x64.exe` |
| Debian, Ubuntu and others with `.deb` | `Ayrport-Player-linux-x64.deb` |
| Fedora, openSUSE and others with `.rpm` | `Ayrport-Player-linux-x64.rpm` |

## Not signed yet

The signatures of Apple and Microsoft for this app are still pending. Until they are there, macOS and Windows warn about it: Apple hasn't checked it, and
Windows doesn't know it yet. The warning doesn't mean that they found something wrong. You can safely download the app without a signature when the
file comes from [the releases of this project](https://github.com/jagveerllc/ayr/releases). Its code is open, and GitHub's own computers build each file
from it, where everybody can look. The app works the same, except that it doesn't get newer versions by itself. Linux doesn't ask for such a signature.

These steps let your computer open this one app. Its protection stays on for everything else, and it should.

**On a Mac**

1. Open the `.dmg` file, and drag the player into **Applications**.
2. Open the player there. Your Mac says **"Ayrport Player" Not Opened**, because Apple could not verify it. Choose **Done**, and not **Move to
   Trash**.
3. Open **System Settings**, then **Privacy & Security**, and go down to **Security**. Choose **Open Anyway** beside the name of the player. The
   button is there for about an hour after the second step.
4. Choose **Open Anyway** once more, and confirm it with the password of an administrator of this Mac.

From then on it opens like every other app, until you get a newer version. If your Mac says that the app is damaged or would harm your computer, don't
open it. Get the file again, and [check it](#check-a-file).

**On Windows**

1. Open the `.exe` file. If your browser asks first whether you want to keep it, keep it.
2. Windows says **Windows protected your PC**, because it doesn't recognize the app. Choose **More info**.
3. Choose **Run anyway**.

Where Smart App Control is on, Windows can block the app without such a button. Leave it on, and use the player in a browser until the app is
signed.

### Check a file

Each version has a file `SHA256SUMS.txt` beside the others. It has a fingerprint of every file, and says which run on GitHub built them. GitHub also shows the
fingerprint itself beside each file. This gives the one of the file that you have. Both have to be the same, but for
capital letters:

| System | Command |
| --- | --- |
| macOS | `shasum -a 256 ~/Downloads/Ayrport-Player-mac-*.dmg` |
| Windows, in PowerShell | `Get-FileHash $HOME\Downloads\Ayrport-Player-windows-x64.exe` |
| Linux | `sha256sum ~/Downloads/Ayrport-Player-linux-x64.*` |

## Newer versions

Once a day the app asks GitHub for the number of the newest version, and says nothing about you or your files. When there is one, it says so and
leads you to the file, which you install like the first one. What you keep in the app stays. Once the app is signed, it gets newer versions by itself on macOS
and Windows, and takes them when you close it. You can turn this off under "About this player". The app knows no other name on the internet, so behind
a proxy that has a name it finds no newer versions: look at the page of the releases then.

## Keys

A work can keep every key for itself. **Alt+←**, on a Mac **⌘[**, always pauses it, and a second time closes it. **F11**, on a Mac **⌃⌘F**, fills
the screen. When a work takes the full screen, the app says that **Esc** leaves it. **Ctrl** with **+** or **−**, on a Mac **⌘**, makes everything
larger or smaller. For a work that keeps every key, pause it first.

## Remove it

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

What you package yourself isn't signed. [Releases](../../docs/release.md#signatures-of-the-app) says how signed ones are made.

## Test it

```sh
tools/desktop.sh test
```

This runs the tests of the player in the app, among them every work of [the test collection](../../tests/README.md#test-a-player) and the works that
try to get at others, and then what only the app has. Playwright starts Chromium with parts of it turned off, and
[`as-installed.cjs`](tests/as-installed.cjs) turns them on again, so that the tests see what people get. Linux needs `xvfb-run` for it. `tools/desktop.sh install` installs the packaged app and opens
a file with it: use it only on a computer that you don't need any more. A pull request does both on all three systems.
