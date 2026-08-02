#!/usr/bin/env bash
set -euo pipefail

if [ ! -f dist/release-manifest.json ]; then
  echo "Falta dist/release-manifest.json; ejecuta npm run build primero." >&2
  exit 1
fi

evidence_directory="$(mktemp -d /tmp/cobraclaro-reproducible-build.XXXXXX)"
cleanup() {
  rm -r "$evidence_directory"
}
trap cleanup EXIT

cp dist/release-manifest.json "$evidence_directory/first-release-manifest.json"
cp dist/release-manifest.sha256 "$evidence_directory/first-release-manifest.sha256"

npm run build

cmp "$evidence_directory/first-release-manifest.json" dist/release-manifest.json
cmp "$evidence_directory/first-release-manifest.sha256" dist/release-manifest.sha256

echo '{"status":"passed","reproducible":true}'
