# ayrport-sdk

What a work in an [`.ayr` file](../../README.md) calls to talk to its player: it saves progress, keeps settings and scores, unlocks
achievements, stops when the person looks away and says that it is finished. One file of 29 KB, `ayrport.js`, that goes into the
work. It needs nothing else, and nothing of it is loaded from anywhere.

A work that uses it also runs without a player: on any website, or while you make it. Then its saves stay in that browser.

```sh
npm install @jagveerllc/ayrport-sdk@next
cp node_modules/@jagveerllc/ayrport-sdk/dist/ayrport.js my-work/
```

With a bundler, import `@jagveerllc/ayrport-sdk` instead. It has types for TypeScript.

## An example

A page with a button that counts and sounds, and a moon that moves until the person looks away. `index.html`:

```html
<!doctype html>
<html lang="en">
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width" />
  <title>Moons</title>
  <style>
    body { margin: 1rem; font: 1.25rem system-ui; text-align: center; }
    #moon { width: fit-content; margin: auto; font-size: 4rem; }
    button { padding: 0.75rem 1.5rem; font: inherit; }
  </style>
  <h1>Moons</h1>
  <div id="moon" aria-hidden="true">🌙</div>
  <button>Count a moon</button>
  <p role="status"></p>
  <script type="module" src="main.js"></script>
</html>
```

`main.js`:

```js
import { connect } from './ayrport.js';

const preview = new URLSearchParams(location.search).get('preview');
const player = await connect({ preview });
const [moon, button, status] = ['#moon', 'button', 'p'].map((name) => document.querySelector(name));
let moons = 0;

async function load() {
  // An older version of this work can have written the save, so it is checked.
  const save = await player.saves.load('main').catch(() => null);
  if (Number.isInteger(save?.data?.moons)) moons = save.data.moons;
  status.textContent = `${moons} moons`;
}

const sound = new AudioContext();
player.follow(({ audible }) => (audible ? sound.resume() : sound.suspend()));

function ping() {
  const tone = new OscillatorNode(sound, { frequency: 440 + moons * 40 });
  tone.connect(new GainNode(sound, { gain: 0.1 })).connect(sound.destination);
  tone.start();
  tone.stop(sound.currentTime + 0.1);
}

async function count() {
  moons += 1;
  ping();
  status.textContent = `${moons} moons`;
  const saved = await player.saves.save('main', { moons }).then(
    () => 'saved',
    () => 'not saved'
  );
  status.textContent = `${moons} moons, ${saved}`;
  if (moons === 10) player.finished('completed');
}

let time = 0;
player.animate((seconds) => {
  time += seconds;
  if (!player.reducedMotion) moon.style.translate = `${Math.sin(time) * 40}px`;
});

player.on('welcome', load);
await load();
button.addEventListener('click', count);
player.ready();
```

