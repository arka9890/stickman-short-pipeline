#!/bin/bash
# Teal-horror color grade — stickman-short-pipeline default (see SKILL.md
# "Color grade — teal horror"). Provenance: analysed from the "You Can't Leave"
# trailer (TikTok @film_peace_x 7695516602267192589); calibrated on the
# sejarah-yang-hilang project (Revision 4).
#
# Usage (after Concat export, BEFORE mastering; keep a pre-grade backup):
#   cp out/<name>.mp4 out/<name>_pre-grade.mp4
#   bash scripts/grade-warna-teal.sh out/<name>_pre-grade.mp4 out/<name>.mp4
#   node scripts/master-final.mjs
#
# Targets on sampled frames: shadow RGB ~(1,18,28) (B-R +20..+30), absolute
# chroma ~0.15, dark-pixel share up ~15 points vs raw (NOT the trailer's 75% —
# illustrated stills must stay readable), warm practicals (sun/lanterns) stay warm.
# Audio is stream-copied untouched; mastering still re-measures loudness.
set -euo pipefail
SRC="${1:-}"
DST="${2:-}"
if [ -z "$SRC" ] || [ -z "$DST" ]; then
  echo "usage: bash scripts/grade-warna-teal.sh <rawExport.mp4> <gradedExport.mp4>" >&2
  exit 2
fi
VF="eq=contrast=1.08:brightness=-0.030:saturation=0.78:gamma=0.99,curves=r='0/0 0.30/0.26 0.55/0.52 0.80/0.79 1/0.98':g='0/0.008 0.30/0.28 0.55/0.55 0.80/0.80 1/0.99':b='0/0.018 0.30/0.305 0.55/0.58 0.80/0.82 1/1.0',colorbalance=rs=-0.10:gs=0.04:bs=0.08:rm=-0.02:gm=0.01:bm=0.03:rh=0.05:bh=-0.04"
TMP="${DST}.grade-tmp.mp4"
ffmpeg -y -v error -i "$SRC" -vf "$VF" -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p -c:a copy "$TMP"
mv "$TMP" "$DST"
echo "graded (teal horror): $SRC -> $DST"
