#!/bin/sh
# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later
# Runs inside the private D-Bus session started by capture.sh. Do not call directly.
set -u

OUTPUT=$1
SCHEME=$2
LOG_FILE=$3
STATE=${4:-open}
QUERY=${5:-}
UUID=loupiote@gor3pig.github.io
. "$(dirname "$0")/lib.sh"

start_shell "$LOG_FILE"
wait_for_extension

gsettings set org.gnome.shell.extensions.loupiote debug-timings true || fail "could not set debug-timings"
gsettings set org.gnome.desktop.interface color-scheme "$SCHEME" || fail "could not set the colour scheme"
[ -z "${CAPTURE_OPACITY:-}" ] || gsettings set org.gnome.shell.extensions.loupiote panel-opacity "$CAPTURE_OPACITY" || fail "could not set the opacity"
[ "${CAPTURE_BLUR:-0}" != 1 ] || gsettings set org.gnome.shell.extensions.loupiote background-blur true || fail "could not set the blur"
[ -z "${CAPTURE_STRENGTH:-}" ] || gsettings set org.gnome.shell.extensions.loupiote blur-strength "$CAPTURE_STRENGTH" || fail "could not set the strength of the blur"
[ -z "${CAPTURE_THEME:-}" ] || gsettings set org.gnome.shell.extensions.loupiote theme "$CAPTURE_THEME" || fail "could not set the theme"
[ -z "${CAPTURE_DETAILS:-}" ] || { gsettings set org.gnome.shell.extensions.loupiote show-file-date "$CAPTURE_DETAILS" && gsettings set org.gnome.shell.extensions.loupiote show-file-size "$CAPTURE_DETAILS"; } || fail "could not set the details"
[ -z "${CAPTURE_ACCENT:-}" ] || gsettings set org.gnome.desktop.interface accent-color "$CAPTURE_ACCENT" || fail "could not set the accent colour"
[ -z "${CAPTURE_MAX:-}" ] || gsettings set org.gnome.shell.extensions.loupiote max-results "$CAPTURE_MAX" || fail "could not set the number of results"
if [ "${CAPTURE_PLAIN:-0}" = 1 ]; then
    gsettings set org.gnome.desktop.background picture-options none || fail "could not remove the wallpaper"
    gsettings set org.gnome.desktop.background primary-color "${CAPTURE_PLAIN_COLOR:-#3a5a8c}"
    gsettings set org.gnome.desktop.background color-shading-type solid
fi
if [ -n "${CAPTURE_WALLPAPER:-}" ]; then
    [ -f "$CAPTURE_WALLPAPER" ] || fail "no wallpaper at $CAPTURE_WALLPAPER"
    gsettings set org.gnome.desktop.background picture-uri "file://$CAPTURE_WALLPAPER" || fail "could not set the wallpaper"
    gsettings set org.gnome.desktop.background picture-uri-dark "file://$CAPTURE_WALLPAPER"
    gsettings set org.gnome.desktop.background picture-options zoom
fi
[ -z "${CAPTURE_BACKDROP:-}" ] || gsettings set org.gnome.shell.extensions.loupiote backdrop "$CAPTURE_BACKDROP" || fail "could not set the backdrop"
if [ "${CAPTURE_INDEX:-0}" = 1 ]; then
    start_index_service
else
    apps_only
fi
ext_call EnableExtension "$UUID" >/dev/null
wait_ext_state "$STATE_ENABLED" || fail "extension not ENABLED (state=$(ext_state))"
sleep 1

start_keys

# The shell starts in the overview: show the plain desktop instead.
gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
    --method org.freedesktop.DBus.Properties.Set org.gnome.Shell OverviewActive '<false>' >/dev/null 2>&1
sleep 1

case "$STATE" in
    prefs) PAGE=0 ;;
    prefs-appearance) PAGE=1 ;;
    prefs-search) PAGE=2 ;;
    *) PAGE= ;;
esac
if [ -n "$PAGE" ]; then
    # The shell starts the preferences window of the extension, as it does for a user.
    ext_call LaunchExtensionPrefs "$UUID" >/dev/null || fail "the preferences could not be launched"
    sleep 6
    # Reach the page switcher with Shift+Tab, then move to the page with the arrow key.
    if [ "$PAGE" -gt 0 ]; then
        press ISO_Left_Tab
        press ISO_Left_Tab
        n=0; while [ "$n" -lt "$PAGE" ]; do press Right; n=$((n + 1)); done
        press Return
        sleep 2
    fi
    # CAPTURE_TABS=<n> moves the keyboard n places down the page, which scrolls it.
    n=0; while [ "$n" -lt "${CAPTURE_TABS:-0}" ]; do chord Tab; n=$((n + 1)); done
    [ "${CAPTURE_TABS:-0}" = 0 ] || sleep 1
    # CAPTURE_PREFS_ENTER=1 then presses Enter there, and says which theme is set.
    if [ "${CAPTURE_PREFS_ENTER:-0}" = 1 ]; then
        press Return
        sleep 1
        echo "captured theme: $(G_MESSAGES_DEBUG= gsettings get org.gnome.shell.extensions.loupiote theme 2>/dev/null)"
    fi
fi

if [ "$STATE" = open ]; then
    combo
    i=0
    until grep -q '\[Loupiote\] opened' "$LOG"; do
        i=$((i + 1))
        [ "$i" -gt 100 ] && fail "the launcher did not open"
        sleep 0.05
    done
    if [ -n "$QUERY" ]; then
        typed "$QUERY"
        i=0
        until grep -qF "query=$QUERY" "$LOG"; do
            i=$((i + 1))
            [ "$i" -gt 100 ] && fail "no results for the query"
            sleep 0.05
        done
    fi
