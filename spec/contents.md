---
title: Contents list
description: "ayr.json: what a work is, who made it, what it needs, and every file with its type, size and SHA-256."
---

`ayr.json` says what a program or a person wants to know before the work runs, and lists every file.

```json ayr.json
{
  "format": "0.9",
  "id": "2f0c6e0e-6d0e-4b2a-9a57-3f1f3c1f7a10",
  "version": "0.8.0",
  "title": "Four Moons",
  "description": "Drop your coral moons into the window of an old observatory and line up four before Gold does.",
  "language": "en",
  "translations": {
    "de": {
      "title": "Vier Monde",
      "description": "Lass deine Monde ins Fenster einer alten Sternwarte fallen und bring vier in eine Reihe."
    }
  },
  "creators": [{ "name": "Mara Example", "role": "Game" }, { "name": "Ilo Example", "role": "Music" }],
  "license": { "spdx": "CC-BY-4.0" },
  "cover": { "file": "media/cover.webp", "alt": "A coral moon above a round window" },
  "action": "play",
  "categories": ["game"],
  "tags": ["four in a row"],
  "entry": "index.html",
  "content": { "audience": "everyone", "notes": [] },
  "accessibility": {
    "features": ["reducedMotion"],
    "hazards": ["noFlashingHazard"],
    "controls": ["fullKeyboardControl", "fullTouchControl"]
  },
  "display": { "layout": "wide", "inputs": ["keyboard", "mouse", "touch", "gamepad"], "sound": "optional" },
  "requires": ["wasm", "webgl2"],
  "uses": ["gamepad", "saves", "achievements"],
  "previews": [
    {
      "id": "missing-moon",
      "mode": "challenge",
      "title": "Missing Moon",
      "objective": "Three coral moons are in line. Drop the fourth.",
      "seconds": 25,
      "entry": "index.html?preview=missing-moon"
    }
  ],
  "achievements": [
    { "id": "first_win", "title": "Four in a Row", "description": "Win a game.", "hidden": false }
  ],
  "files": [
    {
      "path": "index.html",
      "type": "text/html",
      "size": 7412,
      "sha256": "4b0c7e5a1d9f3c62e8b47a90d5f1263c8e7ab95d04f6e21b3c9870da5e41f2b6"
    },
    {
      "path": "media/cover.webp",
      "type": "image/webp",
      "size": 181204,
      "sha256": "d27f41b8059ac3e6f1748b2d6ce0935a4f8e1b70c69d2e35a87f04bc1d92e65a",
      "creators": [{ "name": "Mara Example" }],
      "digitalSourceType": "digitalCreation"
    }
  ]
}
```

## Its form

