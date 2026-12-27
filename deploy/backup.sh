#!/usr/bin/env bash
# Runs on the server every night (cat-backup.timer). Keeps 30 checked copies of all circuits.
set -euo pipefail
SRC=$HOME/cat-circuits DEST=$HOME/cat-backups; mkdir -p "$DEST"; chmod 700 "$DEST"
f=$DEST/circuits-$(date +%F).tar.gz
want=$(find "$SRC" -mindepth 2 -maxdepth 2 -name job.json | wc -l)
# tar answers 1 when a file changed while it was read. The count below decides.
tar -czf "$f.new" -C "$HOME" cat-circuits || [ $? = 1 ]
have=$(tar -tzf "$f.new" | grep -cE '^cat-circuits/[^/]+/job\.json$' || true)
[ "$have" -ge "$want" ] || { echo "backup has $have of $want circuits"; exit 1; }
mv "$f.new" "$f"; ls -1 "$DEST"/circuits-*.tar.gz | head -n -30 | xargs -r rm --
echo "$have circuits, $(du -h "$f" | cut -f1)"