With an [`ayr.json`](../../spec/contents.md) that has `"uses": ["saves"]`, this is a whole work, and [`ayrport
test`](../ayrport/README.md#test) plays it to its end.

## Start

`await connect({ preview })` greets the player and gives the way to it. It takes two seconds at most and never fails. Call it once on
every page of the work. `preview` is the ID of the [preview](../../spec/previews.md) that the page's own address names, or `null`:
without a player nothing else would tell the SDK to keep nothing.

| | |
| --- | --- |
| `player.welcome` | What the player said about itself, or `null` without one |
| `player.has('saves')` | Whether a service answers now. In a preview none does |
| `player.language`, `player.reducedMotion` | What the person reads, and whether they want less motion |
| `player.chapter` | The [chapter](../../spec/playing.md#chapters) to start at, or `null` |
| `player.loading(0.4)`, `player.ready()` | For a work that loads for long. After `loading` the player waits for `ready` |
| `player.finished('won')` | A round, a story or a preview came to its end: `won`, `lost` or `completed` |

A player can also answer after those two seconds. From then on it counts, and what the work said before is told to it. The
event `welcome` says so. Load the save again then, as the example does: the player has another one than the browser.

## Follow the player

The person covers the work, turns the sound off or leaves. A work that uses these does what the player asks:

- `player.follow(({ paused, sound, audible }) => …)` is called at once and with every change. While `paused`, the time and the motion
  stand still. Sound is allowed while `audible`. Browsers let a page sound only from the first click, tap or key on, so it is
  called again after that. Start and stop everything that sounds there, and it is right in every player.
- `player.animate((seconds) => …)` draws. It gives the time since the last picture, at most a tenth of a second, and stops during a
  pause. Move things by `seconds` and not by pictures, because one screen shows 30 of them a second and another 120.
- `player.on('closing', () => …)` is called when the person closes the work in the player. The player waits up to two seconds for the
  promise of the listener and for everything that is on its way.

Each of them gives back a function that ends it.

**Music goes on when the phone is locked** if you ask for it: put `background-sound` into `uses` of `ayr.json`, and connect with
`connect({ preview, backgroundSound: true })`, which does the same without a player. Then hiding the page is no pause. Play the
sound with an `<audio>` element, because an iPhone stops Web Audio when it is locked, and name what plays in `navigator.mediaSession`, for the title and the
buttons on the lock screen.

**Save when something happened, and not at the end.** When the person closes the browser's tab, reloads it or goes to another address,
`closing` doesn't come, and what a work saves only during a pause is lost too. No player can prevent that. A work that saves with every
change needs neither.

**One page talks to the player.** A page in a frame inside the work has no player: its `connect()` waits two seconds, and what it saves
isn't part of the person's progress. So the page around it calls the SDK and passes on what the inner one needs, for example with
`postMessage`.

## Saves, settings, scores

| | |
| --- | --- |
| `saves.load(slot)` | `{ slot, data, revision, savedAt, savedBy }`, or `null` |
| `saves.save(slot, data)` | Any JSON value of up to 1 MiB. It is stored when the promise is fulfilled |
| `saves.list()`, `saves.delete(slot)` | A player keeps at least 10 slots |
| `settings.load()`, `settings.update({ speed: 2, music: null })` | Small values that every window shares. `null` removes one |
| `scores.submit(board, score)`, `scores.mine(board)`, `scores.top(board)` | For the `boards` of the contents list |
| `achievements.unlock(id)`, `achievements.list()` | For the `achievements` of the contents list |
| `person.get()` | `{ name }`, which is `null` unless the person agreed |

Save as often as you like. While one save is on its way, only the newest of those after it is sent. Changes of settings that wait are
sent together, and one that has a wrong form fails alone.

A save is what `JSON.stringify` makes of the data. What JSON would lose without a word is refused with `invalid`, and the error names its
place, such as `data.level.items[3]`: `NaN` and `Infinity`, a `Map`, a `Set`, a typed array. Save `[...map]` instead, for example. A
`Date` becomes a text. Members that are functions or `undefined` are left out, and in a list they become `null`.

After `failed`, nobody knows whether the data was stored: perhaps only the answer got lost. The next save, or `delete`, in that slot first
sends the one before it again, so this doesn't end in a `conflict`.

A request that fails throws a `RequestError`, and its `code` says why. These need an answer in the work:

| `code` | What to do |
| --- | --- |
| `conflict` | Another window has saved into this slot. Load it, and go on from there or ask |
| `invalid` | A mistake in the work. The error says what is wrong |
| `unavailable` | There is no such service now, or no space. Go on without it, and say that nothing is saved |
| `too-large`, `full` | Save less |
| `failed`, `busy` | Try again later |

[The specification](../../spec/messages.md#requests-answers-and-events) has the others.

## Errors

When a script of the work fails, the player hears where: the kind of error, the file and the place in it. The text of the error isn't
sent, because it can have something that a person typed.

## Additions

A player can offer more than the format has, under a name with a domain: `player.has('example.com:rooms')`,
`player.request('example.com:rooms.join', { … })`, `player.on('example.com:rooms.joined', …)` and `player.say(…)`.

## For players

`@jagveerllc/ayrport-sdk/messages` has what a player shares with the SDK: the forms, errors and sizes of the messages, the checks of
every request, and how saves are kept. [ayrport-player](../player/README.md) is built on it.
