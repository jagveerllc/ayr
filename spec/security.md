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
| copies the ID of a known work | its progress | ID-3, ID-8, ID-9, ID-13 |
| writes a work that sends data away | what a person types or does | SEC-3, SEC-4, SEC-18 to SEC-20 |
| writes a work that changes the player | everything the next work does | SEC-1, SEC-2, SEC-7, SEC-8 |
| imitates a page to sign in | a password | SEC-22 |
| puts code or tricks into a title | the page that shows it | SEC-13, SEC-14 |

## An origin of its own

**SEC-1** (player) A work MUST run at an origin (scheme, host and port) that isn't the player's. The player MUST NOT run
anything else there at the same time: no file with another [fingerprint](identity.md#what-identifies-a-file), whatever
its ID, and no preview beside the whole work.

**SEC-17** (player) A page of a player SHOULD NOT run two different files at once. They could find each other through
`window.parent.frames`.

**SEC-2** (player) Before an origin is used for another file or for a preview, the player MUST be sure that nothing of
the last work runs there any more, and MUST remove everything that it could leave there: `localStorage`,
`sessionStorage`, IndexedDB, caches, storage buckets, the private file system, service workers, and the cookies that the
player can see. When the player keeps a service worker of its own there, that goes for everything that the browser keeps
with it too: the header of its navigation preload, subscriptions to cookies and background fetches. The next work MUST
get a new frame, because the name of a window stays.

A script can't always name what it has to remove. The header `Clear-Site-Data: "storage"` of a server at that origin
removes it without a name, but not everything in every browser, and only over HTTPS. When only a request with the method
`DELETE` gets it, no other website can have it sent. When something is still there after that, the origin isn't for
another file.

A shared worker can go on for minutes after its page is gone, and write into what was just emptied. So
[SEC-6](#what-a-work-cant-do) doesn't allow any. A player with an address for each file, such as one made from its
fingerprint, needs none of this. What works can still leave for each other then is a cookie on a domain that they share,
which is what [SEC-22](#the-player-protects-itself) is about. A player that has to start without a network has a fixed
number of addresses and uses them again.

## No network

**SEC-3** (player) A work MUST NOT reach anything but its own origin and its player. A player MUST block every way out
that its browser lets it block: requests of all kinds, WebSocket, WebRTC, WebTransport, name lookups and connections
ahead of time, and leaving for another address. Its own page MUST limit the addresses of the work's frame to the origin
of the work (`frame-src`).

**SEC-4** (player) When the browser can't block all of them, the player MUST say so where a person can see it, and MUST
NOT promise that the work has no network.

In December 2026, only browsers based on Chromium 152 or later can block all of them, with the header
`Connection-Allowlist`. In Firefox, `X-DNS-Prefetch-Control: off` stops the name lookups, and WebRTC stays open. In
Safari, WebRTC and `<link rel="preconnect">` stay open. So in these two a work can still send something to another
computer.

**SEC-5** (work) A work MUST NOT need the network, and MUST NOT try to reach it.

**SEC-18** (player) A page of another website MUST NOT be reachable from a work: not as the opener of the player's page
(`Cross-Origin-Opener-Policy: same-origin` on the player's page), and not as a page around it. A player that lets other
websites put it into a frame MUST NOT give a work progress or `person` there, and MUST treat it as SEC-4 says.

Such a page has a network, and `window.top` leads to it.

## What a work can't do

**SEC-6** (player) A player MUST keep a work from all of the following as far as its browser lets it, whether the work
asks the person or not:

- opening windows, also a small one that stays on top (picture in picture), dialogs of the browser and downloads, sending forms, changing the page around it, and going back in the history beyond that page
- camera, microphone, location, screen recording, MIDI, USB, serial, HID and Bluetooth devices, payments, sign-in keys, and reading the clipboard
- code made from text (`eval`, `new Function`), except WebAssembly
- service workers, shared workers, and workers from `blob:` and `data:` addresses
- plug-ins, `<object>` and `<embed>`, and pages of other origins in a frame
- whatever else a browser asks a person to permit, but for the features of [RUN-13](playing.md#features)

**SEC-26** (player) A `<form>` of a work MUST have its `submit` event when the person sends it, and one with
`method="dialog"` MUST close its dialog, although no form is ever sent.

That is what `allow-forms` in the `sandbox` below is for. `form-action 'none'` keeps back what the work's script doesn't
stop itself.

Inline scripts and styles are allowed, and so are workers from the work's own files, and `blob:` and `data:` addresses
for pictures, sound and fonts. Some things stay possible, each only after a click or a key: the person can choose a file
for the work in the browser's own dialog, and in some browsers a colour from the screen. The work can put something on
the clipboard, and let a phone vibrate. The policy below also lets scripts and styles come from `blob:` addresses, and
pages of the work stand in frames. A work can't count on either, because a player may be stricter there.

In December 2026, Firefox and Safari let a frame go back in the history of the whole tab, so a work can leave the
player's page there. No header stops that. When the player's page is the first one in its tab, or only pages of the
player come before it, a work can't get to a stranger's page in this way. One entry of the player's own isn't enough,
because a work can skip it.

**SEC-25** (work) A work MUST NOT need anything that SEC-6 closes, and SHOULD NOT try it.

A library that looks whether the browser has something, and goes on without it, does no harm.

**SEC-24** (work) A work MUST NOT go back in the browser's history beyond its own first page.

`history.back()` on that page leaves the player in some browsers.

**SEC-19** (player) Every answer at a work's origin MUST carry the policy that does this, also an error, a missing file
and what is under `/__ayr/`.

A work can put a missing address into a frame. If the page that comes back has no policy, its `fetch` is free, and the
work can use it.

**SEC-20** (player) A player MUST NOT answer with a page of a work outside the frame that it made for it, as far as the
browser says where a page opens (`Sec-Fetch-Dest: document`). The policy MUST have the limits of the `sandbox` too.

Without that, a link from any website could open the page of a work by itself, with windows and downloads. A browser
compares `frame-ancestors` with every page around the work. So a player that other websites may put into a frame names
these websites there too, and only one that lets every website do so leaves it open for all.

For a player in a browser, these headers of every answer at a work's origin and this frame do most of it. `PLAYER` is
the player's origin. Not every browser knows `Permissions-Policy`. So the attribute `allow` names only features of
[RUN-13](playing.md#features), and closes the one that a frame has without being asked:

```text
Content-Security-Policy: default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:;
  style-src 'self' 'unsafe-inline' blob: data:; img-src 'self' blob: data:; media-src 'self' blob: data:;
  font-src 'self' blob: data:; connect-src 'self' blob: data:; worker-src 'self'; frame-src 'self' blob:;
  object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'self' PLAYER;
  sandbox allow-scripts allow-same-origin allow-forms allow-pointer-lock
Connection-Allowlist: (response-origin)
X-DNS-Prefetch-Control: off
Permissions-Policy: camera=(), microphone=(), geolocation=(), display-capture=(), midi=(), usb=(), serial=(), hid=(),
  bluetooth=(), payment=(), publickey-credentials-get=(), publickey-credentials-create=(), clipboard-read=(),
  picture-in-picture=()
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Origin-Agent-Cluster: ?1
Cross-Origin-Resource-Policy: same-origin

<iframe sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock"
  allow="fullscreen; gamepad; autoplay; picture-in-picture 'none'" …>
```

`worker-src` stops shared workers from `blob:` addresses. It doesn't stop those from a file of the work, or service
workers. For these the player refuses the request (`Sec-Fetch-Dest: sharedworker` and `serviceworker`, or
`Service-Worker: script`).

**SEC-21** (player) A player in a browser MUST send `Origin-Agent-Cluster: ?1` with every answer at a work's origin, so
that the browser can run the work apart from the player's own page.

Otherwise a work that counts without end also stops the button to leave it.

## The player protects itself

**SEC-7** (player) Whatever runs at a work's origin before the work does is part of the player. The player MUST NOT load
it from a place that a work can write to. The same goes for the file itself and for the note of which file is there: at
each start the player MUST bring both from a place of its own, or check them again.

A cache at that origin is such a place: a work can change the page that starts the next one.

**SEC-8** (player) The player's own pages MUST NOT have secrets, sign-ins or progress at an origin where works run, or
in cookies that such an origin gets. A server MUST NOT trust a cookie that a work can set.

**SEC-22** (player) Works SHOULD have a registrable domain of their own, on which nobody signs in, and SHOULD NOT find
cookies there that another work left.

A work can set cookies for the whole domain, so many that a server refuses the next request, and hide them from the page
that clears up. Programs that fill in passwords often go by the domain, and would offer one to a work that looks like
the sign-in page. Works on subdomains of one domain can also leave cookies there for each other. Two works that belong
together could recognize the same browser in this way. A player prevents it when it removes these cookies before each
start, or when the domain is on the [Public Suffix List](https://publicsuffix.org), because browsers then take no
cookies for it. A script can't remove a cookie that it can't see. The header `Clear-Site-Data: "cookies"` of a server
can, and only over HTTPS. Firefox then removes only the cookies of the host that answers. Those of the whole domain
belong to the domain itself, so a player asks its own host and that of the work.

**SEC-9** (player) A work MUST NOT get `mimetype`, `ayr.json`, or anything in `source/` or `META-INF/`. The player
passes on what a work needs to know. Addresses that begin with `/__ayr/` are the player's own.

**SEC-10** (work) A work MUST NOT ask for an address that begins with `/__ayr/`.

**SEC-11** (player) The type of an answer MUST be the `type` in the contents list, and the browser MUST be told not to
guess another one. A file with the type `application/pdf` or `text/pdf` MUST be answered as `application/octet-stream`.
A player MAY refuse to open a file in a frame when it isn't a page.

The PDF viewer of some browsers doesn't follow the policy of the page around it. And Chromium 153 crashed when a frame
got a file that it would only save, together with `Connection-Allowlist`. Chromium 159 doesn't.

## What a file says

**SEC-12** (reader) The title, the makers, the audience, the notes and the license are what somebody wrote into the
file. A reader MUST NOT show them as checked.

**SEC-13** (reader) Texts of a file are plain text. A reader MUST NOT read them as HTML, Markdown or a command. It MUST
keep the direction of one text from changing the text around it (`<bdi>`), and MUST cut what grows out of its place,
such as a letter with a hundred accents.

**SEC-14** (reader) A reader MUST open a `homepage` or an `origin` only when a person asks for it, and only as an
address that begins with `http://` or `https://`.

**SEC-15** (reader) A reader that shows a picture outside of the work MUST read it only as the PNG, JPEG or WebP that
its first bytes say, and MUST check its size in pixels before it unpacks it.

**SEC-16** (reader) A signature or a proof of origin MUST NOT loosen any rule of this chapter.

## What a tool looks for

**SEC-23** (tool) A tool that packs files SHOULD look for what nobody wants to give away, in the files that play and in
the source: passwords and keys, settings such as `.env`, and source maps. In pictures, sounds, films and drawings it
SHOULD also look for a place, the name of a person, the serial number of a device and the path of a home folder. It
tells the person what it found, and in which file, before it writes the work. It MUST NOT take such a detail out of a
file unless the person asks for it.

Whoever has the file can read all of it. Most people don't know what is there: a phone writes the place into every
photo, a camera its number, and a drawing program the folder of the file, which often has somebody's name. Nothing of it
shows when the work plays. But a photographer can want their name in the picture, so the tool tells and the person
decides. A name that `ayr.json` gives as a creator isn't hidden, and how a picture lies, its colours and how it was made
are nobody's secret.

A picture that a tool makes anew, such as a smaller one or the texture of a game, is another file. It has only what the
tool puts into it.
