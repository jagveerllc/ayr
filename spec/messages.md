---
title: Messages
description: "How a work and its player talk to each other: the greeting, requests and answers, progress, settings, scores, achievements, and what the player tells the work."
---

A work talks to its player through messages between two browser windows. Most works leave that to a small library that
is inside the file. This chapter is for the authors of such libraries and of players. Because the library is in the file
and never changes there, players support every version of the messages that was ever published.

This is version 1.

## The greeting

The work speaks first, because only it knows when it can listen. Each of its pages does so again.

**MSG-1** (work) A page of a work that wants to talk to its player MUST send this to `window.parent` with the target
origin `*`, once and with nothing else in it:

```json
{ "ayr": "hello", "versions": [1] }
```

Another page may read it without harm. A page whose `window.parent` is itself has no player.

**MSG-2** (player) A player MUST listen for the greeting before it opens the work. It MUST answer only when the greeting
comes from the window of the work's frame and has the work's origin. It MUST send the answer to that window with the
work's origin as target, and with one end of a new `MessageChannel`:

```json
{
  "ayr": "welcome",
  "version": 1,
  "player": { "name": "Example Player", "version": "2.1.0" },
  "language": "en-GB",
  "preview": null,
  "chapter": null,
  "sound": true,
  "paused": false,
  "reducedMotion": false,
  "services": ["saves", "settings", "scores", "achievements"]
}
```

