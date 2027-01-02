# ayrport

The command for `.ayr` files of [the Ayrport format](../../README.md). An `.ayr` file is a game, a story, a picture or a piece of
music in one file.

| | |
| --- | --- |
| [`ayrport new`](#new) | makes a folder for a new work, from a template |
| [`ayrport dev`](#dev) | plays a work in your browser while you make it |
| [`ayrport pack`](#pack) | makes an `.ayr` file from a folder |
| [`ayrport check`](#check) | says what is wrong with a file or a folder, and what could be better |
| [`ayrport play`](#play) | opens a file in the player, in your browser |
| [`ayrport test`](#test) | plays a work on a computer's screen and on a phone's, and says what goes wrong |
| [`ayrport publish`](#publish) | sends files to an Ayrport, and makes them the versions that people get |

It needs Node 22.22.3+ or 24.15+. Version 1.0.0 isn't out yet, so ask npm for `next`:

```sh
npm install --global ayrport@next
ayrport --help
```

To try it once without installing it, write `npx ayrport@next` in place of `ayrport`.

`ayrport <command> --help` lists the options. Each command ends with 0 when all is well, with 1 when a work has a problem and with 2
when it can't run, and prints JSON with `--json`. Only `publish` sends anything anywhere.

## Your first file

The quickest way is a template, which is a whole small work already: a poem, a gallery, a track, a story, a game or an app.

```sh
ayrport new poem moon --title "Moon" --by "Mara Example"
ayrport dev moon
ayrport pack moon
```

[Templates](templates/README.md) says where to put your own text, pictures and sound.

### From a page that you have

A work is a folder with a web page, everything that the page needs, and a list named `ayr.json`:

```text
moon/
  ayr.json
  index.html
  media/cover.png
```

This is the least that `ayr.json` has to say:

```json
{
  "version": "1.0.0",
  "title": "Moon",
  "description": "A poem about the moon.",
  "language": "en",
  "creators": [{ "name": "Mara Example" }],
  "cover": { "file": "media/cover.png", "alt": "A white moon above the sea" },
  "entry": "index.html"
}
```

```sh
ayrport pack moon
```

The first time, the command stops and gives you an `id` to put into the list. Every version of your work keeps it, and no other work
has it. The cover is a PNG, JPEG or WebP picture, best with 1,200 pixels or more on its longer side. [Contents
list](../../spec/contents.md) explains every member, and what else can be there: a license, chapters, previews, what the work is for
people who don't see or hear it.

The page can't load anything from the internet, so put fonts, scripts and pictures into the folder. Then play it with
`ayrport dev moon`, and let `ayrport test moon` look for mistakes.

## New

`ayrport new <template> <folder>` copies a [template](templates/README.md) into a folder that is new or empty, and gives the work an `id`
of its own. `--title` and `--by` go into `ayr.json` and onto the page. The folder needs nothing else: no installation and no build.

`godot-2d` and `godot-3d` make a project for Godot, which [writes the `.ayr` file itself](templates/README.md#export).

## Dev

`ayrport dev moon` prints an address on your computer. Open it, and you see the work as a player shows it: in a frame, at an address of its
own, without a network. When a file in the folder changes, the work starts again.

Above it are a pause, the sound, less motion, sizes of the screen, and the previews and chapters of `ayr.json`. Below it stand the
rules that the work breaks, as `ayrport check` says them, and what the work tells its player: a save, a score, its end. What it saves stays
in the browser until you press "Forget progress".

It needs no other program, and only your own computer can open the address. `--port` names another port than 4400.

## Pack

`ayrport pack moon` writes `moon.ayr` in the folder where you are, or the file in `--out`. It writes nothing when something is
wrong. Your folder stays as it is.

It fills in what you don't need to write yourself:

- `format`, and `files`, with the type, the size and the SHA-256 of each file. To say more about one, such as a `description`, list
  it with its `path` and what you want to say. The rest is added.
- the same for the `files` of `source/source.json`, when there is a folder `source/` with what the work was made from. That file
  needs a [`kind`](../../spec/source.md).
- `unknown` for what you don't say about the audience and about accessibility. It never claims something that you didn't.
- that a picture or a sound was made by an AI model, when the file itself says so

The same files always give the same `.ayr` file, on every computer.

**What nobody wants to give away.** It stops at private keys, at values that look like passwords or keys of a service, at addresses with
a password in them, and at source maps, and says where they are. It can miss some, and it can't see into what is compressed, so look
yourself too.

```text
FAIL Moon 1.0.0
     error: index.pck: There is a key of Google at byte 48213. [SEC-23] --allow google-key:1a2b3c4d
     Nothing was written.
     What is meant to be in the file goes in with the --allow that stands behind it.
```

Take the key out. Only when everybody may have it, pack with what stands behind it: `ayrport pack moon --allow google-key:1a2b3c4d`.
That is for this one key, wherever it is, and it stays the same when the rest of the work changes. Another key stops the command again,
also in the same file. A program finds the same text as `allow` in `--json`.

The letters and digits at its end are a short hash. The key itself is never printed. But somebody could guess a weak password and
compare, so don't show the message of a password to others.

**What doesn't show.** A photo can have the place where it was taken, a drawing the folder that it came from, with your name in it. The
command says so before it writes, for the files that play and for the source:

```text
Moon 1.0.0 says more than it shows:
     warning: photo.jpg: Hidden in it: a place, a name ("Jane Example"), and the serial number of a device. Everybody who gets the file can read that. [SEC-23]
     ayrport pack --without-details takes that out, and your own files stay as they are.
```

With `--without-details` the pictures and sounds in the `.ayr` file look and sound the same as yours. A name that `ayr.json` gives as a
creator is no secret, so the command doesn't warn about it. If the name is somebody else's, and their license asks you to say it, put it
into `creators` before you take it out of the picture. It doesn't look into every kind of file:
[which ones it reads](../file/README.md#what-a-picture-says-without-showing-it).

**What stays out.** Files with a dot in front, such as `.env` and `.git`, and `node_modules`, `__MACOSX`, links and older `.ayr` files
don't go in. The command names them. A file that `files` names goes in all the same.

**Names with accents.** A Mac can write `é` as two characters. In an `.ayr` file it is one, so the command changes such a name and warns
you: a page or a script that still asks for it with two doesn't find the file.

**The source.** Everybody who gets the file can read what is in `source/`. `--without-source` leaves it out, and it is still the
same version of the work. `ayrport pack moon.ayr --without-source --out moon-small.ayr` does that with a file that is there already.

**A new version.** When `moon.ayr` is there already with the same `version` and something is different now, the command stops. Raise
`version` when somebody has that file. When nobody has, write over it with `--replace`. It also stops when `moon.ayr` is a newer
version, or another work.

## Check

```sh
ayrport check moon.ayr
```

```text
FAIL Moon 1.0.0 (moon.ayr)
     error: ayr.json: "categorys" isn't a member that the format has. Did you mean "categories"? [VER-7]
     warning: media/two.png: The picture has no description for people who don't see it. [ACC-4]
```

An `error` breaks a rule of the format, and other programs may not open the file. A `warning` is worth a look. In brackets is the
number of the rule in the [specification](../../spec/README.md). A folder is checked as if it were packed.

It reads everything in the file. In pages and style sheets it also looks for what they load from the internet, which a work can't, and
for files that aren't in the work. In scripts it only looks for modules from the internet. It can't say what else a script loads,
whether the work runs, whether a description is right or whether something flashes. For the first two, there is `test`.

## Play

`ayrport play` opens a file in [the player](../player/README.md), as people see it: with its cover and what it says about itself first.

```sh
ayrport play moon.ayr
```

The player runs on your computer, and only programs on it can reach it. It ends with Ctrl+C. Without a file, it opens with those that you had
before. It keeps files and progress in your browser, for its address `http://player.localhost:4297`. With another `--port` it has another
address, and nothing from before. `--no-open` only prints the address.

Chrome, Edge and Firefox find addresses that end in `.localhost` by themselves. Safari may not, so use one of the others there.

## Publish

`ayrport publish` sends an `.ayr` file to an Ayrport, a place where people find and play works, and makes it the version that they get.

```sh
export AYRPORT_URL=https://ayrport.example.org
export AYRPORT_API_KEY=…
ayrport publish moon.ayr --to public
```

```text
ok   Moon 1.0.0 (moon.ayr): https://ayrport.example.org/artifacts/3f0e…
```

The key is an API key that you make in the settings there. It says who you are and which workspace the work goes to. Give it the permissions to read,
to write and to publish. The command takes it only from the variable, so it isn't in the list of commands that you typed, and sends it only to that
address. In a pipeline, keep it as a secret.

It checks the file first, as `ayrport check` does, and sends nothing when something is wrong. Then it waits until the server has checked it too.

- **Which work it is** says the `id` in the file. The first file with an `id` makes a new title, and every later one is a version of it.
- **Who can open it.** A new title is private until you say for whom it is: `--to public`, `--to unlisted` for everybody who has the link, or `--to team`.
  You can also do that in Studio, where the price and the labels are. For a title that people can open already, leave `--to` away.
- **`--draft`** only sends the file, so you can try it there first. People go on getting the version that they have.
- **An older version** than the one that people have stops the command. `--replace` goes back to it.

The same file can be sent again, for example after the connection broke: it stays one version. A file over 8 MiB goes in parts, and only a part that got
lost is sent again. A server that is busy says when to come back, and the command waits, for one file up to 15 minutes or what `--timeout` says.

## Test

`ayrport test` plays a work, and says what goes wrong, what it looked like and whether it came to its end.

```sh
ayrport test moon.ayr --out report
```

```text
FAIL Four Moons 1.2.0
  ok   wide: started in 0.4 s, won after 12.1 s, 6 pictures
  FAIL phone: started in 0.4 s, no end, 3 pictures
       error: "Start" can't be pressed: div.moon is on top of it.
```

It takes an `.ayr` file that is right, or a folder with an `ayr.json`, so it also plays a draft that isn't finished.

### What it needs

`playwright-core`, and a Chromium, Chrome or Edge: `npx playwright-core install chromium` brings one, and the variable `CHROME` or
`--browser` names another.

What it plays is a stranger's code, so the browser keeps its own sandbox. As root in a container that can't work. There, and only
there, `--no-sandbox` goes without.

### How it plays

A work runs as the specification asks of every player: at an address of its own, in a frame, without a network, with [these
limits](../../spec/security.md). The test answers [its messages](../../spec/messages.md) and keeps what it saves in memory. On the
first screen it then opens the work again with what was saved. `--previews` plays the previews too.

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

Conditions are `{ "text": … }`, `{ "gone": … }`, `{ "finished": true }` or with a result, and `{ "value": …, "atLeast": …, "atMost":
… }` for the number that something shows. `on` limits a step to one screen. A route is data and never runs code, so a program or an
AI model can write it.

### The report

`--out` keeps `report.json` and the pictures, `--json` prints it. For each screen it has:

- `started` and `startedAfter`, and `finished` with the result, its `details` and how many `actions` came before. A work that is
  finished without any action hasn't been played.
- `problems`, each with a kind, a sentence, the rule of the specification it is about, the file and line, and the first picture that
  shows it. An `error` fails the test, a `warning` is worth a look.
- `pictures`, each with the words and the controls that were on it and where they were
- `did`, `untried`, `requests` and `sound`: what was pressed, what never was, what the work asked its player, and whether a sound or
  film played

Everything in it that comes from the work, such as its words, was written by a stranger. Give it to an AI model as data.

### As a library

```js
import { Tester, testWork } from 'ayrport/test';

const report = await testWork('four-moons', { screens: ['phone'], out: 'report' });
```

`Tester` keeps the browser open for many works, also at the same time. Its `play` starts a work on one screen and gives a session
with `do`, `look`, `see` and `picture`, for a program that decides itself what comes next.

### What it can't see

- Whether a work is good, or whether a picture shows the right thing. That takes a look at the pictures.
- Safari and Firefox. It plays in Chromium only.
- How fast a work is. There is no graphics card, so a 3D game shows a few pictures a second. A work that needs speed to be won can
  fail here and be fine on a phone.
- How much memory a work needs, and how the device sounds.
- Some rules of the format. [The test](tests/collection.test.mjs) with the works of the test collection lists them, with the reason
  for each.
