#!/bin/sh
# Run from the project root. Each job writes only into its own run directory.
set -eu
PYTHON=${PYTHON:-python3}
if [ "$#" -eq 0 ]; then set -- 6217 6218 6219; fi
for seed in "$@"; do
  case "$seed" in
    6217|6218|6219) ;;
    *) echo 'Supply one or more planned seeds (6217 6218 6219).' >&2; exit 2 ;;
  esac
  for variant in refit covers; do
    folder="runs/pairs/$seed-$variant"
    extra=""
    if [ "$variant" = covers ]; then extra="--covers"; fi
    "$PYTHON" -u -m training.matte --target "$folder" --seed "$seed" $extra
    "$PYTHON" -m training.export_matte "$folder"
  done
done
