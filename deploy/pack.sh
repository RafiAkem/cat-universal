#!/usr/bin/env bash
# Packs a finished build into <dir>: app.tar.gz, deps.tar.gz (packages and simulator) and manifest.json.
set -euo pipefail
cd "$(dirname "$0")/.."; out=$1; mkdir -p "$out"
sha=$(git rev-parse HEAD)
deps=$(cat package-lock.json engine/package-lock.json deploy/ngspice.sha256 <(node -p process.version) | sha256sum | cut -c1-16)
tar -czf "$out/app.tar.gz" --exclude=.next/cache --exclude=.next/dev --exclude=engine/node_modules \
  .next public lib engine package.json package-lock.json next.config.mjs scripts/sim-core.mjs scripts/sim-one.mjs hardware/universal.cir deploy eval/circuits.json
npm prune --omit=dev --no-audit --no-fund
tar -czf "$out/deps.tar.gz" node_modules engine/node_modules hardware/ngspice.mjs
jq -n --arg sha "$sha" --arg deps "$deps" --arg app "$(sha256sum "$out/app.tar.gz" | cut -d' ' -f1)" '{sha:$sha,deps:$deps,appSha256:$app}' > "$out/manifest.json"
ls -la "$out"; cat "$out/manifest.json"
[ -z "${GITHUB_OUTPUT:-}" ] || echo "deps=$deps" >> "$GITHUB_OUTPUT"
