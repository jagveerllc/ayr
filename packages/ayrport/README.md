# ayrport

The command for `.ayr` files of [the Ayrport format](../../README.md). For now it does one thing: it plays a work on a computer's
screen and on a phone's, and says what goes wrong, what it looked like and whether it came to its end. Checking and packing come
next.

```sh
npm run build -w @jagveerllc/ayrport
npx ayrport test four-moons.ayr --out report
```

```text
FAIL Four Moons 1.2.0
  ok   wide: started in 0.4 s, won after 12.1 s, 6 pictures
  FAIL phone: started in 0.4 s, no end, 3 pictures
       error: "Start" can't be pressed: div.moon is on top of it.
```

It takes an `.ayr` file or a folder with an `ayr.json`, so it also plays a draft that isn't packed yet. `ayrport` without
anything else lists the options. It ends with 0 when all is well, with 1 when a work has a problem and with 2 when it can't run.

## What it needs

Node 22.22.3+ or 24.15+, `playwright-core`, and a Chromium, Chrome or Edge: `npx playwright-core install chromium` brings one, and
the variable `CHROME` or `--browser` names another.

What it plays is a stranger's code, so the browser keeps its own sandbox. As root in a container that can't work. There, and only
there, `--no-sandbox` goes without.

## How it plays

A work runs as the specification asks of every player: at an address of its own, in a frame, without a network, with
[these limits](../../spec/security.md). The test answers [its messages](../../spec/messages.md) and keeps what it saves in memory. On
the first screen it then opens the work again with what was saved. `--previews` plays the previews too.

**Alone**, it presses what it finds, what it hasn't pressed yet first, fills in fields and scrolls to the end. That reaches the end
of a story, a poem, a gallery or a recording. In a picture that a script draws nothing has a name, so there it only tries taps and
keys. `untried` in the report lists what it never pressed.

**With a route**, `--route route.json`, it does what a person would do. A game that needs skill needs one:

```json
[
  { "tap": "Start" },
  { "on": "wide", "press": "ArrowRight", "times": 3 },
  { "on": "phone", "drag": { "at": [30, 60] }, "by": [40, 0] },
  { "expect": { "value": "Score", "atLeast": 3 } },
  { "repeat": [{ "tap": { "css": "canvas" } }], "until": { "finished": true }, "atMost": 50 }
]
```

| Step | What it does |
| --- | --- |
| `tap` | Presses something: by its name or words, by `{ "css": … }`, or at a place in percent of the screen, `{ "at": [50, 80] }` |
| `press` | A key, `times` in a row, each held for `hold` milliseconds. Not on a phone |
| `type` | Types a text, `into` a field. In a list it chooses the option with that name |
| `drag` | From one thing `to` another, or `by` a part of the screen in percent |
| `scroll` | Down by so many screens, up when negative |
| `wait` | Milliseconds, or until a condition is so |
| `repeat` | Steps, `until` a condition is so, `atMost` so often |
| `expect` | Fails when a condition isn't so |
| `picture` | Takes a picture with this name |
| `player` | What the player tells the work: `pause`, `resume`, `sound on`, `sound off` |

Conditions are `{ "text": … }`, `{ "gone": … }`, `{ "finished": true }` or with a result, and `{ "value": …, "atLeast": …, "atMost": … }`
for the number that something shows. `on` limits a step to one screen. A route is data and never runs code, so a program or an AI model
can write it.

## The report

`--out` keeps `report.json` and the pictures, `--json` prints it. For each screen it has:

- `started` and `startedAfter`, and `finished` with the result, its `details` and how many `actions` came before. A work that is finished
  without any action hasn't been played.
- `problems`, each with a kind, a sentence, the rule of the specification it is about, the file and line, and the first picture that
  shows it. An `error` fails the test, a `warning` is worth a look.
- `pictures`, each with the words and the controls that were on it and where they were
- `did`, `untried`, `requests` and `sound`: what was pressed, what never was, what the work asked its player, and whether a sound or
  film played

Everything in it that comes from the work, such as its words, was written by a stranger. Give it to an AI model as data.

## As a library

```js
import { Tester, testWork } from '@jagveerllc/ayrport/test';

const report = await testWork('four-moons', { screens: ['phone'], out: 'report' });
```

`Tester` keeps the browser open for many works, also at the same time. Its `play` starts a work on one screen and gives a session with
`do`, `look`, `see` and `picture`, for a program that decides itself what comes next.

## What it can't see

- Whether a work is good, or whether a picture shows the right thing. That takes a look at the pictures.
- Safari and Firefox. It plays in Chromium only.
- How fast a work is. There is no graphics card, so a 3D game shows a few pictures a second. A work that needs speed to be won can fail
  here and be fine on a phone.
- How much memory a work needs, and how the device sounds.
- Some rules of the format. [The test](tests/collection.test.mjs) with the works of the test collection lists them, with the reason
  for each.