**LIST-1** (file) `ayr.json` MUST be one JSON object ([RFC 8259](https://www.rfc-editor.org/rfc/rfc8259)) in UTF-8
without a byte order mark, of at most 1 MiB, in which objects and lists are nested at most 32 deep, with the outermost
object as the first. No object has the same member twice, and no text has half of a surrogate pair.

Most JSON libraries keep the last of two equal members and say nothing, so a reader has to look for them itself. A
number is the value that JavaScript reads, a double: `3.0` is `3`, and so is `3.00000000000000000001`.

**LIST-2** (file) The contents list MUST be valid against the [`ayr.schema.json`](ayr.schema.json) of the version in its
`format`.

The schema has the form of every member: which must be there, how long texts can be, which characters they can't have.
The rules below are what a schema can't say. Two things differ between programs that check a schema: a length counts
Unicode characters, not bytes or UTF-16 units, and a pattern is a regular expression of JavaScript with the flag `u`, in
which `$` is the end of the text and never the place before a last line break.

**LIST-3** (file) Every entry of the ZIP MUST be in `files` exactly once under its exact name, with its size and the
SHA-256 of its unpacked content, and every name in `files` MUST be an entry. `mimetype`, `ayr.json` and what is in
`source/` and `META-INF/` MUST NOT be in `files`.

**LIST-4** (file) Every name of a file in `cover`, in a `transcript`, in a `license` (also in one of `basedOn`) and in
the `files` of a preview MUST be in `files`.

**LIST-5** (file) An `entry` is a name as it is in `files`, then optionally a query and a fragment. The name MUST be in
`files` with the type `text/html`.

The name isn't encoded there: `page one.html?level=2` opens the address `/page%20one.html?level=2`.

**LIST-6** (file) IDs MUST be unique in their list: in `chapters`, in `previews`, in `boards` and in `achievements`.
`win` and `Win` are two IDs.

**LIST-14** (file) `date` MUST be a day of the calendar, from the year 0001 on. In `translations`, a language MUST NOT
be there twice in another case, and the main language MUST NOT be there in any case.

## What the work is

| Member | Meaning |
| --- | --- |
| `format` | The [version of the format](versions.md#the-version-of-the-format) |
| `id` | The work, the same in all its versions ([Identity](identity.md)) |
| `version` | This version by [Semantic Versioning 2.0](https://semver.org), without build metadata. It tells which of two versions is newer. For a poem, `1.0.0` and then `1.1.0` is all it takes |
| `title`, `description` | In the main language. The description can have several lines |
| `language` | The main language of the work by [BCP 47](https://www.rfc-editor.org/info/bcp47), or `zxx` when it has none, such as a picture without words |
| `translations` | Title and description in other languages, for a list of works or a page about one. Which languages the work itself speaks belongs into its description |
| `creators` | Who made it, in the order they want. `role` is free text |
| `copyright`, `license` | See [below](#rights) |
| `date` | The day of this version |
| `changes` | What is new in this version, for people |
| `homepage` | A page about the work. A player shows it as text or as a link, and opens it only outside of the work |
| `basedOn` | The works that this one was made from |
| `cover`, `color` | See [below](#cover) |
| `action` | What a person does with it: `play`, `read`, `watch`, `listen`, `view` or `explore`. A program that doesn't know the word uses `explore` |
| `categories` | What it is: `game`, `story`, `poem`, `comic`, `picture`, `animation`, `music`, `audio`, `film`, `lesson`, `tool` |
| `tags` | The maker's own words for a search |

**LIST-7** (reader) `action`, `categories`, `tags` and `display` MUST NOT change what a work is allowed to do or whether
it can be opened. They are hints for people and lists.

### Cover

**LIST-8** (file) The cover MUST be a PNG, JPEG or WebP picture that doesn't move, of at most 4,096 by 4,096 pixels, and
its content MUST be what its `type` says. It SHOULD have at least 1,200 pixels on its longer side.

`alt` says what is in the picture, for people who don't see it. `color` is a colour that goes with the cover.

### Rights

**LIST-9** (file) `spdx` MUST be an [SPDX license
expression](https://spdx.github.io/spdx-spec/v3.0.1/annexes/spdx-license-expressions/) of names from the [SPDX License
List](https://spdx.org/licenses/). A license that isn't on that list has a `name` and its text in a file of the work.

The list grows, so a reader opens a file with a name that it doesn't know and shows it as it is.

**LIST-10** (reader) Without a `license`, a program that shows the rights of a work MUST NOT say or suggest that it can
be shared, sold or changed.

A file without a license is for the person who has it: to keep and to play. A `license` in the entry of a single file is
for that file alone.

## Before it starts

| Member | Meaning |
| --- | --- |
| `entry` | The page the work starts with |
| `content` | `audience` is `everyone`, `mature` or `unknown`. `notes` says in plain words what somebody may want to know before: "Describes animals going hungry" |
| `accessibility` | See [Accessibility](accessibility.md#what-a-file-says) |
| `display` | `layout` is the shape it is made for: `any`, `wide` or `tall`. `inputs` lists what it can be used with (`keyboard`, `mouse`, `touch`, `gamepad`): each of them alone is enough. A work with `gamepad` here has that feature in `requires` or `uses` too. `sound` says whether it works without sound. `howTo` explains the controls |
| `requires` | What the work can't do without: [features](playing.md#features) and [services](messages.md#services) |
| `uses` | What it can use and also do without |

**LIST-11** (file) What a work uses of the [features](playing.md#features) and [services](messages.md#services) MUST be
in `requires` or in `uses`, and MUST NOT be in both.

Leaving out `content` or `accessibility` isn't possible, but saying `unknown` is. A program shows it as "not stated".

## Ways into the work

`chapters` are named places, so that a player can list them. `previews` are [short samples](previews.md). `boards` and
`achievements` are here so that a player without a server can show them ([Scores](messages.md#scores),
[Achievements](messages.md#achievements)).

## The files

`type` is the type a player answers with. `size` is in bytes, unpacked. The other members of an entry are optional and
describe a single picture, sound or text:

| Member | Meaning |
| --- | --- |
| `description` | What it shows or what is heard |
| `transcript` | The name of a file with the words that are spoken or sung |
| `creators`, `copyright`, `license` | When they differ from those of the work |
| `origin` | The address it was taken from |
| `digitalSourceType` | How it was made, with a word of the [list of the IPTC](https://cv.iptc.org/newscodes/digitalsourcetype/): `digitalCreation`, `digitalCapture`, or `trainedAlgorithmicMedia` for what an AI model made |

**LIST-12** (file) `type` MUST be the media type of the content, `text/javascript` for scripts. Files of the types
`text/*`, `image/svg+xml`, `application/json`, `application/xml` and of types that end in `+json` or `+xml` MUST be in
UTF-8.

**LIST-13** (tool) A tool that knows that a picture, a sound or a text was made by an AI model SHOULD say so in
`digitalSourceType`.

Two more words of that list are for what a model made only partly: `compositeWithTrainedAlgorithmicMedia` for a picture
that somebody edited with it, and `compositeSynthetic` for a file that holds several things, some of them made by a
model. Such a file is `index.pck`, in which Godot packs a whole game. There the word is for all of it.
