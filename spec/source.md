---
title: Source
description: "The optional part of an .ayr file that says how the work was made, so that somebody can open and change it again."
---

What plays is often not what was edited: a game engine exports, a bundler packs. The source part keeps the original
beside the result. Its folder is `source/`.

It has a list of its own, `source/source.json`, and `ayr.json` has only the SHA-256 of that list. So the source is
either complete or absent, and leaving it out changes neither what plays nor the
[fingerprint](identity.md#what-identifies-a-file).

```json
{
  "kind": "godot",
  "tool": { "name": "Godot", "version": "4.7.2" },
  "files": [
    {
      "path": "project.godot",
      "size": 2210,
      "sha256": "2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae"
    }
  ]
}
```

| Member | Meaning |
| --- | --- |
| `kind` | How to build it. `web`: the files are what plays. `godot`: a project of the Godot engine. Other kinds have [a name of their own](versions.md#additions) |
| `tool` | Optional: the name and version of the program that built the work |
| `files` | Every other file of the source part. `path` is without `source/` |

**SRC-1** (file) When there is an entry in `source/`, there MUST be `source/source.json`, an object in the form above
that keeps to LIST-1, and `source.sha256` in the contents list MUST be its SHA-256.

**SRC-2** (file) `files` in `source/source.json` MUST have every other entry in `source/` exactly once, with its size
and SHA-256, and nothing else. `kind` and `files` MUST be there.

**SRC-3** (reader) When the contents list has `source` and the file has no entry in `source/`, the source was left out.
A reader MUST accept that.

**SRC-4** (player) A player MUST NOT give a work anything of its source part, and MUST NOT run, build or open the source
on its own.

**SRC-5** (tool) A tool MAY leave out the source part. It MUST then leave out all of it and MUST NOT change the contents
list.

**SRC-6** (tool) A tool that puts the source into a file MUST tell the person so, and SHOULD look for passwords and keys
in it first.

A person who gets the file can read all of the source. Whether they may use it is a question of the
[license](contents.md#rights).
