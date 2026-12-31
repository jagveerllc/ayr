# ayrport-player

The Ayrport Player: a page that opens [`.ayr` files](../../README.md) in a browser, plays them, keeps them with the person's progress, and
needs no network after the first time. It has no sign-in and no cookies, and sends nothing anywhere. Nobody else sees which files a person opens.

- [Use it](#use-it)
- [Put it on a server](#put-it-on-a-server)
- [How it keeps a work apart](#how-it-keeps-a-work-apart)
- [Make a player of your own](#make-a-player-of-your-own) with the part that talks to a work
- [Test it](#test-it)

## Use it

`ayrport play moon.ayr`, from [the command](../ayrport/README.md#play), opens it on your computer. A person chooses a file or drops it on the
page. [The app for the desktop](../../apps/desktop/README.md) is this page in a window of its own and opens files with a double click. The page
offers it to people on a computer, and says how to open it as long as it isn't signed. On a phone, it offers to put the player on the home screen, or says how that goes in this browser.

Before anything of a work runs, the page shows its cover, its makers, its license and what the file says about its content, and asks where
[the specification](../../spec/README.md) wants a question. While a work plays, the person can pause it, turn off its sound and fill the
screen. The page for each work can save its progress as a file, and the work as one HTML page that opens without a player.

## Put it on a server

The player is only files. They are in `dist/site` of the package `@jagveerllc/ayrport-player`, and any web server that can set headers will do. It needs a domain of its own, on
which nothing else runs and nobody signs in ([SEC-22](../../spec/security.md)), with HTTPS for all these names:

| Address | Files | Headers |
| --- | --- | --- |
| `https://player.example` | `dist/site/player` | `pageHeaders(player, path)` |
| `https://s0.player.example` to `https://s15.player.example` | `dist/site/work` | `slotHeaders(player, path)`, with the status of the answer |

Both functions are in `@jagveerllc/ayrport-player/hosting`, and `player` is the origin of the page. Make the configuration of your server from
them, or compare it with them in a test, because the rules that keep a work apart are in these headers:

```js
import { CLEAR, KEEPER, WIPE, WORKER, pageHeaders, slotHeaders } from '@jagveerllc/ayrport-player/hosting';

const player = 'https://player.example';
for (const path of ['/', `${CLEAR}1`]) console.log(path, pageHeaders(player, path));
for (const path of [KEEPER, WORKER, `${CLEAR}1`, '/anything-else']) console.log(path, slotHeaders(player, path));
console.log(WIPE, slotHeaders(player, `${WIPE}1`, 'DELETE'));
```

- An address of a work answers 200 for `KEEPER` and `WORKER`, 204 for everything that begins with `CLEAR`, and 404 for the rest. The files of a
  work never come from the server.
- For everything that begins with `WIPE`, it answers 204 to the method `DELETE` and 404 to all others, so that no other website can empty the
  address of a work.
- The player's own address answers 204 for everything that begins with `CLEAR`, and never for `WIPE`: that one removes everything that a browser
  keeps for an address, and here these are people's files and progress.
- Only an answer with the status 200 may be kept. For a file that isn't there, send `Cache-Control: no-store`, or a page that asks for a newer one
  than this server has never gets it.
- Nothing may change these answers on the way: no script that a network adds, no other error pages, and no cache at the addresses of works.
- Give `.webmanifest` the type `application/manifest+json`, `.js` `text/javascript` and `.ayr` `application/vnd.ayrport.ayr+zip`.

Whoever offers the player to others can name a Privacy Policy and terms. Put their addresses into the head of `dist/site/player/index.html`, and the
page shows them at its end, beside the licenses:

```html
<link rel="privacy-policy" href="https://example.com/privacy" />
<link rel="terms-of-service" href="https://example.com/terms" />
```

A browser that has the player already gets a change of this page only with the next version of the player.

Your server's log is the only place where the player leaves something with you: it asks for its own files, for the examples, and for the answers to
`CLEAR` and `WIPE` around each work and when one is removed. These have a number that is new every time and says nothing about the file.

[`src/answers.ts`](src/answers.ts) has all these answers for one computer, and [`src/serve.ts`](src/serve.ts) is a small server with them.

## How it keeps a work apart

- The page reads and checks a file itself. A work gets nothing before that.
- A work runs in a frame at one of the sixteen addresses, never at the player's. Before it starts and after it ends, the player removes everything
  that a work can leave there, and doesn't use an address while something of another work still runs at it.
- A service worker at that address answers every request of the work with bytes from the file, and refuses all others. The headers say the same to
  the browser. Only Chrome and Edge from version 152 on can close every way to the internet, and the page tells people so.
- "Everything" is what a page can name, such as databases, and what only the server's answer can take away. That is why a server has `WIPE`. The
  service worker comes anew too, because a work can leave notes with it. An address that doesn't get empty isn't used, and is tried again later.
- A work finds at its address what it has kept there itself the last time. That goes when a person removes the work or its progress. What can't be
  taken away at once, because another window has the address, goes with the next visit. Nothing stays of a preview.
- Cookies are the only thing that works at different addresses could share. The player removes them at every start and end, with an answer from
  the work's address and one from its own, because Firefox needs both. A browser removes the ones that a page can't see only over HTTPS.

What it can't keep apart is a work that was saved as an HTML page. It says so before it saves one.

## Make a player of your own

`@jagveerllc/ayrport-player/messages` is the part that talks to the work: it answers the greeting, checks and answers what the work asks, tells it
about pauses and sound, and lets it save before it goes. Any player can use it, with a server or without. It doesn't isolate the work. That is
up to the address, the headers and the frame, as [the specification](../../spec/security.md) says. `@jagveerllc/ayrport-player/serving` has
those headers.

```js
import { Host, deviceServices, openShelves } from '@jagveerllc/ayrport-player/messages';

const shelves = await openShelves();
const frame = document.querySelector('iframe');
const host = new Host({
  frame,
  origin,
  player: { name: 'Example Player', version: '1.0.0' },
  language: navigator.language,
  services: deviceServices(shelves.shelf(fingerprint), contents),
  lists: contents,
  on: {
    loading: (progress) => showLoading(progress),
    ready: () => hideLoading(),
    finished: ({ result }) => showEnd(result),
  },
});
frame.src = new URL(contents.entry, origin).href;
```

`contents` is the work's `ayr.json`, `origin` where its files are, and `fingerprint` that of the [file](../../spec/identity.md). The host
has to be there before the frame gets its address, or it misses the greeting.

| | |
| --- | --- |
| `host.pause()`, `host.resume()` | Something covers the work, or no longer. A page that nobody sees is paused without it, unless the work has `background-sound` |
| `host.sound = false` | The person turned the sound off |
| `await host.close()` | The work saves, and everything it asked for is stored. It takes two seconds at most. Then take the frame away |
| `host.send(event, about)` | An event of an addition |

### Services

`deviceServices(shelf, contents)` keeps saves, settings, scores and achievements on a shelf: `openShelves()` has one for each file in the
browser's database, and `memoryShelf()` one that is gone with the page. Which shelf a work gets, and whether it goes on with that of
another version, is [a question for the person](../../spec/identity.md#progress).

A player with a server gives its own. A service is an object with functions that give the answer or a promise of it. What they get is
checked already, and they refuse with `throw new RequestError('conflict', '…')`:

```js
const services = {
  ...deviceServices(shelf, contents),
  person: { get: async () => ({ name: await agreedName() }) },
};
const additions = {
  'example.com:rooms': { join: async ({ code }) => ({ players: await join(code) }) },
};
```

A service that isn't there answers `unavailable`, and in a `preview` all of them do. The requests of one service are answered one after
the other. What an addition gets isn't checked: only the addition knows what is right.

`failed` is the only answer when you don't know whether something was done, such as when the connection is lost after a save was sent.
Every error that isn't a `RequestError` becomes `failed`. With any other code a work takes it that nothing has changed, so
`unavailable` is only for a request that never left ([MSG-29](../../spec/messages.md#requests-answers-and-events)).

`on.wrong(rule, text)` says what a work does against the specification, for tests and editors. [`ayrport test`](../ayrport/README.md)
uses it.

## Test it

```sh
npm run build
CHROME=/path/to/chrome node --test packages/player/tests/*.test.mjs
```

| Variable | |
| --- | --- |
| `CHROME` | the path of Chrome or Chromium. Without it, the tests that need a browser are skipped |
| `BROWSER=firefox` or `webkit` | another browser: the one that Playwright brings |
| `BROWSER=desktop` | [the app](../../apps/desktop/README.md#test-it), when it is built |
| `PLAYER=https://player.example/` | a player on a server instead of one on this computer |
| `SHOW=1` | with a window. Some of the pictures in WebKit need one |

`collection.test.mjs` plays every work of [the test collection](../../tests/README.md#test-a-player), `site.test.mjs` uses the page like a person,
also with the keyboard, on a narrow screen and without a network, and `hostile.test.mjs` has works that try to get at others. What was tested where is
on the page itself, under "About this player".
