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
the media type at byte 38.

**ZIP-2** (file) The second entry MUST be named `ayr.json` and be stored without compression. It is the [contents
list](contents.md).

**ZIP-3** (file) Every entry MUST be stored (method 0) or compressed with Deflate (method 8). An entry whose type in the
contents list begins with `audio/` or `video/` MUST be stored.

A player can then answer a jump inside a film with a slice of the file.

**ZIP-4** (file) Pictures, fonts and archives that are compressed already SHOULD be stored.

**ZIP-5** (file) Every entry MUST be a regular file. The one exception is an empty entry named `META-INF/`, which some
signing programs write. The upper 16 bits of an entry's external attributes, when they aren't 0, MUST have the Unix file
type of a regular file (or of a directory for that exception).

## One reading

**ZIP-6** (file) The file MUST begin with the header of its first entry. Each following entry MUST begin where the data
of the one before it ends. The central directory MUST begin where the data of the last entry ends, and list the same
entries in the same order. The end records follow it directly, and the file MUST end with the last of them.

There is nothing before, between or after them. Because there is no comment either, the end record is always the last 22
bytes.

**ZIP-7** (file) The file MUST NOT be encrypted, split into parts, or have a digital signature of ZIP's own, a comment
(of the file or of an entry), or a data descriptor. In the general purpose flags only bit 11 can be set, and it MUST be
set when the name has a character outside ASCII.

**ZIP-8** (file) The local header and the central directory MUST agree on an entry's name, flags, method, CRC-32,
compressed size and size.

**ZIP-9** (file) Entries MUST NOT have extra fields, except the ZIP64 field (0x0001). ZIP64 fields and records MUST be
there when a size or an offset doesn't fit into 32 bits or the number of entries into 16, and MUST NOT be there
otherwise. A classic field whose value is in ZIP64 has its largest value.

**ZIP-10** (file) The Deflate data of an entry MUST end with the last byte of its compressed size and give exactly its
size in bytes with its CRC-32. For a stored entry both sizes are equal.

Readers ignore the time, the version numbers and the remaining attributes of an entry.

## Names

The name of an entry is its address inside the work. The same name has to work on every system and as a part of a web
address.

**ZIP-11** (file) A name MUST be a relative path of at most 240 bytes in UTF-8, whose parts are separated by `/`. No
part is empty, `.` or `..`.

**ZIP-12** (file) A name MUST be in Unicode's normal form C and MUST NOT have any of these characters:

| Characters | Reason |
| --- | --- |
| `\` `:` `*` `?` `"` `<` `>` `\|` `#` `%` | Not possible on Windows, or with a meaning in an address |
| U+0000 to U+001F, U+007F to U+00A0, U+00AD | Controls, the space that doesn't break, the soft hyphen |
| U+061C, U+1680, U+180E, U+2000 to U+200F, U+2028 to U+202F, U+205F to U+206F, U+3000 | Other spaces, invisible characters and marks of direction |
| U+D800 to U+F8FF | Halves of characters, and private use |
| U+FDD0 to U+FDEF, U+FE00 to U+FE0F, U+FEFF, U+FFF0 to U+FFFF, and U+E0000 and higher | No characters, or invisible ones |

**ZIP-13** (file) A part of a name MUST NOT begin or end with a space or end with a dot. What is before its first dot
MUST NOT be, in any case, `CON`, `PRN`, `AUX`, `NUL`, `CONIN$`, `CONOUT$`, or `COM` or `LPT` followed by one of `0` to
`9`, `¹`, `²`, `³`.

**ZIP-14** (file) Two names MUST NOT be equal after Unicode's simple case folding (status C and S in
[CaseFolding.txt](https://www.unicode.org/Public/UCD/latest/ucd/CaseFolding.txt)), and none can be equal to a folder of
another name in this way.

`Media/a.png` and `media/b.png` are both allowed. `a.png` and `A.png` aren't, and neither are `a` and `a/b.png`.

**ZIP-15** (file) These names at the root have a meaning. A file MUST NOT use them for anything else, or in another
case:

| Name | For |
| --- | --- |
| `mimetype`, `ayr.json` | The first two entries |
| `source/` | The [source part](source.md) |
| `META-INF/` | Signatures and proofs of origin. A reader that doesn't know one ignores it |
| `__ayr/` | Players. Nothing in a file has a name that begins with it |

## Limits

**ZIP-16** (reader) A reader MUST open files of up to 256 MiB, with up to 2,000 entries and up to 512 MiB in all after
unpacking.

These numbers are provisional until they have been measured on phones.

**ZIP-17** (reader) A reader MAY decline a larger file. It MUST then say that the size is the reason, and MUST NOT call
the file damaged.

**ZIP-18** (reader) A reader MUST compare the number of entries and the sizes in the central directory with its limits
before it unpacks anything, and MUST stop unpacking an entry that gives more than its size.

## Checking

**ZIP-19** (reader) A reader MUST refuse a file that breaks a rule for files in this chapter or in [Contents
list](contents.md) as far as these rules can be checked without unpacking the entries, before it uses anything of it. It
MUST NOT repair the file or guess what was meant.

**ZIP-20** (reader) A reader MUST NOT pass on any byte of an entry before it has compared the whole entry with the size
and SHA-256 in the contents list. When they differ, it MUST stop and say that the file is damaged.

A player can do this when the work first asks for the entry, so a large file starts quickly. A program that accepts
files for others checks all of them at once. Entries of `source/` are compared with [their own list](source.md).

## Writing

**ZIP-21** (tool) The same input SHOULD give the same bytes with the same version of a tool. For that it writes the
entries after the second in the order of the bytes of their names, sets every time to 1980-01-01 00:00:00 and every
attribute to 0, and puts `source/` and `META-INF/` last.

Deflate data differs between libraries. Two files are the same version of a work when their [contents lists are
equal](identity.md#what-identifies-a-file), not when all their bytes are.
