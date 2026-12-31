---
title: Security
description: "What a work can't do in any player, how a player keeps works apart from each other and from itself, and what a reader must assume about a file."
---

A file can come from anybody. A person opens it as they would open a picture, and expects the same: that it can't read
anything of theirs, reach the network, or touch another work. The browser can give that, when the player sets it up.

The rules here say what must be true. How a player does it is its own choice, because a website, an app and a command
have different means.

## What can go wrong

| Somebody | Wants | Stopped by |
| --- | --- | --- |
| makes a file with two readings | a checker to see something else than a person | ZIP-6 to ZIP-14 |
| makes a small file that unpacks without end | the reader to run out of memory | ZIP-18 |
| swaps a file inside after a check | other content under a known fingerprint | ZIP-20 |
| copies the ID of a known work | its progress | ID-3, ID-8, ID-9 |
| writes a work that sends data away | what a person types or does | SEC-3, SEC-4 |
| writes a work that changes the player | everything the next work does | SEC-1, SEC-7, SEC-8 |
| puts code or tricks into a title | the page that shows it | SEC-13, SEC-14 |

## An origin of its own

**SEC-1** (player) A work MUST run at an origin (scheme, host and port) that is neither the player's nor, at the same
time, that of another work.

**SEC-2** (player) Before an origin is used for another file or for a preview, the player MUST remove everything that
the last work could leave there: `localStorage`, `sessionStorage`, IndexedDB, caches, the private file system, service
workers, and cookies, also those for the domain above it.

## No network

**SEC-3** (player) A work MUST NOT reach anything but its own origin and its player. A player MUST block every way out
that its browser lets it block: requests of all kinds, WebSocket, WebRTC, WebTransport, name lookups and connections
ahead of time, and leaving for another address.

**SEC-4** (player) When the browser can't block all of them, the player MUST say so where a person can see it, and MUST
NOT promise that the work has no network.

In December 2026, only browsers based on Chromium 152 or later can block WebRTC and name lookups, with the header
`Connection-Allowlist`.

**SEC-5** (work) A work MUST NOT need the network, and MUST NOT try to reach it.

## What a work can't do

**SEC-6** (player) A player MUST keep a work from all of the following, whether it asks the person or not:

- opening windows, dialogs of the browser and downloads, sending forms, and changing the page around it
- camera, microphone, location, screen recording, MIDI, USB, serial, HID and Bluetooth devices, payments, sign-in keys, and reading the clipboard
- code made from text (`eval`, `new Function`), except WebAssembly
- service workers
- plug-ins, `<object>` and `<embed>`, and pages of other origins in a frame

Inline scripts and styles are allowed, and so are workers from its own files, `blob:` and `data:` addresses for
pictures, sound, fonts and workers, and frames with its own pages.

For a player in a browser, answers for the work's files with these headers and a frame with this `sandbox` do most of
it. `PLAYER` is the player's origin:

```text
Content-Security-Policy: default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:;
  style-src 'self' 'unsafe-inline' blob: data:; img-src 'self' blob: data:; media-src 'self' blob: data:;
  font-src 'self' blob: data:; connect-src 'self' blob: data:; worker-src 'self' blob:; frame-src 'self' blob:;
  object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'self' PLAYER
Connection-Allowlist: (response-origin)
Permissions-Policy: camera=(), microphone=(), geolocation=(), display-capture=(), midi=(), usb=(), serial=(), hid=(),
  bluetooth=(), payment=(), publickey-credentials-get=(), publickey-credentials-create=(), clipboard-read=()
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Origin-Agent-Cluster: ?1
Cross-Origin-Resource-Policy: same-origin

sandbox="allow-scripts allow-same-origin allow-pointer-lock"
```

## The player protects itself

**SEC-7** (player) Whatever runs at a work's origin before the work does is part of the player. The player MUST NOT load
it from a place that a work can write to.

A cache at that origin is such a place: a work can change the page that starts the next one.

**SEC-8** (player) The player's own pages MUST NOT have secrets, sign-ins or progress at an origin where works run, or
in cookies that such an origin gets.

**SEC-9** (player) A work MUST NOT get `mimetype`, `ayr.json`, or anything in `source/` or `META-INF/`. The player
passes on what a work needs to know. Addresses that begin with `/__ayr/` are the player's own.

**SEC-10** (work) A work MUST NOT ask for an address that begins with `/__ayr/`.

**SEC-11** (player) The type of an answer MUST be the `type` in the contents list, and the browser MUST be told not to
guess another one. A file with the type `application/pdf` MUST be answered as `application/octet-stream`.

The PDF viewer of some browsers doesn't follow the policy of the page around it.

## What a file says

**SEC-12** (reader) The title, the makers, the audience, the notes and the license are what somebody wrote into the
file. A reader MUST NOT show them as checked.

**SEC-13** (reader) Texts of a file are plain text. A reader MUST NOT read them as HTML, Markdown or a command, and
SHOULD keep the direction of one text from changing the text around it.

**SEC-14** (reader) A reader MUST open a `homepage` or an `origin` only when a person asks for it, and only as an
address that begins with `http://` or `https://`.

**SEC-15** (reader) A reader MUST check the size of a picture in pixels before it unpacks it, when it shows the picture
outside of the work.

**SEC-16** (reader) A signature or a proof of origin MUST NOT loosen any rule of this chapter.
