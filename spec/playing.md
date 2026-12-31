---
title: Playing
description: "What a work finds when it runs: its addresses, storage, the features of the browser, pictures, sound and films, and what happens before the start."
---

A work is a web page. This chapter says what it can count on in every player. [Security](security.md) says what it can't
do.

## Before the start

**RUN-1** (player) Before anything of a work runs, a player MUST make it possible to read its title, its makers, and
what `content` and `accessibility` say, and MUST show them as statements of the maker. When `audience` is `mature`, the
player MUST wait until the person agrees.

A website that shows the same on its own page about the work has done this.

**RUN-2** (player) A player SHOULD start a work after a click, a tap or a key, and pass that on to the work's frame,
because browsers allow sound only then.

**RUN-3** (work) A work MUST NOT depend on sound starting by itself. It starts its sound with the first click, tap or
key.

## Addresses

**RUN-4** (player) The work's files MUST be at the root of an [origin of its own](security.md#an-origin-of-its-own) that
the browser treats as secure. A file `media/a b.png` has the path `/media/a%20b.png`.

**RUN-5** (player) A request with `GET` or `HEAD` for a file in `files` MUST be answered with status 200, the bytes of
the file, its `type` as `Content-Type`, with `charset=utf-8` for the types that [LIST-12](contents.md#the-files) names,
and its `size` as `Content-Length`. A query changes nothing.

**RUN-6** (player) A request for anything else at that origin MUST be answered with status 404. There are no pages for
folders, and `/` isn't `index.html`.

**RUN-7** (player) A request for one range of bytes MUST be answered with status 206 and that range, and answers MUST
have `Accept-Ranges: bytes`.

**RUN-8** (work) A work MUST ask for its files with addresses that are relative to the page or begin with `/`. It MUST
NOT depend on the name of its origin, which can be another one each time.

**RUN-9** (work) A work MUST run in a frame and as a page of its own.

The first is what players do. The second keeps a work playable with nothing but an ordinary web server.

## Storage

**RUN-10** (player) `localStorage`, `sessionStorage` and IndexedDB MUST work while the work runs.

**RUN-11** (work) What a work keeps there can be gone at the next start. What a person would miss MUST be saved [through
the player](messages.md#saves).

**RUN-12** (work) A work MUST NOT use cookies.

## Features

Every player runs works in a current browser engine. The base is what Chrome and Edge 120, Firefox 128 and Safari 18.4
have in common: HTML, CSS, JavaScript modules, 2D canvas, Web Audio, SVG, dedicated workers. A work can use all of it
without a word, as far as [Security](security.md) allows.

What a device or a player may lack has a name. A work puts it into `requires` or `uses`:

| Name | Feature | In a player |
| --- | --- | --- |
| `wasm` | WebAssembly, also compiled while it loads | Always, unless the person turned it off in the browser |
| `webgl2` | WebGL 2 | Where the device has it |
| `webgpu` | WebGPU | Where the browser has it |
| `gamepad` | Gamepads | Where the browser has it |
| `pointer-lock` | Catching the mouse pointer | Where the browser has it |
| `fullscreen` | The work asks for the full screen itself | Where the browser has it |
| `threads` | Shared memory (`crossOriginIsolated` is true) | Optional. No player has to offer it in 1.0 |

**RUN-13** (player) A player MUST make the features `wasm`, `webgl2`, `gamepad`, `pointer-lock` and `fullscreen`
available to a work when the browser has them.

**RUN-14** (player) A player MUST find out whether a feature in `requires` is there before it starts the work
([VER-5](versions.md#what-a-reader-doesnt-know)).

**RUN-15** (file) A work that uses WebGPU SHOULD run without it too and have it in `uses`.

## Pictures, sound, films and fonts

**RUN-16** (player) A player MUST show or play these kinds:

| Kind | Formats |
| --- | --- |
| Pictures | PNG, JPEG, GIF, WebP, SVG |
| Sound | MP3, WAV, and Opus in WebM |
| Films | WebM with VP8 or VP9 and Opus |
| Fonts | WOFF2 |
| Captions | WebVTT |

**RUN-17** (player) A player SHOULD also show or play AVIF, Opus in Ogg, and MP4 with H.264 and AAC.

**RUN-18** (tool) A program that checks files SHOULD warn when a picture, a sound or a film is there only in a format
that isn't in RUN-16.

**RUN-19** (work) A work SHOULD bring the fonts it needs. No font of the system is certain.

## Loading

**RUN-20** (player) A player MUST show that the work is loading until the work says
[`ready`](messages.md#loading-and-errors) or, when it says nothing, until its first page has loaded.

**RUN-21** (player) A player MUST always have a way to leave the work that the work can't hide, cover or block.
