#!/usr/bin/env bash
# What CI and a release run: the checks, and the archives of the packages with a list of their hashes in artifacts/.
# With `browser`, the tests that play works in a real Chromium instead: the one in CHROME, or that of the Playwright image. They
# also export games from the Godot in GODOT, or from one that they fetch, which runs on Linux.
set -euo pipefail
cd "$(dirname "$0")"/..
npm ci --ignore-scripts --no-audit --no-fund
case "${1:-checks}" in
  checks)
    SOURCE_REVISION="${SOURCE_REVISION:-$(git rev-parse HEAD)}"
    npm audit --omit=dev --audit-level=high
    npm test
    node tools/release.mjs --revision "$SOURCE_REVISION" --build "${BUILD_ID:-local}" ${TAG_NAME:+--tag "$TAG_NAME"}
    ;;
  browser)
    CHROME=${CHROME:-$(find /ms-playwright -path '*/chromium-*/chrome-linux*/chrome' | head -1)}
    [[ -x "$CHROME" ]] || { echo "set CHROME to the path of Chromium" >&2; exit 1; }
    GODOT=${GODOT:-$(node tools/godot.mjs)}
    export CHROME GODOT
    npm run build
    # Each file opens several pages at once. With more files side by side, works wait for the machine and not for a person. The
    # page of the player comes alone at the end, because it can't be quick while the machine draws games.
    page='^packages/player/tests/(collection|hostile|site)\.'
    printf '%s\n' packages/*/tests/*.test.mjs eval/*.test.mjs | grep -vE "$page" | xargs node --test --test-concurrency=3
    printf '%s\n' packages/player/tests/*.test.mjs | grep -E "$page" | xargs node --test --test-concurrency=1
    ;;
  *) echo "usage: tools/verify.sh [checks|browser]" >&2; exit 2 ;;
esac
