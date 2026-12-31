---
title: Identity and progress
description: "What connects two versions of a work, what identifies the exact content of a file, and how a player keeps a person's progress."
---

## The ID of a work

**ID-1** (tool) A tool MUST give a new work a new random UUID ([RFC 9562](https://www.rfc-editor.org/rfc/rfc9562)) as
its `id`, and MUST keep it in every later version of that work.

**ID-2** (tool) A work that starts as a copy of another one, a remix or a work made from a template MUST get an ID of
its own.

**ID-3** (reader) A reader MUST NOT take an ID, a version or a maker's name in a file as a proof of who made it.

Anybody can write any ID into a file. It says "I am a version of this work", and nobody has checked that.

## What identifies a file

The SHA-256 of the bytes of `ayr.json` identifies what plays, because the list in it has the SHA-256 of every file. It
is called the **fingerprint** of a version. Packing the same files again, adding a signature or leaving out the source
doesn't change it.

**ID-4** (tool) A tool MUST raise `version` when anything else in the contents list changes in a file that was given to
others.

**ID-5** (reader) Two files with the same `id` and `version` and different fingerprints are different versions. A reader
MUST NOT take one for the other.

## Progress

Progress is what a work saves about a person: saves, settings, scores and achievements ([Messages](messages.md)). It
belongs to the person, and the player keeps it.

**ID-6** (player) A player MUST NOT write progress, or anything else about a person, into the file.

A file never changes after it was made. So its fingerprint always means the same version, a signature stays valid, and a
file that somebody gives on doesn't tell who played it or how far they came.

**ID-7** (player) A player MUST keep the progress of each fingerprint apart, and MUST give a work only that of its own.

**ID-8** (player) When a file has no progress yet and there is some of another file with the same `id`, the player MUST
ask the person whether to go on with it, before the work runs. When there are several, it asks about the one that was
used last. The question MUST show the title, the makers and the version of both and the day of the last progress, and
MUST say that nobody has checked whether both are by the same maker.

**ID-13** (player) The question MUST be on a page of the player's own, outside the frame of the work and not in full
screen. Starting fresh MUST be as easy to choose as going on. The player MUST NOT ask before a preview, or on a page
that stands in a frame of another website: there the work starts fresh. After an answer it doesn't ask again for that
file.

A copied file can look exactly like an update. Only the person can know whether they expect one, so nothing may hurry
them or click for them.

**ID-9** (player) After a yes, the player MUST start the new version with a copy. It MUST NOT change or delete the
original until the person says so.

An update then goes on where the last version stopped. A stranger's file with a copied ID can't read progress unasked
and can't destroy it.

**ID-10** (player) A player that itself knows who may publish new versions of a work, such as a website with accounts
for makers, MAY give the new version the progress without asking.

**ID-11** (player) When the progress comes from a newer version than the file, the player MUST say so in the question.

**ID-12** (player) A player SHOULD let a person see for which works it keeps progress, take it out as a file, take it
over into another version, and delete it. After a player has said that the progress is deleted, alone or with the work,
the file MUST NOT find anything again that it left at its origin before. When that has to wait, the player MUST say so.

A work can write down there what a person typed, and the next person at the same computer can open the same file. A
player that uses its origins again empties this one as [SEC-2](security.md#an-origin-of-its-own) says for the next file.

**ID-14** (player) A player that keeps progress in a browser SHOULD ask the browser to keep it for good. When the
browser doesn't promise that, the player MUST say that the progress can be lost.
