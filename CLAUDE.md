# CLAUDE.md

Guidance for coding agents working in this repository.

The Ayrport format: `.ayr` files, one file for a game, a story, a picture or a piece of music that plays anywhere, also offline.
Here are its specification, the reference packages, the standalone player and the tools. Apache-2.0. The Ayrport app is one user of
the format: nothing here may need it.

| Before changing | Read |
|---|---|
| a rule of the format | [spec/README.md](spec/README.md), [spec/versions.md](spec/versions.md) and [CONTRIBUTING.md](CONTRIBUTING.md) |
| a test file, or a rule's test | [tests/README.md](tests/README.md) |
| versions or packages that get published | [docs/release.md](docs/release.md) |

## Layout

```text
spec/          the specification: a page per subject, and ayr.schema.json for the contents list
tests/         the test collection: every rule has a test. files/, players/ and works/ are made by make.mjs from make/
packages/      the npm packages, in TypeScript without a framework: sdk (what a work calls), file (reads, checks and packs files),
               player (what answers a work), ayrport (the command and its test player). godot is the add-on for Godot, in GDScript
apps/desktop/  the player as an app for macOS, Windows and Linux, in Electron, with dependencies of its own
eval/          how usable the works of an AI model are: 20 ideas, 20 changes and what scores them
tools/         spec.mjs (checks the pages and links), tables.mjs (what packages/file knows of Unicode and SPDX), release.mjs (packs),
               godot.mjs (fetches Godot for tests), desktop.sh (builds, packs and tests the app), verify.sh (everything CI runs)
cloudbuild/    CI; .github/workflows/ has the release and the checks of pull requests
```

## Commands

```bash
npm ci
npm test                       # format, specification, links, unit tests
npm run format
node tests/make.mjs            # after a change in tests/make/, limits.json, lists.json or messages.json
node tools/spec.mjs --list     # every rule as JSON
bash tools/verify.sh           # what CI runs, and with CHROME set `bash tools/verify.sh browser`
```

## Rules

- **The specification comes first.** A change of behaviour starts with its rule, then the test files, then the code. Code never
  accepts what the specification forbids.
- **Every demand has a number.** MUST, SHOULD and MAY are only in a rule, a paragraph that begins like
  `**ZIP-3** (file) …`. A number is never used again for something else, and a removed one stays free.
- Say each thing once. Where a rule and `ayr.schema.json` say the same, the schema has the form and the rule the meaning.
- **A file is untrusted**: its names, sizes, texts, pictures and code. Limits are checked before memory is used, text is never HTML,
  and a work reaches only its own files and what the player hands it.
- **No names of ours in the format.** It is written for any player and any platform. Addresses of ayrport.org are for the format's
  own identifiers. No registries, projects, domains or keys of a deployment, not even in tests.
- The format is "the Ayrport format" or ".ayr files", never "Ayr" alone.
- Files that say they are a copy have their original in the shared packages' repository. Change them there.
- Pages in `spec/` start with `title` and a quoted `description`, and have no `# Title` and no HTML, because a website imports them.
- A change that people notice gets a line in CHANGELOG.md.
