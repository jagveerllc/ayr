---
title: Container
description: "The ZIP inside an .ayr file, the names of its files, its limits, and how a program checks it before it uses anything."
---

An `.ayr` file is a ZIP that has exactly one reading. General ZIP readers differ in what they do with a file that
contradicts itself, and that has been used to show one content to a checker and another to a person. So the rules here
are stricter than ZIP's, and a reader refuses what breaks them instead of guessing.

ZIP means the format of [PKWARE's APPNOTE 6.3.10](https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT). What
follows fits inside ISO/IEC 21320-1, so ordinary ZIP programs open an `.ayr` file. Few of them write one: use a tool
made for the format.

## The entries

**ZIP-1** (file) The first entry MUST be named `mimetype`, be stored without compression, and hold exactly the 31 ASCII
characters `application/vnd.ayrport.ayr+zip`, without a line break.

A program can therefore recognize the format from the first 69 bytes: `PK`, 3, 4 at the start, `mimetype` at byte 30 and
the media type at byte 38. Its name says less, and the type that a system gives it can be empty, as on Android.

**ZIP-2** (file) The second entry MUST be named `ayr.json` and be stored without compression. It is the [contents
list](contents.md).

**ZIP-3** (file) Every entry MUST be stored (method 0) or compressed with Deflate (method 8). An entry whose type in the
contents list begins with `audio/` or `video/` MUST be stored.

A player can then answer a jump inside a film with a slice of the file.

**ZIP-4** (file) Pictures, fonts and archives that are compressed already SHOULD be stored.

**ZIP-5** (file) Every entry MUST be a regular file. The one exception is an empty entry named `META-INF/`, which some
signing programs write. The Unix file type in an entry's external attributes (its upper four bits) MUST be 0 or that of
a regular file, or that of a directory for the exception.

## One reading

**ZIP-6** (file) The file MUST begin with the header of its first entry. Each following entry MUST begin where the data
of the one before it ends. The central directory MUST begin where the data of the last entry ends, and list the same
entries in the same order. The end records follow it directly, and the file MUST end with the last of them. Every
offset, size and number in the central directory and in the end records MUST be the one of this layout.

There is nothing before, between or after them. Because there is no comment either, the end record is always the last 22
bytes. A program that reads from the start and one that reads from the end find the same.

**ZIP-7** (file) The file MUST NOT be encrypted, split into parts, or have a digital signature of ZIP's own, a comment
(of the file or of an entry), or a data descriptor. In the general purpose flags only the bits 1, 2 and 11 can be set.
Bit 11 MUST be set when the name has a character outside ASCII.

The bits 1 and 2 say how hard a tool tried to compress. They change nothing.

**ZIP-8** (file) The local header and the central directory MUST agree on an entry's name, flags, method, CRC-32,
compressed size and size. Both sizes of a stored entry MUST be equal.

**ZIP-9** (file) Entries MUST NOT have extra fields. The file MUST NOT have ZIP64 records, and is therefore smaller than
4 GiB and has fewer than 65,535 entries.

**ZIP-10** (file) The Deflate data of an entry MUST end with the last byte of its compressed size and give exactly its
size in bytes. The CRC-32 of an entry MUST be that of its content.

Readers ignore the time, the version numbers and the remaining attributes of an entry.

## Names

The name of an entry is its address inside the work. The same name has to work on every system and as a part of a web
address.

**ZIP-11** (file) A name MUST be a relative path of at most 240 bytes in UTF-8, whose parts are separated by `/`. No
part is empty, `.` or `..`. Only `META-INF/` ends with a `/`.

**ZIP-12** (file) A name MUST be in Unicode's normal form C, MUST have only characters that are assigned in Unicode
15.1, and MUST NOT have any of these:

| Characters | Reason |
| --- | --- |
| `\` `:` `*` `?` `"` `<` `>` `\|` `#` `%` | Not possible on Windows, or with a meaning in an address |
| U+0000 to U+001F, U+007F to U+00A0, U+00AD | Controls, the space that doesn't break, the soft hyphen |
| U+034F, U+115F, U+1160, U+17B4, U+17B5, U+180B to U+180F, U+2800, U+3164, U+FFA0, U+1BCA0 to U+1BCA3, U+1D173 to U+1D17A | Characters that nobody sees |
| U+061C, U+1680, U+2000 to U+200F, U+2028 to U+202F, U+205F to U+206F, U+3000 | Other spaces, invisible characters and marks of direction |
| U+D800 to U+F8FF | Halves of characters, and private use |
| U+FDD0 to U+FDEF, U+FE00 to U+FE0F, U+FEFF, U+FFF0 to U+FFFF, and U+E0000 and higher | No characters, or invisible ones |

Which characters are assigned is in [DerivedAge.txt](https://www.unicode.org/Public/15.1.0/ucd/DerivedAge.txt) of
version 15.1. A program whose tables are of a later version has to refuse the characters that came after it. Otherwise
it would take files that others can't open. For all other characters, the normal form is the same in every later
version.

**ZIP-13** (file) A part of a name MUST NOT begin or end with a space or end with a dot. What is before its first dot,
without spaces at the end, MUST NOT be, in any case, `CON`, `PRN`, `AUX`, `NUL`, `CONIN$`, `CONOUT$`, or `COM` or `LPT`
followed by one of `0` to `9`, `¹`, `²`, `³`.

**ZIP-14** (file) Two names MUST NOT be equal after Unicode's simple case folding (status C and S in
[CaseFolding.txt](https://www.unicode.org/Public/15.1.0/ucd/CaseFolding.txt) of version 15.1), and none can be equal to
a folder of another name in this way.

`Media/a.png` and `media/b.png` are both allowed. `a.png` and `A.png` aren't, and neither are `a` and `a/b.png`.

**ZIP-15** (file) These names at the root have a meaning. The first part of any other name MUST NOT be equal to one of
them after the case folding of ZIP-14, with or without a `/` behind it:

| Name | For |
| --- | --- |
| `mimetype`, `ayr.json` | The first two entries |
| `source/` | The [source part](source.md) |
| `META-INF/` | Signatures and proofs of origin. A reader that doesn't know one ignores it |
| `__ayr/` | Players. Nothing in a file has a name that begins with it |

## Limits

**ZIP-16** (reader) A reader MUST open files of up to 256 MiB, with up to 2,000 entries, each of up to 256 MiB and all
together of up to 512 MiB after unpacking.

These numbers are provisional until they have been measured on an iPhone. An Android phone with Chrome and a Mac with
Safari opened files of 512 MiB. On phones it matters most how much a work loads at once.

**ZIP-17** (reader) A reader MAY decline a larger file. It MUST then say that the size is the reason, and MUST NOT call
the file damaged.

A file can be too large and also wrong, or too large and of another version. A reader then says what it finds first.

**ZIP-18** (reader) A reader MUST compare the number of entries and the sizes in the central directory with its limits
before it unpacks anything, and MUST stop unpacking an entry that gives more than its size.

## Checking

**ZIP-19** (reader) Before a reader uses anything of a file, it MUST check these rules, and refuse the file when it
breaks one of them: ZIP-1 to ZIP-3, ZIP-5 to ZIP-9, ZIP-11 to ZIP-15, LIST-1 to LIST-6, LIST-14, SRC-1, SRC-2, PRE-1,
PRE-9, ACC-1, and ZIP-10 for `mimetype` and `ayr.json`. The SHA-256 of a content, which LIST-3 and SRC-2 also name,
isn't part of this: ZIP-20 says when a reader compares it. It MUST NOT repair the file or guess what was meant.

All of them can be seen in the records of the ZIP, `mimetype`, `ayr.json` and `source/source.json`, so a large file is
checked as quickly as a small one. The [version of the format](versions.md#the-version-of-the-format) comes before the
rules for the contents list. The other rules for files are for tools and people who check a work.

**ZIP-20** (reader) A reader MUST NOT pass on any byte of an entry before it has compared the whole entry with the size
and SHA-256 in the contents list, and with ZIP-10. When something differs, it MUST stop and say that the file is
damaged.

A player can do this when the work first asks for the entry, so a large file starts quickly. It needn't do it again as
long as nobody else can change what it has checked. To check a large film without holding all of it in memory, a player
reads it piece by piece. A program that accepts files for others checks all entries at once. Entries of `source/` are
compared with [their own list](source.md). What is in `META-INF/` is in no list, and a reader that doesn't use it
needn't unpack it, or notice that it is damaged.

## Writing

**ZIP-21** (tool) The same input SHOULD give the same bytes with the same version of a tool. For that it writes the
entries after the second in the order of the bytes of their names, sets every time to 1980-01-01 00:00:00 and every
attribute to 0, and puts `source/` and `META-INF/` last.

Deflate data differs between libraries. Two files are the same version of a work when their [contents lists are
equal](identity.md#what-identifies-a-file), not when all their bytes are.

Common programs can write a right file when they are told to leave out what they add. This one is right as long as all
names are in ASCII:

```sh
zip -X -0 four-moons.ayr mimetype ayr.json
zip -X -D -r -9 -n .webp:.png:.jpg:.mp3:.wav:.webm:.woff2 four-moons.ayr . -x mimetype ayr.json '*.ayr'
```

With Python's `zipfile`, `ZipFile.writestr` for one entry after the other is enough. Programs that write a ZIP to a
stream set the size of an entry behind its data, in a data descriptor, which ZIP-7 doesn't allow.
