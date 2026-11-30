#!/bin/bash
# CPU-fast FFmpeg encode helper for this 16-vCPU host (no usable GPU).
# Usage: ./fast-encode.sh input.mp4 output.mp4
set -euo pipefail
IN="$1"; OUT="$2"
ffmpeg -y -i "$IN" \
  -c:v libx264 -preset veryfast -threads 16 -crf 20 -pix_fmt yuv420p \
  -c:a aac -b:a 192k -movflags +faststart "$OUT"
printf 'Wrote %s\n' "$OUT"
