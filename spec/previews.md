---
title: Previews
description: "Short ways into a work: a challenge of a game, an excerpt of a story, a sample of a track, inside the same file."
---

A preview is a place to start inside the work, for a minute or less: one level with a goal, a scene of a story, the best
part of a song. It isn't a second work. It uses the same files, starts with a page of the work, usually with a query,
and also opens in a player that knows nothing of the website the file came from.

| Member | Meaning |
| --- | --- |
| `id` | The name of the preview in this work. It stays the same in later versions |
| `mode` | `challenge` has a goal and can be won or lost. `excerpt` is a part to read, watch or hear |
| `title` | What a person reads on it |
| `objective` | The goal of a challenge, in one sentence |
| `seconds` | How long it takes about, 1 to 120 |
| `entry` | The page it starts with, such as `index.html?preview=missing-moon` |
| `continueAt` | Optional: the chapter at which a person goes on in the whole work |
| `files` | Optional: the only files that the preview can load |

**PRE-1** (file) `continueAt` MUST be the ID of a chapter. When a preview has `files`, the name in its `entry` MUST be
among them.

**PRE-9** (file) The `entry` of a preview MUST be its own: neither another preview nor a chapter nor the work itself has
the same.

**PRE-2** (work) A preview MUST know from its address alone that it is one and which one. It MUST begin without a menu,
a question or a title page in front of it. It can wait for one click, tap or key.

It then also works in a page without a player.

**PRE-3** (player) A player that opens a preview MUST open its `entry` and say its `id` in the
[welcome](messages.md#the-greeting).

**PRE-4** (player) Progress is closed in a preview. The player MUST answer requests of `saves`, `settings`, `scores`,
`achievements` and `person` with the error `unavailable`.

**PRE-5** (player) A preview MUST NOT find the browser storage of the whole work, and the whole work MUST NOT find that
of a preview.

A preview therefore can't overwrite a real game, even when the work keeps its progress in the browser's storage.

**PRE-6** (work) A challenge MUST end with `finished` and `won` or `lost`, an excerpt with `completed`.

**PRE-7** (player) A player MAY end a preview that takes much longer than `seconds`.

**PRE-8** (player) When a preview has `files`, the player MUST answer requests for all other files with status 404 as
long as it runs.

This is for a work that has to be bought. A query isn't enough there, because the page could load everything. The
preview gets a page and media of its own, and `files` says what people can have for nothing. Whoever sells the work
gives out only these files, and not the contents list either.