fi
if [ -n "${CAPTURE_CHORD:-}" ]; then
    chord "$CAPTURE_CHORD"
    sleep "${CAPTURE_CHORD_WAIT:-1}"
fi
if [ -n "${CAPTURE_UP:-}" ]; then
    n=$CAPTURE_UP
    while [ "$n" -gt 0 ]; do
        press Up
        n=$((n - 1))
    done
    sleep 1
fi
if [ -n "${CAPTURE_DOWN:-}" ]; then
    n=$CAPTURE_DOWN
    while [ "$n" -gt 0 ]; do
        press Down
        n=$((n - 1))
    done
    sleep 1
fi
if [ "${CAPTURE_HOVER:-0}" = 1 ]; then
    # The pointer rests on the first row (its tip comes after a moment).
    ROW=''
    n=0
    while [ -z "$ROW" ] && [ "$n" -lt 60 ]; do
        ROW=$(actor_geometry 'loupiote-row')
        [ -n "$ROW" ] || sleep 0.1
        n=$((n + 1))
    done
    [ -n "$ROW" ] || fail "CAPTURE_HOVER: no row is shown"
    set -- $ROW
    pointer $(($1 + $3 / 2)) $(($2 + $4 / 2))
    sleep 2.2
fi
sleep 1 # let animations finish

# CAPTURE_SCREEN=1: the whole screen but the top bar.
if [ "${CAPTURE_SCREEN:-0}" = 1 ]; then
    BAR=$(shell_eval "(function f(a) { if (a.name === 'panel') return String(Math.round(a.get_transformed_position()[1] + a.height)); for (const c of a.get_children()) { const r = f(c); if (r) return r; } return ''; })(global.stage)")
    [ -n "$BAR" ] || fail "CAPTURE_SCREEN: the top bar was not found"
    CROP="0 $BAR 0 0"
fi
# CAPTURE_CROP=1: only the window shown (Loupiote's, or its preferences), with the same margin of
# the desktop all around it, and never the top bar.
[ "${CAPTURE_SCREEN:-0}" = 1 ] || CROP=""
if [ "${CAPTURE_CROP:-0}" = 1 ]; then
    if [ -n "$PAGE" ]; then
        set -- $(shell_eval "(function() { const w = global.get_window_actors().map(a => a.meta_window).find(m => (m.get_title() || '').includes('Loupiote')); if (!w) return ''; const r = w.get_frame_rect(); return [r.x, r.y, r.width, r.height].join(' '); })()")
        [ "$#" = 4 ] || fail "CAPTURE_CROP: the preferences window was not found"
    else
        set -- $(actor_geometry loupiote-panel)
        [ "$#" = 4 ] || fail "CAPTURE_CROP: the window of Loupiote was not found"
        # Where things are on the screen, for whoever measures the picture.
        echo "captured geometry: panel $*; menu box $(shell_eval "(function f(a) { if ((a.style_class || '').split(' ').includes('popup-menu-content') && a.mapped) { const [x, y] = a.get_transformed_position(); const [w, h] = a.get_transformed_size(); return [x, y, w, h].map(Math.round).join(' '); } for (const c of a.get_children()) { const r = f(c); if (r) return r; } return ''; })(global.stage)")"
        # The menu of actions (GNOME's, over the window) may reach past it: the frame takes both.
        MENU_BOX=$(actor_geometry loupiote-context-menu)
        if [ -n "$MENU_BOX" ]; then
            # shellcheck disable=SC2086
            set -- $(echo "$1 $2 $3 $4 $MENU_BOX" | awk '{ l = ($1 < $5 ? $1 : $5); t = ($2 < $6 ? $2 : $6);
                r = ($1 + $3 > $5 + $7 ? $1 + $3 : $5 + $7); b = ($2 + $4 > $6 + $8 ? $2 + $4 : $6 + $8); print l, t, r - l, b - t }')
        fi
    fi
    # The screen's size, and the bottom of the top bar, which a capture never shows.
    SCREEN=$(shell_eval "global.stage.width + ' ' + global.stage.height")
    BAR=$(shell_eval "(function f(a) { if (a.name === 'panel') return String(Math.round(a.get_transformed_position()[1] + a.height)); for (const c of a.get_children()) { const r = f(c); if (r) return r; } return ''; })(global.stage)")
    # 40 px of desktop around the window, as much on each side.
    # shellcheck disable=SC2086
    CROP=$(echo "$1 $2 $3 $4 $SCREEN ${BAR:-0}" | awk '{ m = 40; l = $1 - m; t = $2 - m; r = $5 - ($1 + $3) - m; b = $6 - ($2 + $4) - m;
        if (l < 0 || r < 0 || b < 0 || t < $7) { print "too-small"; exit }
        printf "%d %d %d %d", l, t, r, b }')
    [ "$CROP" != too-small ] || fail "CAPTURE_CROP: no room for an even margin without the top bar ($1 $2 $3 $4 on $SCREEN, bar to ${BAR:-0}): use a larger TEST_MONITOR"
fi
# shellcheck disable=SC2086
gjs -m "$(dirname "$0")/capture.js" "$OUTPUT" Meta-0 $CROP 2>"$LOG.capture" || fail "the capture failed: $(tail -n 3 "$LOG.capture")"
[ -s "$OUTPUT" ] || fail "the capture file is empty"
echo "captured $OUTPUT"
echo "PASS"
