# Changelog

The specification, the tools, the SDK, the player and the Godot add-on have one version number. Each version says what
changes for people who have files, and for people who have programs.

## Unreleased

- The repository, with its license and rules.
- Draft 0.9 of the specification, with the schema of the contents list.
- The test collection: files, names, contents lists, messages, works and changes by tools, with a test for every rule.
- `ayrport test` plays a work on a wide screen and on a phone, and reports errors, pictures and whether it came to its end.
- `ayrport check` says which rules a file breaks and what could be better, and `ayrport pack` makes a file from a folder. The same files
  always give the same `.ayr` file. It stops at what looks like a password or a key, and `--allow` lets in one such thing, not a file.
  It doesn't write over a newer version. Both warn when a page loads something from the internet or a file that isn't there.
- `ayrport-file`, the library behind them, reads, checks and packs files in a browser and in Node. It gives parts of a large film without
  having all of it in memory.
- `ayrport test` only plays files that follow every rule for readers. A folder can still be a draft.
- `ayrport-sdk`, the file that a work calls to save, keep scores, follow the player and say that it is finished. A work with it also
  runs without a player.
- `ayrport-player` answers what works ask, for every player: the checks, the saves on the device, pauses and the last moment
  before the end.
- `eval/` measures how usable the works of an AI model are, with 20 ideas and 20 changes.