| Member | Meaning |
| --- | --- |
| `version` | The highest version that both know |
| `language` | What the person reads, by BCP 47 |
| `preview` | The ID of the [preview](previews.md) that is open, or `null` |
| `chapter` | The ID of the [chapter](playing.md#chapters) to start at, or `null`. Only the first page after the start gets it |
| `sound` | `false` when the person turned the sound off in the player |
| `paused` | `true` when the work begins paused, as after [`pause`](#what-the-player-says) |
| `reducedMotion` | `true` when the person wants less motion |
| `services` | The [services](#services) that answer now |

A greeting is an object with `"ayr": "hello"` and a list in `versions`. Other members of it, and what in the list isn't
a version that the player knows, change nothing. So a list without any gets the answer of MSG-5.

**MSG-3** (work) A page MUST accept a welcome only from `window.parent`, and only the first. Everything after it goes
through the port that comes with it.

**MSG-4** (player) Each greeting gets a new channel. The player MUST close the one before it. Requests that are still
open there get no answer.

**MSG-5** (player) A player MUST support every version of the messages that was published before it, from 1 on. When a
page knows none of them, the player MUST answer with a welcome that has only `ayr`, `"version": null` and `player`, and
no port.

**MSG-6** (work) A page that gets `"version": null`, or no welcome within 2 seconds, MUST go on without a player:
without progress, or with what the browser keeps. A welcome that comes later still counts. A work that has the service
in `requires` says that it can't be saved here.

## Requests, answers and events

After the greeting, every message is an object of one of these forms. It has only what JSON has: no functions, no files,
no other ports.

```json
{ "id": 7, "request": "saves.load", "with": { "slot": "main" } }
```

```json
{ "id": 7, "result": { "slot": "main", "data": { "level": 3 }, "revision": 4, "savedAt": "2026-12-31T12:00:00Z", "savedBy": "0.8.0" } }
```

```json
{ "id": 7, "error": { "code": "conflict", "message": "There is a newer save." } }
```

```json
{ "event": "pause", "with": {} }
```

**MSG-7** (work) `id` MUST be a whole number from 0 to 2⁵³ − 1 that this page hasn't used on this channel before. A
request without anything to say can leave out `with`.

**MSG-8** (player) A player MUST answer every request exactly once, with `result` or with `error`. It MUST answer a
request that it doesn't know at once with the error `unsupported`. A request whose `id` isn't such a number, or is that
of a request which is still open, gets no answer.

**MSG-26** (player) A player MUST handle the requests of a channel as if it did one after the other, in the order in
which they came.

**MSG-9** (player) A player MUST take every message as untrusted: it checks the form, the types and the sizes, and
answers `invalid` when something is wrong. It ignores a message without an `id` that it doesn't understand, and members
of a request that it doesn't know.

**MSG-10** (work) A work MUST ignore events, members and error codes that it doesn't know. An unknown error is a failed
request.

**MSG-11** (player) A player MUST accept 32 open requests and messages of up to 1,200,000 bytes of JSON. For more it MAY
answer `busy` or `too-large`.

The size of a JSON value is that of its shortest form in UTF-8, as `JSON.stringify` writes it. Characters are counted as
Unicode counts them, so 😀 is one. Letters and digits in names of slots and settings are those of ASCII. A time is in UTC
in the form of `2026-12-31T12:00:00Z`, with a fraction of the second or without.

| Code | Meaning |
| --- | --- |
| `unsupported` | This player doesn't know the request |
| `unavailable` | The player knows the request and can't do it now: no space for storage, or a preview |
| `invalid` | The request has a wrong form |
| `not-found` | There is no board or achievement with this ID |
| `conflict` | The save changed in between |
| `too-large` | More than is allowed |
| `full` | No room for another save |
| `busy` | Too many requests. Try again later |
| `failed` | Something else went wrong, or the player doesn't know whether it was done. Trying again can help |

**MSG-29** (player) A player MUST answer `failed` when it doesn't know whether it did what was asked. With every other
code of this list, nothing has changed.

When the connection to a server is lost after a save was sent, the answer is `failed`. `unavailable` is for a request
that never left.

## Services

A service is a group of requests under one name. The name is in `services` of the welcome when it answers now, and in
`requires` or `uses` of the [contents list](contents.md#before-it-starts).

**MSG-12** (player) A player MUST offer `saves`, `settings`, `scores` and `achievements` for a whole work, unless the
device has no way to keep them. It MUST NOT offer them in a [preview](previews.md).

A player without a server keeps them on the device. Whether it is the device or an account is the player's business: the
work asks and answers in the same way.

| Service | Requests |
| --- | --- |
| `saves` | `saves.list`, `saves.load`, `saves.save`, `saves.delete` |
| `settings` | `settings.load`, `settings.update` |
| `scores` | `scores.submit`, `scores.mine`, `scores.top` |
| `achievements` | `achievements.unlock`, `achievements.list` |
| `person` | `person.get` |

Services of others have [a name of their own](versions.md#additions), such as `example.com:rooms`, and so do their
requests: `example.com:rooms.join`.

### Saves

A save is any JSON value in a slot with a name. A revision keeps two windows from overwriting each other.

| Request | `with` | `result` |
| --- | --- | --- |
| `saves.list` | `{}` | `{ "saves": [{ "slot", "revision", "savedAt", "savedBy" }] }` |
| `saves.load` | `{ "slot" }` | `{ "slot", "data", "revision", "savedAt", "savedBy" }`, or `null` when the slot is empty |
| `saves.save` | `{ "slot", "data", "revision" }` | `{ "slot", "revision", "savedAt", "savedBy" }` |
| `saves.delete` | `{ "slot", "revision" }` | `null` |

`slot` has 1 to 64 letters, digits, `_` or `-` and begins with a letter or a digit. `revision` is a whole number from 1
on. `savedBy` is the `version` of the work that wrote it.

**MSG-13** (player) `saves.save` MUST store `data` only when `revision` is that of the stored save, or `null` for an
empty slot, and otherwise answer `conflict`. The same goes for `saves.delete`, but deleting an empty slot always answers
`null`. A new revision MUST be larger than every earlier one of the slot, also after a delete.

If revisions began again after a delete, a window that still has the first save open could overwrite the new one.

**MSG-14** (player) A player MUST keep at least 10 slots for each work with up to 1 MiB of JSON each, nested up to 60
deep, and give back the same value. It MUST answer only after the data is stored. A text with half of a surrogate pair
is `invalid`. Every other text is not, also one with U+0000.

The same value is what `JSON.parse` makes of what `JSON.stringify` wrote. So `-0` can come back as `0`.

**MSG-15** (player) When the data of a `saves.save` is the same JSON value as what is stored, and `revision` is the one
that was sent when the stored save was made, the player MUST answer as if it had just stored it.

After `failed`, a work can't know whether its data was stored. When it sends the same request again before anything
newer, it gets the revision in both cases.

**MSG-16** (work) A work MUST check what it loads: an older or a newer version can have written it. It SHOULD say that
something is saved only after the answer.

### Settings

Settings are small values, such as the volume, that all windows and devices share. Each changes on its own.

| Request | `with` | `result` |
| --- | --- | --- |
| `settings.load` | `{}` | `{ "settings": { "musicVolume": 0.4 } }` |
| `settings.update` | `{ "changes": { "musicVolume": 0.4, "muted": null } }` | `{ "settings": { "musicVolume": 0.4 } }` |

A key begins with a letter and has up to 32 letters, digits, `_` or `-`. A value is `true`, `false`, a finite number or
a text of up to 128 characters. `null` removes a key. What another window changed is there at the next `settings.load`.

**MSG-17** (player) A player MUST keep at least 32 settings with 4 KiB of JSON for each work. An update MUST change only
the keys it names, all of them or none, and is answered with all settings.

### Scores

The boards are in the [contents list](contents.md#ways-into-the-work). A score is a whole number from −10¹² to 10¹².
`format` says how to read it: a `number` with `decimals` digits after the point (1234 with 2 is 12.34), or a `time` in
milliseconds. `order` says which is better, the `highest` or the `lowest`.

| Request | `with` | `result` |
| --- | --- | --- |
| `scores.submit` | `{ "board", "score" }` | `{ "best", "improved" }` |
| `scores.mine` | `{ "board" }` | `{ "best", "rank" }`, both `null` without a score |
| `scores.top` | `{ "board" }` | `{ "entries": [{ "name", "score", "rank", "me" }] }`, the best first, at most 50 |

**MSG-18** (player) A player MUST keep a person's best score for each board and never replace it with a worse one.
`improved` is `true` for the first score and for a better one. The same score has the same rank, and the next one counts
all before it: 1, 1, 3. A player without other people's scores answers with the person's own. `name` is `null` for
everybody who has none or didn't agree that this work gets it ([MSG-21](#person)).

A score is what the work says. Nobody has checked it.

### Achievements

| Request | `with` | `result` |
| --- | --- | --- |
| `achievements.unlock` | `{ "id" }` | `{ "id", "unlockedAt", "new" }` |
| `achievements.list` | `{}` | `{ "achievements": [{ "id", "unlockedAt" }] }`, all of them in the order of the contents list, with `null` for those that are still locked |

**MSG-19** (player) An achievement MUST be unlocked once and stay so, with the time of the first `achievements.unlock`.
`new` is `true` only in the answer to that one.

**MSG-20** (player) A player SHOULD tell the person when an achievement is unlocked, and MUST NOT show the title or
description of a hidden one before.

### Person

`person.get` with `{}` answers `{ "name": "Mara" }`: the name that the person wants to show to this work, or `null` when
nobody is signed in or the person didn't agree.

**MSG-21** (player) A player MUST give a work the name of a person only when that person agreed to it for this work.
That goes for the names of others in `scores.top` too. It MUST NOT give a work anything else about a person that it
could recognize them by in another work.

A name is enough to recognize somebody. So a yes for one work is none for the next, and nobody can say yes for others.

## What the player says

| Event | `with` | Meaning |
| --- | --- | --- |
| `pause` | `{}` | Stop the time, the sound and the motion. The person can't see or reach the work now |
| `resume` | `{}` | Go on, or show the work's own pause page |
| `sound` | `{ "on": false }` | The person turned the sound off or on in the player |
| `closing` | `{}` | Save now. The work goes away |

**MSG-27** (player) A player MUST send `pause` when it covers the work or when the person can't see it any more,
`resume` after that, and `sound` when the person turns the sound off or on. MSG-30 is the only exception.

**MSG-30** (player) When a work has `background-sound` in `uses` or `requires`, a player SHOULD let it go on without
`pause` while another tab or app is in front or the screen is locked. It MUST NOT do so for a preview.

The browser then draws nothing and slows the work's timers down, but what sounds goes on. With `navigator.mediaSession`
a work gives the lock screen a title and buttons.

**MSG-22** (player) Before a player closes a work that greeted it, it SHOULD send `closing` and wait until the work says
[`closed`](#the-end), at most 2 seconds.

**MSG-23** (work) A work SHOULD follow these events, and after `closing` SHOULD say `closed` as soon as everything is
saved. It MUST NOT make sound after `pause`, or while `sound` is off.

## What the work says

### Loading and errors

| Event | `with` | Meaning |
| --- | --- | --- |
| `loading` | `{ "progress": 0.4 }` | How much is loaded, from 0 to 1 |
| `ready` | `{}` | The first picture is there and the person can begin |
| `error` | `{ "kind": "TypeError", "file": "index.js", "line": 12, "column": 4 }` | A script failed |

**MSG-24** (work) An `error` MUST NOT have the text of the error, because it can contain what a person typed.

**MSG-28** (work) A work that says `loading` MUST say `ready` when the person can begin. Until then the player shows
that it loads.

### The end

| Event | `with` | Meaning |
| --- | --- | --- |
| `finished` | `{ "result": "won" }` | The work or the preview came to an end: `won`, `lost` or `completed` |
| `closed` | `{}` | After `closing`: everything is saved |

A story that is read to its end is `completed`. `finished` can have `details`, a JSON value of up to 4 KiB, which tests
and editors can read.

**MSG-25** (work) A work SHOULD say `finished` whenever a round, a story or a piece comes to its end. In a
[preview](previews.md) it MUST.

A player ignores a `finished` with another result than these three, like any event with a wrong form.
