# The Ayrport format

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

An `.ayr` file is one finished work in one file: a game, a story, a poem, a gallery, a piece of music, or something between
them. It has everything the work needs, so it plays without a network, without an account and without the website it came from.

Inside, it is a web page with its files in a strict ZIP, and a list that says what the work is, who made it and what it needs.
Any program can open one. No permission is needed, and nothing in the format belongs to a single website.

> **This is a release candidate of version 1.0.** Nothing is planned to change any more, but until 1.0.0 is out it still can. From then
> on a file that is right stays right, and later versions 1.x only add to it.

| Part | What it is | State |
| --- | --- | --- |
| [Specification](spec/README.md) | What a file has to be, what a player has to do, and what a work can count on | 1.0 |
| [Test collection](tests/README.md) | Files, works and messages that are right, and others that are wrong in one way each, with the expected answer | 1.0 |
| [`ayrport`](packages/ayrport/README.md) | The command that starts, packs, checks, plays and publishes works | 1.0 |
| [Templates](packages/ayrport/templates/README.md) | Eight small works to start from: a poem, a gallery, a track, a story, two games in Godot, a game and an app for the web | 1.0 |
| [`ayrport-file`](packages/file/README.md) | The library that reads, checks and packs files, for a web page or a program | 1.0 |
| [SDK](packages/sdk/README.md) | What a work calls to save progress, keep scores or say that it is finished. It also works without a player | Follows 1.0 |
| [Player](packages/player/README.md) | A page that opens, plays and keeps files in a browser, also offline, and the parts for a player of your own | Follows 1.0 |
| [App](apps/desktop/README.md) | The same player as an app for macOS, Windows and Linux | Follows 1.0 |
| [Godot add-on](packages/godot/README.md) | Exports a game straight to `.ayr`, in Godot's export window or with one command | 1.0 |

## Read on

- **To open a file**, install [the app](apps/desktop/README.md), use [`ayrport play`](packages/ayrport/README.md#play), or [put the player on a server](packages/player/README.md#put-it-on-a-server).
- **To make something new**, start from [a template](packages/ayrport/templates/README.md).
- **To make a file from a web page or a game that you have**, follow [your first file](packages/ayrport/README.md#your-first-file).
- **To make a file from a Godot game**, add [the add-on](packages/godot/README.md#add-it-to-a-game).
- **To make or read files with a program of your own**, start with the [specification](spec/README.md), and try your program with the [test
  collection](tests/README.md).
- **To make a work that saves, keeps scores or follows its player**, begin with [the SDK](packages/sdk/README.md#an-example).
- **To propose a change**, read [CONTRIBUTING.md](CONTRIBUTING.md).
- **To report a security problem**, follow [SECURITY.md](SECURITY.md), in private.
- **To use the name**, see [TRADEMARKS.md](TRADEMARKS.md). You can say that your program opens `.ayr` files without asking.

## Working here

Node 22.22.3+ (22.x) or 24.15+ (24.x). Everything comes from npm's public registry.

```sh
npm ci
npm test              # what CI runs, but for the scripts' lint and the search for secrets
npm run format        # after a change of a script or a JSON file
CHROME=/path/to/chrome bash tools/verify.sh browser    # plays the test works in a browser
```

## License

[Apache License 2.0](LICENSE), see [NOTICE](NOTICE). The name Ayrport and its logo aren't covered by it.
