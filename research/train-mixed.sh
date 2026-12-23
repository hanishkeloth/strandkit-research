#!/bin/sh
set -eu
PYTHON=${PYTHON:-python3}
if [ "$#" -eq 0 ]; then set -- 6217 6218 6219; fi
for seed in "$@"; do
 case "$seed" in
  6217|6218|6219) ;;
  *) echo 'Supply a study seed.' >&2; exit 2 ;;
 esac
 folder="runs/pairs/$seed-mixed"
 "$PYTHON" -u -m training.matte --target "$folder" --seed "$seed" --covers --textured
 "$PYTHON" -m training.export_matte "$folder"
done
