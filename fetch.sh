#!/usr/bin/env bash
# Fetch the latest released source of a Twilight Sword module (the release zip is the source of truth).
# Usage: ./fetch.sh <module-id> [dest-dir]     e.g. ./fetch.sh twilight-sword-hud ~/work
set -euo pipefail
ID="$1"; DEST="${2:-$HOME/work}/$ID"
mkdir -p "$DEST"; cd "$DEST"
curl -sfL -o /tmp/$ID.zip "https://github.com/FGiorgi/$ID/releases/latest/download/module.zip" || { echo "download failed for $ID"; exit 1; }
unzip -oq /tmp/$ID.zip
echo "$ID $(node -p "JSON.parse(require('fs').readFileSync('module.json','utf8')).version") -> $DEST"
