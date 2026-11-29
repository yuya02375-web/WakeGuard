#!/usr/bin/env bash
set -euo pipefail

# CDC public domain demonstration. Keep only the side-view lowering phase and
# replay it in both directions to produce a repeatable complete repetition.
# This front camera emulator crops the source from the left. Fit the entire
# person inside that part of the source image before handing the clip to it.
# https://commons.wikimedia.org/wiki/File:Muscle_Strengthening_at_Home_-_Push-ups.webm
folder=$(mktemp -d)
trap 'rm -rf "$folder"' EXIT
source_video="$folder/pushup.webm"
cycle_video="$folder/cycle.mp4"
curl --fail --location --retry 3 --user-agent 'RepLiftCameraTest/1.0' --output "$source_video" \
  'https://upload.wikimedia.org/wikipedia/commons/1/18/Muscle_Strengthening_at_Home_-_Push-ups.webm'
echo "829b88e24298123845dc024ac4cc03904d669fc91043463ea387a61316d10a4e  $source_video" | sha256sum --check
ffmpeg -hide_banner -loglevel error -y -ss 66.8 -t 3.2 -i "$source_video" -an \
  -filter_complex '[0:v]fps=20,crop=320:180:0:40,pad=640:480:24:136,setsar=1,split[down][reverse];[reverse]reverse[up];[down][up]concat=n=2:v=1:a=0[out]' \
  -map '[out]' -c:v libx264 -pix_fmt yuv420p -crf 26 -movflags +faststart "$cycle_video"
ffmpeg -hide_banner -loglevel error -y -stream_loop 11 -i "$cycle_video" \
  -an -c:v copy -movflags +faststart camera-fixture.mp4
