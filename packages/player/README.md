# ayrport-player

The part of a player for [`.ayr` files](../../README.md) that talks to the work: it answers the greeting, checks and answers what the
work asks, tells it about pauses and sound, and lets it save before it goes. Any player can use it, with a server or without. The
player that opens files comes next.

It doesn't isolate the work. That is up to the address, the headers and the frame, as [the specification](../../spec/security.md) says.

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
| `host.pause()`, `host.resume()` | Something covers the work, or no longer. A page that nobody sees is paused without it |
| `host.sound = false` | The person turned the sound off |
| `await host.close()` | The work saves, and everything it asked for is stored. It takes two seconds at most. Then take the frame away |
| `host.send(event, about)` | An event of an addition |

## Services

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
