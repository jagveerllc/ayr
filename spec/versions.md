---
title: Versions and additions
description: "How the version of the format works, what a program does with parts it doesn't know, and how something new joins the format."
---

The format grows in two ways. A new version adds to the specification. An addition by somebody else has a name of its
own and needs nobody's permission.

## The version of the format

**VER-1** (file) `format` in the [contents list](contents.md) MUST be the version of the specification that the file
follows, written as two whole numbers without a zero in front and with a dot between them, such as `1.0` or `1.12`.

The first number changes only when old readers could misunderstand new files. Version 0 is a draft: `0.9` and `0.10`
have nothing to do with each other.

**VER-2** (reader) A reader MUST refuse a file whose first number it doesn't know, and a draft (first number 0) that
isn't exactly the one it was made for. It MUST say that the version is the reason, whatever else is wrong with the file,
when the last 22 bytes are the end record of a ZIP, the central directory is where that says, `mimetype` and `ayr.json`
are where the directory says and follow ZIP-1 and ZIP-2, `ayr.json` has the right CRC-32 and follows LIST-1, and
`format` has the form of VER-1. When one of these is missing, the file is wrong, whatever its version.

For that, it looks at `format` before it checks the rest of the contents list and the other entries. Every version of
the format will keep the place of the end record and of the central directory, ZIP-1, ZIP-2, LIST-1 and the form of
`format`. The number of entries in the end record, for example, and all that is about the other entries can have other
rules one day.

**VER-3** (reader) A reader of version 1.x MUST open a file of any other version that begins with 1 by the rules it
knows, whether the second number is lower or higher.

A file with a higher second number can therefore only have additions that an older reader may ignore, or that it names
in `requires`.

## What a reader doesn't know

**VER-4** (reader) A reader MUST ignore members of the contents list that it doesn't know, and names it doesn't know in
these open lists: `action`, `categories`, `inputs`, `features`, `hazards`, `controls`, `uses` and `digitalSourceType`.
It MUST NOT refuse the file for them.

The other choices, such as `audience`, `layout` or `mode`, are closed. A later version 1.x gives them no new value, but
can have a new member.

**VER-5** (player) A player MUST NOT start a work when it doesn't know, or can't offer, something in `requires`. It MUST
say what is missing, before anything of the work has run.

**VER-6** (tool) A tool that changes a file SHOULD keep the members of the contents list and of `source/source.json`
that it doesn't know, and SHOULD tell the person when it drops them.

**VER-10** (tool) A program that checks files SHOULD warn about members and names that it doesn't know and that have no
colon. Mostly they are typing mistakes, and a reader says nothing about them.

## Additions

**VER-7** (file) A member of the contents list, a feature in `requires` or `uses`, a service, a category or another name
that neither this specification nor a vocabulary it points to defines MUST begin with a domain name that its inventor
controls, in lowercase, and a colon, such as `example.com:rooms`.

A domain name has one owner, so two inventors can't choose the same name, and no register is needed. Names without a
colon belong to this specification.

**VER-8** (file) What a file needs from an addition to work at all MUST be in `requires`. What it can do without MUST
NOT be.

**VER-9** (tool) A tool that has data of its own to keep in a file MUST keep it under a member with such a name, or in
the [source part](source.md).

An example of a file that uses two additions, one of them for its editor:

```json
{
  "uses": ["saves", "example.com:rooms"],
  "example.com:editor": { "template": "gallery", "revision": 12 }
}
```

## How an addition joins the format

An addition becomes part of the specification when

1. two programs by different makers support it, one that writes it and one that reads it at least,
2. it has rules with numbers, and tests for each,
3. it is described without the name of a product, and
4. the proposal was open for comments for 14 days ([contributing](../CONTRIBUTING.md)).

It then gets a name without a prefix in the next version with the same first number. Files with the old name stay right,
and a reader that knew it can keep reading it.
