#!/usr/bin/env bash
# render-all.sh — Generate one-variable test matrix CSV, validate props, and render MP4s across aspects.
set -euo pipefail
cd "$(dirname "$0")"

node make-matrix.js > variants.csv
ASPECTS=("9x16" "4x5" "1x1" "16x9")

mkdir -p out
for ar in "${ASPECTS[@]}"; do
  node csv-to-props.js variants.csv "props/$ar" "$ar"
  for f in "props/$ar"/*.json; do
    id=$(basename "$f" .json)
    npx remotion render AdTemplate "out/${id}_${ar}.mp4" \
      --props="$f" --concurrency=4 --log=error
  done
done

echo "Done. $(ls -1 out/*.mp4 | wc -l | tr -d ' ') ad variants rendered in ./out"
