#!/usr/bin/env bash
# The app for the desktop, on macOS, Windows and Linux, each for itself:
#   build     the player and the app, from what the lock files say
#   prepare   only what `package` needs, when apps/desktop/dist comes from elsewhere
#   package   what people install, in apps/desktop/artifacts. Signed, when the keys are there (apps/desktop/packaging.mjs)
#   test      its own tests, and those of the player in it
#   install   installs what `package` made and opens a file with it. For a machine that nobody needs any more
set -euo pipefail
cd "$(dirname "$0")"/..

with_screen() { if [[ "$(uname)" == Linux ]]; then xvfb-run -a "$@"; else "$@"; fi; }

case "${1:-}" in
  build)
    npm ci --ignore-scripts --no-audit --no-fund
    npm run build -w packages/sdk -w packages/file -w packages/player
    cd apps/desktop
    npm ci --ignore-scripts --no-audit --no-fund
    node node_modules/electron/install.js
    npm run build
    ;;
  prepare) (cd apps/desktop && npm ci --ignore-scripts --no-audit --no-fund) ;;
  package)
    cd apps/desktop
    npx --no-install electron-builder --config packaging.mjs --publish never
    ;;
  test)
    export BROWSER=desktop
    # One after the other: each opens several apps at once.
    with_screen node --test --test-concurrency=1 --test-timeout=900000 apps/desktop/tests/*.test.mjs \
      packages/player/tests/{collection,hostile,site}.test.mjs
    ;;
  install) with_screen node apps/desktop/tests/installed.mjs ;;
  *) echo "usage: tools/desktop.sh build|prepare|package|test|install" >&2; exit 2 ;;
esac
