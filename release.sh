#!/usr/bin/env bash
# Package a module release: bump version + download URL, syntax-check every script, zip, verify.
# Usage: ./release.sh <module-dir> <new-version>
# Output: <module-dir>/../dist/<id>-<version>/{module.json,module.zip}
set -euo pipefail
DIR=$(cd "$1" && pwd); VER="$2"
cd "$DIR"
ID=$(node -p "JSON.parse(require('fs').readFileSync('module.json','utf8')).id")
VER="$VER" node <<'JS'
const fs=require('fs'), v=process.env.VER;
const m=JSON.parse(fs.readFileSync('module.json','utf8'));
m.version=v;
m.download=m.download.replace(/\/releases\/download\/[^/]+\//, `/releases/download/${v}/`);
if(!m.manifest.endsWith('/releases/latest/download/module.json')) throw new Error('manifest URL must point to releases/latest');
fs.writeFileSync('module.json', JSON.stringify(m,null,2)+'\n');
console.log('module.json ->', m.version, m.download);
JS
for f in $(node -p "(JSON.parse(require('fs').readFileSync('module.json','utf8')).esmodules||[]).join(' ')") $(find scripts -name '*.js' -o -name '*.mjs' 2>/dev/null); do
  cp "$f" /tmp/_chk.mjs && node --check /tmp/_chk.mjs || { echo "SYNTAX ERROR in $f"; exit 1; }
done
for j in $(find lang -name '*.json' 2>/dev/null); do node -e "JSON.parse(require('fs').readFileSync('$j','utf8'))" || { echo "BAD JSON $j"; exit 1; }; done
OUT="$DIR/../dist/$ID-$VER"; mkdir -p "$OUT"; rm -f "$OUT/module.zip"
INCL=$(ls -d module.json README.md scripts styles lang fonts assets templates packs data 2>/dev/null | tr '\n' ' ' || true)
if command -v zip >/dev/null 2>&1; then
  zip -qr "$OUT/module.zip" $INCL -x '*/tests/*' '*/.DS_Store'
else
  # Windows: no zip command, use the tar.exe shipped with Windows (writes standard zip files)
  "$(cygpath -u "$SYSTEMROOT")/System32/tar.exe" -a -cf "$(cygpath -w "$OUT/module.zip")" --exclude='*/tests/*' --exclude='*/.DS_Store' $INCL
fi
cp module.json "$OUT/"
unzip -p "$OUT/module.zip" module.json | grep -q "\"version\": \"$VER\"" || { echo "zip has wrong version"; exit 1; }
echo "OK -> $OUT"; unzip -l "$OUT/module.zip" | tail -1
