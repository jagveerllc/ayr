---
title: The Ayrport format
description: "What an .ayr file is, who has to follow which rule of the specification, and when a program is compatible."
---

An `.ayr` file is one finished work in one file: a game, a story, a poem, a gallery, a piece of music, or something
between them. It has everything the work needs. It plays without a network, without an account and without the website
it came from.

Inside, it is a web page with its files in a strict ZIP, and a list, `ayr.json`, that says what the work is, who made it
and what it needs.

```text
four-moons.ayr
  mimetype              the media type, always first
  ayr.json              the contents list, always second
  index.html            where the work starts
  index.js, index.wasm, index.pck
  media/cover.webp
  licenses/godot.txt
```

## Status

**This is a release candidate of version 1.0.** Nothing is planned to change any more, but until 1.0.0 is out it still
can. From then on a file that is right stays right: later versions that begin with 1 only add what an older program may
ignore ([versions](versions.md)). Files made with the draft say `"format": "0.9"`, and players for version 1.0 don't
open them.

The text, the examples and the test files are under the [Apache License 2.0](../LICENSE). [Patents](PATENTS.md) has what
its makers promise beyond that.

## The chapters

| Chapter | What it settles | Rules |
| --- | --- | --- |
| [Container](container.md) | The ZIP, the names of files, limits and how a file is checked | ZIP |
| [Contents list](contents.md) | `ayr.json`: what the work is and what is in the file | LIST |
| [Identity and progress](identity.md) | What connects two versions of a work, and whose the progress is | ID |
| [Source](source.md) | The optional part that says how a work was made | SRC |
| [Playing](playing.md) | What a work finds when it runs: addresses, features, media | RUN |
| [Messages](messages.md) | How a work and its player talk: progress, settings, scores | MSG |
| [Previews](previews.md) | Short ways into a work, such as a challenge or an excerpt | PRE |
| [Security](security.md) | What a work can't do, and what a player must assume about a file | SEC |
| [Privacy](privacy.md) | The rules about people's data in the other chapters, in one place | |
| [Accessibility](accessibility.md) | What a file says about access and what a player offers | ACC |
| [Versions and additions](versions.md) | How the format grows without breaking files | VER |

[`ayr.schema.json`](ayr.schema.json) is the form of the contents list for programs. [Media type](media-type.md) is the
entry for the register of media types.

## Rules

A rule is a paragraph with a number and with who has to follow it. The words `MUST`, `MUST NOT`, `SHOULD`, `SHOULD NOT`
and `MAY` are used only in rules, and mean what [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) and [RFC
8174](https://www.rfc-editor.org/rfc/rfc8174) say. Everything else explains.

| Who | Is |
| --- | --- |
| file | The `.ayr` file, whoever made it |
| work | The pages and scripts in a file, while they run |
| reader | A program that opens a file for any purpose: a checker, a website that accepts uploads, a player |
| player | A reader that also runs the work, on a device or as part of a website |
| tool | A program that makes or changes files |

A number is never used again for something else. A rule that goes leaves a gap, and a new one gets the next free number,
wherever on the page it belongs.

## Compatible programs

A program may call itself **compatible with the Ayrport format**, with the version and with what it is: "compatible
reader", "compatible player" or "compatible tool", when

- it follows every rule for that role that says `MUST` or `MUST NOT`,
- it gives the expected answer for every file and message of the public test collection of that version which is meant for its role, and
- its makers publish the result, and name what it doesn't follow of the rules that say `SHOULD`.

Nobody has to ask or pay for that. [The name](../TRADEMARKS.md) says how the words may be used.

A website can accept fewer files than the format allows: smaller ones, only some kinds, only with a certain license. It
is still compatible when it says that this is its own choice and not a fault of the file.

## Words

- **Work**: what a person plays, reads, watches or hears.
- **Version**: one state of a work, in one file. A work has any number of them, with the same ID.
- **Maker**: who made the work. **Person**: who opens it.
- **Entry**: the page a work or a preview starts with.
- **Progress**: what a work wants to remember about a person: saves, settings, scores, achievements.
