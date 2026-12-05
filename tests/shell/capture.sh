#!/bin/sh
# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later
# Takes a PNG screenshot of the open launcher inside a private, headless GNOME
# Shell: no real desktop is captured.
#
#   sh tests/shell/capture.sh <output.png> [light|dark] [open|closed|prefs|prefs-appearance|prefs-search] [query]
#   (defaults: light, open; "closed" captures the desktop without the launcher, "prefs" the preferences window;
#   a query is typed into the open launcher before the capture)
#
# With CAPTURE_INDEX=1 the file provider is enabled and answered by a stand-in
# index with made-up files (see index-service.js); never by the real one.
# CAPTURE_BACKDROP=none|light|standard sets the dimming behind the window.
# INDEX_DEMO=en|fr uses made-up everyday files instead (README screenshots). INDEX_EXTRA=<n> adds n files; CAPTURE_DOWN=<n> presses the Down arrow n times.
# CAPTURE_CHORD=<keys> sends a key chord once the window is open and the query typed (Control_L+2);
# CAPTURE_CHORD_WAIT=<seconds> waits that long after it (1 by default; a preview takes longer).
# INDEX_REAL_FILE=<path> adds that real file to the stand-in index (for a preview).
# CAPTURE_UP=<n> starts with made-up remembered searches and presses the Up arrow n times.
# CAPTURE_LANG=en_US.UTF-8 shows the interface in another language (French by default).
# CAPTURE_WALLPAPER=<file> sets that picture as the wallpaper.
# CAPTURE_SCREEN=1 keeps the whole screen but the top bar.
# CAPTURE_PLAIN=1 puts a plain background behind the window (no wallpaper), of CAPTURE_PLAIN_COLOR
# if given (#rrggbb), so a screenshot can blend into a picture of that colour.
# CAPTURE_MAX=<n> shows at most n results per source.
# CAPTURE_CROP=1 keeps only the window shown (Loupiote's or its preferences) with an even margin; the
# preferences need a taller screen for it (TEST_MONITOR=1280x900).
# CAPTURE_TABS=<n> presses Tab n times in the preferences, to scroll down the page; with
# CAPTURE_PREFS_ENTER=1 it then presses Enter and prints the theme set.
# CAPTURE_PREFS_TYPE=<text> then moves to the next field and types the text (the form to add an alias, for one);
# CAPTURE_PREFS_AFTER=<n> then presses Tab n more times, which scrolls the form into view.
# CAPTURE_OPACITY=<60..100> lets the background through; CAPTURE_BLUR=1 blurs what shows through,
# as much as CAPTURE_STRENGTH says (light, medium, strong).
# CAPTURE_THEME=<id> sets Loupiote's theme (gnome, gruvbox-dark... see src/core/themes.js).
# CAPTURE_DETAILS=true|false shows or hides the date and the size of the files (both settings at once).
# CAPTURE_ALIASES="[('ff', 'app', 'org.gnome.Nautilus.desktop')]" sets the aliases (a GSettings value).
# CAPTURE_THUMBNAIL=1 adds an image with its thumbnail to the stand-in index (type "zimage").
# CAPTURE_TEXT_SCALE=1.5 sets the text size of GNOME (1.0 by default); CAPTURE_HIGH_CONTRAST=1 turns on high contrast.
# CAPTURE_ACCENT=<name> sets GNOME's accent colour (blue, teal, green, yellow, orange, red, pink, purple, slate).
# CAPTURE_HOVER=1 rests the pointer on the first row (its tip, when its folder is cut short, shows).
# CAPTURE_GNOME_APPS=1 lists only GNOME's own applications (see below).
#
# Safety: the shell runs on its own D-Bus session with its own settings file in
# a temporary directory, so the real session and its settings are never touched.
set -eu

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUTPUT=$(realpath -m "${1:?usage: capture.sh <output.png> [light|dark]}")
case ${2:-light} in
    light) SCHEME=prefer-light ;;
    dark) SCHEME=prefer-dark ;;
    *) echo "unknown theme: $2 (use light or dark)" >&2; exit 2 ;;
esac
UUID=loupiote@gor3pig.github.io

WORK=$(mktemp -d)
# A process of the test shell may still be writing there for a moment after it exits.
trap 'rm -rf "$WORK" 2>/dev/null || { sleep 1; rm -rf "$WORK"; }' EXIT
if [ -n "${CAPTURE_UP:-}" ]; then
    mkdir -p "$WORK/data/loupiote"
    printf '{"version":1,"queries":["firefox","calculatrice","notes"]}' >"$WORK/data/loupiote/queries.json"
