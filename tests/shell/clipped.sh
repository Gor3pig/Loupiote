#!/bin/sh
# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later
# The blur must not depend on how much of the screen the shell draws. The shell may draw only the part
# that changed, and the blur copies its whole rectangle from the screen: what it copies outside the
# part drawn is the previous image, which gave a square frame around a context menu and ghosts under
# the highlighted row (see RoundedBlur in appearance.js). The test records a scene as the shell draws
# it, then once more with the whole screen drawn again, and the two must be the same where the blur
# is: around the menu, and over the rows under the field.
#
#   sh tests/shell/clipped.sh            (TEST_MONITOR must stay 1280x720)
set -eu

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT

record() { # name, then the variables of the scene
    name=$1
    shift
    env TEST_MONITOR=1280x720 CAPTURE_PLAIN=1 CAPTURE_PLAIN_COLOR='#808080' CAPTURE_BLUR=1 CAPTURE_OPACITY=70 \
        CAPTURE_STRENGTH=strong CAPTURE_SLOW=10 CAPTURE_FRAMES_EVERY=1 CAPTURE_FRAMES_HOLD=3 CAPTURE_FRAMES_CLOSE=2 \
        CAPTURE_FRAMES_HEIGHT=500 CAPTURE_FRAMES="$OUT/$name" "$@" sh "$ROOT/tests/shell/capture.sh" "$OUT/unused.png" dark open >/dev/null ||
        { echo "FAIL: the $name scene could not be recorded"; exit 1; }
}
# Frame numbers come zero-padded: arithmetic would read them as octal.
num() { echo "$1" | sed 's/^0*//; s/^$/0/'; }
frame() { printf '%s/%s/f_%04d.png' "$OUT" "$1" "$(num "$2")"; }
differing() { gjs -m "$ROOT/tests/shell/framediff.js" "$@"; }

# 1. The context menu. frames.txt: number, paint, window opacity, ..., menu opacity (field 8). The first
# frame with the window and the menu fully shown is the one the shell drew as it chose; the last one,
# the whole screen drawn again. The ring is the 24 pixels around the menu (150,235 to 364,350 in the
# frames), its 3 first pixels left out.
record menu CAPTURE_FRAMES_MENU=1 QUERY=a
natural=$(awk '$3 == 255 && $8 == 255 { print $1; exit }' "$OUT/menu/frames.txt")
forced=$(awk '$3 == 255 && $8 == 255 { last = $1 } END { print last }' "$OUT/menu/frames.txt")
[ -n "$natural" ] && [ -n "$forced" ] && [ "$natural" != "$forced" ] || { echo "FAIL: no frame of the menu fully shown"; exit 1; }
ring=$(differing "$(frame menu "$natural")" "$(frame menu "$forced")" 126 211 388 374 147 232 367 353)
[ "$ring" -eq 0 ] || { echo "FAIL: $ring pixels around the menu depend on what the shell drew (a frame of the previous image)"; exit 1; }

# 2. The highlighted row: Down moves it, the shell draws the row alone. nav.txt gives the last frame the
# shell drew by itself after each step; the next one is the screen drawn again.
record nav CAPTURE_FRAMES_NAV=1 QUERY=a
worst=0
for mark in $(cat "$OUT/nav/nav.txt"); do
    count=$(differing "$(frame nav "$(($(num "$mark") - 1))")" "$(frame nav "$mark")" 100 150 690 500)
    [ "$count" -le "$worst" ] || worst=$count
done
[ "$worst" -eq 0 ] || { echo "FAIL: up to $worst pixels of the window depend on what the shell drew after a move of the selection"; exit 1; }
echo "PASS: the blur is the same whether the shell draws the window alone or the whole screen"
