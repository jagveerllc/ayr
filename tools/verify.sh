#!/usr/bin/env bash
# What CI and a release run: the checks, and the archives of the packages with a list of their hashes in artifacts/.
set -euo pipefail
cd "$(dirname "$0")"/..
SOURCE_REVISION="${SOURCE_REVISION:-$(git rev-parse HEAD)}"
npm ci --ignore-scripts --no-audit --no-fund
npm audit --omit=dev --audit-level=high
npm test
node tools/release.mjs --revision "$SOURCE_REVISION" --build "${BUILD_ID:-local}" ${TAG_NAME:+--tag "$TAG_NAME"}
