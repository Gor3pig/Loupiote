#!/bin/sh
# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later
# The blurred background fades in and out with the window: in a headless shell with the animations
# slowed down, over a test card of thin bars, the bars must still show through the window while it
# is faint (a blur drawn at full strength flattens them from the first frame on).
#
#   sh tests/shell/fade.sh            (TEST_MONITOR must stay 1280x720: the card has that size)
set -eu

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT

TEST_MONITOR=1280x720 CAPTURE_BARS=1 CAPTURE_OPACITY=70 CAPTURE_BLUR=1 CAPTURE_STRENGTH=strong \
    CAPTURE_FRAMES="$OUT/frames" CAPTURE_FRAMES_EVERY=15 sh "$ROOT/tests/shell/capture.sh" "$OUT/unused.png" dark open >/dev/null ||
    { echo "FAIL: the frames could not be recorded"; exit 1; }

# frames.txt: number, paint, opacity (0-255; -1 when the window is hidden), shift, deviation (or na).
awk '
    $3 == -1 && $5 != "na" { baseline = $5 }
    $3 >= 20 && $3 <= 130 && $5 != "na" { n++; opacity[n] = $3; seen[n] = $5 }
    END {
        if (baseline < 10) { print "FAIL: the test card does not show (baseline " baseline ")"; exit 1 }
        if (n < 3) { print "FAIL: only " n " frames while the window is faint"; exit 1 }
        for (i = 1; i <= n; i++) {
            need = 0.4 * baseline * (1 - opacity[i] / 255)
            if (seen[i] < need) {
                printf "FAIL: at opacity %d the bars vary by %s, %.1f at least expected (card alone: %s)\n", opacity[i], seen[i], need, baseline
                exit 1
            }
        }
        printf "PASS: %d faint frames keep the bars (card alone: %s)\n", n, baseline
    }' "$OUT/frames/frames.txt"
