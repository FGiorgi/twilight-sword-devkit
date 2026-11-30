#!/usr/bin/env bash
# Package a module release: bump version + download URL, syntax-check every script, zip, verify.
# Usage: ./release.sh <module-dir> <new-version>
# Output: <module-dir>/../dist/<id>-<version>/{module.json,module.zip}
set -euo pipefail
DIR=$(cd "$1" && pwd); VER="$2"
cd "$DIR"
ID=$(python3 -c "import json;print(json.load(open('module.json'))['id'])")
python3 - "$VER" <<'PY'
import json,sys,re
v=sys.argv[1]; m=json.load(open('module.json'))
m['version']=v
m['download']=re.sub(r'/releases/download/[^/]+/', f'/releases/download/{v}/', m['download'])
assert m['manifest'].endswith('/releases/latest/download/module.json'), 'manifest URL must point to releases/latest'
json.dump(m,open('module.json','w'),indent=2,ensure_ascii=False); open('module.json','a').write('\n')
print('module.json ->', m['version'], m['download'])
PY
for f in $(python3 -c "import json;print(' '.join(json.load(open('module.json')).get('esmodules',[])))") $(find scripts -name '*.js' -o -name '*.mjs' 2>/dev/null); do
  cp "$f" /tmp/_chk.mjs && node --check /tmp/_chk.mjs || { echo "SYNTAX ERROR in $f"; exit 1; }
done
for j in $(find lang -name '*.json' 2>/dev/null); do python3 -c "import json;json.load(open('$j'))" || { echo "BAD JSON $j"; exit 1; }; done
OUT="$DIR/../dist/$ID-$VER"; mkdir -p "$OUT"; rm -f "$OUT/module.zip"
INCL=$(ls -d module.json README.md scripts styles lang fonts assets templates packs data 2>/dev/null | tr '\n' ' ' || true)
zip -qr "$OUT/module.zip" $INCL -x '*/tests/*' '*/.DS_Store'
cp module.json "$OUT/"
unzip -p "$OUT/module.zip" module.json | grep -q "\"version\": \"$VER\"" || { echo "zip has wrong version"; exit 1; }
echo "OK -> $OUT"; unzip -l "$OUT/module.zip" | tail -1