fi
mkdir -p "$(dirname "$OUTPUT")" "$WORK/config/glib-2.0/settings" "$WORK/data/gnome-shell/extensions" "$WORK/services/dbus-1/services"
# If a stand-in were late, the bus must not start the real indexer instead.
printf '[D-BUS Service]\nName=org.freedesktop.LocalSearch3\nExec=/usr/bin/false\n' >"$WORK/services/dbus-1/services/org.freedesktop.LocalSearch3.service"
glib-compile-schemas "$ROOT/src/schemas"
ln -s "$ROOT/src" "$WORK/data/gnome-shell/extensions/$UUID"
# CAPTURE_THUMBNAIL=1: the index also holds an image ("zimage-red.png"), with the thumbnail GNOME would have made.
if [ "${CAPTURE_THUMBNAIL:-0}" = 1 ]; then
    mkdir -p "$WORK/docs" "$WORK/cache"
    gjs -m "$ROOT/tests/shell/make-thumbnail.js" "$WORK/docs/zimage-red.png" "$WORK/cache" >/dev/null || { echo "FAIL: the test thumbnail was not made"; exit 1; }
    export INDEX_IMAGE_FILE="$WORK/docs/zimage-red.png"
fi
# CAPTURE_GNOME_APPS=1: only GNOME's own applications and Settings panels are listed, so a public
# screenshot does not show what this machine has installed. An application of the same name in the
# test's private folder that says Hidden=true hides the one of the system.
if [ "${CAPTURE_GNOME_APPS:-0}" = 1 ]; then
    mkdir -p "$WORK/data/applications"
    for dir in $(echo "${XDG_DATA_DIRS:-/usr/local/share:/usr/share}" | tr ':' ' '); do
        for file in "$dir"/applications/*.desktop; do
            [ -e "$file" ] || continue
            name=${file##*/}
            case "$name" in
                org.gnome.*.desktop | gnome-*-panel.desktop | yelp.desktop) ;;
                *) printf '[Desktop Entry]\nType=Application\nName=hidden\nHidden=true\n' >"$WORK/data/applications/$name" ;;
            esac
        done
    done
fi

XDG_DATA_HOME="$WORK/data" XDG_CONFIG_HOME="$WORK/config" XDG_CACHE_HOME="$WORK/cache" XDG_DATA_DIRS="$WORK/services:${XDG_DATA_DIRS:-/usr/local/share:/usr/share}" CAPTURE_INDEX="${CAPTURE_INDEX:-0}" CAPTURE_DOWN="${CAPTURE_DOWN:-}" CAPTURE_UP="${CAPTURE_UP:-}" CAPTURE_CHORD="${CAPTURE_CHORD:-}" CAPTURE_CROP="${CAPTURE_CROP:-0}" CAPTURE_PLAIN="${CAPTURE_PLAIN:-0}" LOUPIOTE_TEST_LANG="${CAPTURE_LANG:-}" SHELL_EXTRA_ARGS="$([ "${CAPTURE_CROP:-0}" = 1 ] || [ "${CAPTURE_SCREEN:-0}" = 1 ] || [ -n "${CAPTURE_FRAMES:-}" ] || [ -n "${CAPTURE_TIMES:-}" ] && echo --unsafe-mode || true)" INDEX_EXTRA="${INDEX_EXTRA:-0}" INDEX_DEMO="${INDEX_DEMO:-}" INDEX_REAL_FILE="${INDEX_REAL_FILE:-}" INDEX_IMAGE_FILE="${INDEX_IMAGE_FILE:-}" CAPTURE_CHORD_WAIT="${CAPTURE_CHORD_WAIT:-1}" CAPTURE_MAX="${CAPTURE_MAX:-}" GSETTINGS_BACKEND=keyfile \
    GSETTINGS_SCHEMA_DIR="$ROOT/src/schemas" G_MESSAGES_DEBUG=all XDG_SESSION_TYPE=wayland \
    dbus-run-session -- sh "$ROOT/tests/shell/capture-inner.sh" "$OUTPUT" "$SCHEME" "$WORK/shell.log" "${3:-open}" "${4:-}" \
    >"$WORK/out.txt" 2>&1 || true

# Set KEEP_OUTPUT=<file> to keep the whole output for debugging.
[ -z "${KEEP_OUTPUT:-}" ] || cp "$WORK/out.txt" "$KEEP_OUTPUT"

grep -E '^(captured|PASS|FAIL)' "$WORK/out.txt" || {
    echo "FAIL: no result; last lines:"
    tail -n 15 "$WORK/out.txt"
    exit 1
}
grep -q '^PASS$' "$WORK/out.txt"
