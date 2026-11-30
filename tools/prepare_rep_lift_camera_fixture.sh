#!/usr/bin/env bash
set -euo pipefail

# CDC public domain demonstration. A still opening pose gives the counter time
# to arm before each clip. Keep the whole person visible in the emulator crop.
# https://commons.wikimedia.org/wiki/File:Muscle_Strengthening_at_Home_-_Push-ups.webm
folder=$(mktemp -d)
trap 'rm -rf "$folder"' EXIT
source_video="$folder/pushup.webm"
cycle_video="$folder/cycle.mp4"
curl --fail --location --retry 3 --user-agent 'RepLiftCameraTest/1.0' --output "$source_video" \
  'https://upload.wikimedia.org/wikipedia/commons/1/18/Muscle_Strengthening_at_Home_-_Push-ups.webm'
echo "829b88e24298123845dc024ac4cc03904d669fc91043463ea387a61316d10a4e  $source_video" | sha256sum --check
frame='fps=20,crop=320:180:0:40,pad=640:480:24:136,setsar=1'
hold='tpad=start_mode=clone:start_duration=8'
case "${1:-camera-video}" in
  camera-video)
    ffmpeg -hide_banner -loglevel error -y -ss 66.8 -t 3.2 -i "$source_video" -an \
      -filter_complex "[0:v]${frame},split[down][reverse];[down]tpad=stop_mode=clone:stop_duration=1[bottom];[reverse]reverse[up];[bottom][up]concat=n=2:v=1:a=0,setpts=1.2*PTS,fps=20,tpad=start_mode=clone:start_duration=10:stop_mode=clone:stop_duration=2[out]" \
      -map '[out]' -c:v libx264 -pix_fmt yuv420p -crf 18 -bf 0 "$cycle_video"
    # Keep one uninterrupted timestamp sequence for the emulator's file-backed camera.
    # Decode each cycle and encode the full stream together, with no reordered B-frames.
    ffmpeg -hide_banner -loglevel error -y -stream_loop 11 -i "$cycle_video" -an \
      -vf 'fps=20,setpts=N/(20*TB)' -c:v libx264 -profile:v baseline -preset veryfast \
      -pix_fmt yuv420p -crf 26 -g 20 -keyint_min 20 -sc_threshold 0 -bf 0 \
      -movflags +faststart camera-fixture.mp4
    ;;
  camera-knee)
    ffmpeg -hide_banner -loglevel error -y -ss 49.95 -t 14.25 -i "$source_video" -an \
      -vf "${frame},${hold}" -c:v libx264 -pix_fmt yuv420p -crf 26 -movflags +faststart "$cycle_video"
    ffmpeg -hide_banner -loglevel error -y -stream_loop 11 -i "$cycle_video" \
      -an -c:v copy -movflags +faststart camera-fixture.mp4
    ;;
  *) exit 2 ;;
esac
