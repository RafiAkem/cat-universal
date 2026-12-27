#!/usr/bin/env bash
# Runs on the server every minute (cat-deploy.timer). Fetches the newest build from GitHub, tries it beside the running
# one, and only then swaps. When the new one does not answer after the swap, the old one is put back.
# The installed copy is /usr/local/bin/cat-deploy. Changes here need a manual install.
set -euo pipefail
REPO=https://github.com/RafiAkem/cat-universal/releases
LIVE=$HOME/cat-universal NEXT=$HOME/cat-universal-next PREV=$HOME/cat-universal-prev W=$HOME/cat-deploy PORT=3012 TRY=3013
VERSION=/var/lib/cat-deploy/version # public at /version, so GitHub can see the result
mkdir -p "$W"; exec 9> "$W/lock"; flock -n 9 || exit 0
curl -fsSL -m 20 --retry 2 "$REPO/latest/download/manifest.json" -o "$W/manifest.json" || exit 0
get() { jq -er ".$1 | select(test(\"^[0-9a-f]+$\"))" "$W/manifest.json"; }
sha=$(get sha); deps=$(get deps); app=$(get appSha256); depsum=$(get depsSha256)
[ "$sha" != "$(cat "$W/done" 2>/dev/null)" ] || exit 0

pid=
say() { echo "$(date -Is) $*"; }
finish() { echo "$sha" > "$W/done"; echo "$sha $1 $(date -Is)" > "$VERSION"; }
refuse() { say "REFUSED $sha: $*"; finish "failed ($*)"; exit 1; }
trap '[ -z "$pid" ] || kill -9 "$pid" 2>/dev/null || true' EXIT
answers() { for _ in $(seq 20); do [ "$(curl -s -m 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$1/buat")" = 200 ] && curl -fs -m 5 "http://127.0.0.1:$1/api/circuit" | jq -e 'has("circuits")' >/dev/null && return 0; sleep 1; done; return 1; }
busy() { curl -s -m 5 "http://127.0.0.1:$PORT/api/circuit" | jq -e 'any(.circuits[]?; .busy)' >/dev/null 2>&1; }
fetch() { curl -fsSL --retry 3 -m 900 "$1" -o "$2" && echo "$3  $2" | sha256sum -c --quiet; }

busy && exit 0 # someone is making a circuit, so look again in a minute
say "new build $sha"
# A failed download is not the build's fault, so it is tried again in the next minute
rm -rf "$NEXT"; mkdir "$NEXT"
if [ "$(cat "$LIVE/.deps" 2>/dev/null)" = "$deps" ]; then
  mkdir -p "$NEXT/engine" "$NEXT/hardware"
  cp -al "$LIVE/node_modules" "$NEXT/"; cp -al "$LIVE/engine/node_modules" "$NEXT/engine/"; cp -al "$LIVE/hardware/ngspice.mjs" "$NEXT/hardware/"
else
  say "packages changed, fetching $deps"
  fetch "$REPO/download/deps-$deps/deps.tar.gz" "$W/deps.tar.gz" "$depsum" || { say 'download failed, trying again later'; exit 1; }
  tar -xzf "$W/deps.tar.gz" -C "$NEXT"; rm -f "$W/deps.tar.gz"
fi
fetch "$REPO/latest/download/app.tar.gz" "$W/app.tar.gz" "$app" || { say 'download failed, trying again later'; exit 1; }
tar -xzf "$W/app.tar.gz" -C "$NEXT"; echo "$deps" > "$NEXT/.deps"; install -m 600 "$LIVE/.env.local" "$NEXT/.env.local"

# Try it: the simulator, the board maker and the site itself, without touching the running one or its data
cd "$NEXT"; mkdir -p "$W/try"
jq -c .button eval/circuits.json > "$W/try/in.json"
timeout 60 node engine/sim.mjs < "$W/try/in.json" 2>/dev/null | tail -1 | jq -e '.checks | length > 0 and all(.pass)' >/dev/null || refuse 'simulator'
timeout 180 node engine/build.mjs "$W/try" < "$W/try/in.json" 2>/dev/null | tail -1 | jq -e '.board.w > 0' >/dev/null || refuse 'board maker'
CIRCUIT_DATA_DIR="$W/try/data" node node_modules/next/dist/bin/next start -H 127.0.0.1 -p $TRY > "$W/try.log" 2>&1 9>&- & pid=$!
answers $TRY || refuse 'does not start'
kill -9 "$pid"; pid=; rm -rf "$W/try"

if busy; then say 'someone is making a circuit, trying again in a minute'; exit 0; fi
cd "$HOME"; rm -rf "$PREV"; mv "$LIVE" "$PREV"; mv "$NEXT" "$LIVE"
pm2 restart cat-universal > /dev/null 9>&- || true
if answers $PORT; then finish ok; say "live $sha"; exit 0; fi
say 'no answer, going back'
mv "$LIVE" "$NEXT"; mv "$PREV" "$LIVE"; pm2 restart cat-universal > /dev/null 9>&- || true
answers $PORT && refuse 'no answer after the swap, old version restored' || refuse 'no answer after the swap, and the old version does not answer either'
