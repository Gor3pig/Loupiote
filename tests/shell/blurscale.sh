#!/bin/sh
# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later
# The blur is as wide, in the layout's pixels, whatever the scale of the screen: a black and white
# test card behind the window, the width of the blurred step measured in the pixels of the screen
# (see grab-frames.js) must grow with the scale (1, 1.25 and 2 here).
#
#   sh tests/shell/blurscale.sh
set -eu

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT

widths=""
for scale in 1 1.25 2; do
    case $scale in
        1) monitor=1280x720 ;;
        1.25) monitor=1600x900 ;;
        2) monitor=2560x1440 ;;
    esac
    TEST_MONITOR=$monitor CAPTURE_SCALE=$scale CAPTURE_PLAIN=1 CAPTURE_BARS=edge CAPTURE_OPACITY=60 CAPTURE_BLUR=1 CAPTURE_STRENGTH=medium \
        CAPTURE_FRAMES="$OUT/$scale" CAPTURE_FRAMES_EVERY=40 sh "$ROOT/tests/shell/capture.sh" "$OUT/unused.png" dark open >/dev/null ||
        { echo "FAIL: the frames could not be recorded at scale $scale"; exit 1; }
    # frames.txt: number, paint, opacity, shift, deviation, width of the step, scale. The window is fully shown.
    width=$(awk '$3 >= 250 && $6 != "na" { print $6; exit }' "$OUT/$scale/frames.txt")
    [ -n "$width" ] || { echo "FAIL: no width measured at scale $scale"; exit 1; }
    echo "scale $scale: the blurred step is $width screen pixels wide"
    widths="$widths $scale:$width"
done

echo "$widths" | awk '{
    split($1, one, ":")
    for (i = 2; i <= NF; i++) {
        split($i, pair, ":")
        expected = one[2] * pair[1]
        if (pair[2] < expected * 0.85 || pair[2] > expected * 1.15) {
            printf "FAIL: at scale %s the step is %d pixels wide, %d expected (+-15%%)\n", pair[1], pair[2], expected
            exit 1
        }
    }
    print "PASS: the blur grows with the scale of the screen"
}'
