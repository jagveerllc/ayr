---
title: Media type
description: "The entry of application/vnd.ayrport.ayr+zip for IANA's register of media types, and how systems recognize .ayr files."
---

The media type isn't registered yet. This is the text that will be sent to IANA, in the form of [RFC
6838](https://www.rfc-editor.org/rfc/rfc6838), once the format has proved itself with real works and before version 1.0.

| Field | Entry |
| --- | --- |
| Type name | application |
| Subtype name | vnd.ayrport.ayr+zip |
| Required parameters | None |
| Optional parameters | None |
| Encoding considerations | Binary |
| Security considerations | The file has active content: HTML, JavaScript and WebAssembly. A program must run it only as [Security](security.md) describes: at an origin of its own, without network, without access to the device or to other content. The file is a ZIP and can be made to unpack to a large size: [Container](container.md) has the limits and the checks. The contents list has a SHA-256 of every file, which protects against damage and, without a signature, not against somebody who replaces the list too. The format has no encryption and holds nothing about the person who uses it |
| Interoperability considerations | A file has exactly one valid reading, and programs refuse any other. `format` in the contents list has the version |
| Published specification | [The specification of the Ayrport format](https://github.com/jagveerllc/ayr/tree/main/spec) |
| Applications that use this media type | Players, editors, game engines and websites for interactive works |
| Fragment identifier considerations | None are defined. The considerations of `+zip` in [RFC 6839](https://www.rfc-editor.org/rfc/rfc6839) apply |
| Deprecated alias names | None |
| Magic numbers | The bytes 50 4B 03 04 at the start, the ASCII text `mimetype` at byte 30 and `application/vnd.ayrport.ayr+zip` at byte 38 |
| File extension | .ayr |
| Macintosh file type code | None. The uniform type identifier is `org.ayrport.ayr`, which conforms to `public.data` and `public.content` |
| Contact | Jagveer Technologies LLC, info@jagveer.com |
| Intended usage | Common |
| Restrictions on usage | None |
| Author and change controller | Jagveer Technologies LLC |

A server sends `.ayr` files with this type. It sends them with `X-Content-Type-Options: nosniff`, and answers requests
for ranges, so that a player can read a large file in parts.
