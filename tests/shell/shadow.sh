#!/bin/sh
# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later
# The drop shadow of a see-through window stays outside it. Over a white desktop, the left padding
# of the window at 60 % shows the window's colour at 60 % over white; if its shadow showed
# through, it would be darker by some thirty levels (see shadow.js).
#
#   sh tests/shell/shadow.sh            (TEST_MONITOR must stay 1280x720)
set -eu

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT

TEST_MONITOR=1280x720 CAPTURE_PLAIN=1 CAPTURE_PLAIN_COLOR='#ffffff' CAPTURE_OPACITY=60 CAPTURE_SLOW=10 \
    CAPTURE_FRAMES="$OUT/frames" CAPTURE_FRAMES_EVERY=100000 CAPTURE_FRAMES_HOLD=2 sh "$ROOT/tests/shell/capture.sh" "$OUT/unused.png" dark open >/dev/null ||
    { echo "FAIL: the frames could not be recorded"; exit 1; }

# frames.txt: number, paint, opacity, shift, deviation, edge, scale, menu, mean of the strip. The dark
# window is #2a2a2d (red 42): 60 % of it over white is 0.6 * 42 + 0.4 * 255 = 127.
awk '$3 == 255 && $9 != "na" { found = 1; mean = $9 }
    END {
        if (!found) { print "FAIL: no frame of the window fully shown"; exit 1 }
        if (mean < 120 || mean > 134) { printf "FAIL: the window shows %.1f over white, 127 expected (a shadow showing through would give about 97)\n", mean; exit 1 }
        printf "PASS: the window shows %.1f over white, its shadow stays outside\n", mean
    }' "$OUT/frames/frames.txt"
