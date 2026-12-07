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

# CAPTURE_SCALE=<scale>: the monitor's scale (2, 1.25...); a larger TEST_MONITOR gives room (2560x1440 at 2).
start_shell "$LOG_FILE"
wait_for_extension
if [ -n "${CAPTURE_SCALE:-}" ]; then
    # The monitor may not be configured yet when the extension is: tried again for a few seconds.
    n=0
    until LOUPIOTE_TEST_SHELL=1 gjs -m "$(dirname "$0")/set-scale.js" "$CAPTURE_SCALE" >"$LOG_FILE.scale" 2>&1; do
        n=$((n + 1))
        [ "$n" -gt 20 ] && fail "could not set the scale: $(grep -v DEBUG "$LOG_FILE.scale" | tail -n 3)"
        sleep 0.5
    done
    sleep 1
fi

gsettings set org.gnome.shell.extensions.loupiote debug-timings true || fail "could not set debug-timings"
gsettings set org.gnome.desktop.interface color-scheme "$SCHEME" || fail "could not set the colour scheme"
[ -z "${CAPTURE_OPACITY:-}" ] || gsettings set org.gnome.shell.extensions.loupiote panel-opacity "$CAPTURE_OPACITY" || fail "could not set the opacity"
[ "${CAPTURE_BLUR:-0}" != 1 ] || gsettings set org.gnome.shell.extensions.loupiote background-blur true || fail "could not set the blur"
[ -z "${CAPTURE_STRENGTH:-}" ] || gsettings set org.gnome.shell.extensions.loupiote blur-strength "$CAPTURE_STRENGTH" || fail "could not set the strength of the blur"
[ -z "${CAPTURE_THEME:-}" ] || gsettings set org.gnome.shell.extensions.loupiote theme "$CAPTURE_THEME" || fail "could not set the theme"
# The thumbnails are off by default: an image with its thumbnail is there to be seen.
[ "${CAPTURE_THUMBNAIL:-0}" != 1 ] || gsettings set org.gnome.shell.extensions.loupiote show-thumbnails true || fail "could not turn the thumbnails on"
[ -z "${CAPTURE_DETAILS:-}" ] || { gsettings set org.gnome.shell.extensions.loupiote show-file-date "$CAPTURE_DETAILS" && gsettings set org.gnome.shell.extensions.loupiote show-file-size "$CAPTURE_DETAILS"; } || fail "could not set the details"
[ -z "${CAPTURE_ALIASES:-}" ] || gsettings set org.gnome.shell.extensions.loupiote aliases "$CAPTURE_ALIASES" || fail "could not set the aliases"
[ -z "${CAPTURE_TEXT_SCALE:-}" ] || gsettings set org.gnome.desktop.interface text-scaling-factor "$CAPTURE_TEXT_SCALE" || fail "could not set the text size"
[ "${CAPTURE_HIGH_CONTRAST:-0}" != 1 ] || gsettings set org.gnome.desktop.a11y.interface high-contrast true || fail "could not set the high contrast"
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
    # CAPTURE_BACKTABS=<n> goes back n places with Shift+Tab: from the top of the page it wraps to its end.
    n=0; while [ "$n" -lt "${CAPTURE_BACKTABS:-0}" ]; do press ISO_Left_Tab; n=$((n + 1)); done
    [ "${CAPTURE_BACKTABS:-0}" = 0 ] || sleep 1
    # CAPTURE_PREFS_ENTER=1 then presses Enter there, and says which theme is set.
    if [ "${CAPTURE_PREFS_ENTER:-0}" = 1 ]; then
        press Return
        sleep 1
        echo "captured theme: $(G_MESSAGES_DEBUG= gsettings get org.gnome.shell.extensions.loupiote theme 2>/dev/null)"
    fi
    # CAPTURE_PREFS_TYPE=<text> moves on to the next field (after Enter has unfolded a row) and types the text there.
    if [ -n "${CAPTURE_PREFS_TYPE:-}" ]; then
        press Tab
        typed "$CAPTURE_PREFS_TYPE"
        sleep 1
        # CAPTURE_PREFS_AFTER=<n> then goes n fields further, which scrolls the form into view.
        n=0; while [ "$n" -lt "${CAPTURE_PREFS_AFTER:-0}" ]; do press Tab; n=$((n + 1)); done
        [ "${CAPTURE_PREFS_AFTER:-0}" = 0 ] || sleep 1
    fi
fi

# CAPTURE_BARS=1: thin black and white bars behind the window, a test card that nothing in the desktop gets in the way of.
if [ "${CAPTURE_BARS:-0}" = 1 ]; then
    shell_eval "(function() { const {Clutter, Cogl} = imports.gi; const card = new Clutter.Actor({x: 0, y: 0, width: 1280, height: 720}); for (let i = 0; i < 256; i++) { const c = i % 2 ? 60 : 200; card.add_child(new Clutter.Actor({x: i * 5, y: 0, width: 5, height: 720, background_color: new Cogl.Color({red: c, green: c, blue: c, alpha: 255})})); } global.window_group.add_child(card); return 'ok'; })()" >/dev/null
elif [ "${CAPTURE_BARS:-0}" = edge ]; then
    # CAPTURE_BARS=edge: one sharp edge instead, black on the left and white on the right, in the middle of the window.
    shell_eval "(function() { const {Clutter, Cogl} = imports.gi; const card = new Clutter.Actor({x: 0, y: 0, width: 1280, height: 720, background_color: new Cogl.Color({red: 0, green: 0, blue: 0, alpha: 255})}); card.add_child(new Clutter.Actor({x: 640, y: 0, width: 640, height: 720, background_color: new Cogl.Color({red: 255, green: 255, blue: 255, alpha: 255})})); global.window_group.add_child(card); return 'ok'; })()" >/dev/null
fi
# CAPTURE_TIMES=<file>: instead of a capture, opens and closes the window CAPTURE_CYCLES times (10) at the normal
# speed, and writes the time of every frame drawn ("<milliseconds> <1 when the window is shown>" per line).
if [ -n "${CAPTURE_TIMES:-}" ]; then
    shell_eval "(function() { const {GLib} = imports.gi; const t = globalThis.paintTimes = []; global.stage.connect('after-paint', () => { let shown = 0; (function f(a) { if ((a.style_class || '').split(' ').includes('loupiote-overlay')) shown = a.mapped ? 1 : 0; else a.get_children().forEach(f); })(global.window_group.get_parent()); t.push((GLib.get_monotonic_time() / 1000).toFixed(2) + ' ' + shown); }); return 'ok'; })()" >/dev/null
    shell_eval "(function() { globalThis.testSettings = imports.gi.St.Settings.get(); Object.defineProperty(globalThis.testSettings, 'enable_animations', {get: () => true, configurable: true}); return 'ok'; })()" >/dev/null
    n=0
    while [ "$n" -lt "${CAPTURE_CYCLES:-10}" ]; do
        OPENED_N=$(grep -c '\[Loupiote\] opened' "$LOG")
        combo
        i=0; until [ "$(grep -c '\[Loupiote\] opened' "$LOG")" -gt "$OPENED_N" ]; do i=$((i + 1)); [ "$i" -gt 100 ] && fail "the launcher did not open"; sleep 0.05; done
        sleep 0.8
        escape
        sleep 0.8
        n=$((n + 1))
    done
    shell_eval "globalThis.paintTimes.join('|')" | tr '|' '\n' >"$CAPTURE_TIMES"
    echo "captured $CAPTURE_TIMES"
    echo "PASS"
    exit 0
fi

# CAPTURE_FRAMES=<directory>: instead of one capture, saves the pictures the shell draws while the window
# opens and then closes (see grab-frames.js; frames.txt says the opacity at each). CAPTURE_SLOW=<factor> slows every
# animation down by that factor, so that a few pictures show each phase (40 by default);
# CAPTURE_FRAMES_EVERY=<n> keeps one frame in n; CAPTURE_FRAMES_HOLD=<seconds> keeps the window open between the two.
if [ -n "${CAPTURE_FRAMES:-}" ]; then
    rm -rf "$CAPTURE_FRAMES"
    mkdir -p "$CAPTURE_FRAMES"
    # The headless shell has animations off (nothing tells it otherwise): turned on here, as in race-inner.sh.
    shell_eval "(function() { globalThis.testSettings = imports.gi.St.Settings.get(); Object.defineProperty(globalThis.testSettings, 'enable_animations', {get: () => true, configurable: true}); return 'ok'; })()" >/dev/null
    shell_eval "imports.gi.St.Settings.get().slow_down_factor = ${CAPTURE_SLOW:-40}" >/dev/null
    shell_eval "globalThis.grab = {directory: '$CAPTURE_FRAMES', rect: [$(echo "249 100 782 ${CAPTURE_FRAMES_HEIGHT:-300}" | awk -v s="${CAPTURE_SCALE:-1}" '{ printf "%d, %d, %d, %d", $1 * s, $2 * s, $3 * s, $4 * s }')], every: ${CAPTURE_FRAMES_EVERY:-12}}" >/dev/null
    shell_eval "(function() { const [, bytes] = imports.gi.GLib.file_get_contents('$(dirname "$0")/grab-frames.js'); return (0, eval)(new TextDecoder().decode(bytes)); })()" | grep -q grabbing || fail "the frame grabber did not start"
    # CAPTURE_PRE_EVAL=<javascript>: run in the shell before the window is opened (to set a debug flag, for instance).
    [ -z "${CAPTURE_PRE_EVAL:-}" ] || shell_eval "$CAPTURE_PRE_EVAL" >/dev/null
    if [ "${CAPTURE_FRAMES_MENU:-0}" = 1 ]; then
        # CAPTURE_FRAMES_MENU=1: the frames of the menu of actions opening instead (Ctrl+K on the first result
        # of the query), the window being opened and the results shown at the normal speed before.
        shell_eval "globalThis.grab.every = 1000000; globalThis.grab.slow = ${CAPTURE_SLOW:-40}; imports.gi.St.Settings.get().slow_down_factor = 1; 'ok'" >/dev/null
        combo
        i=0; until grep -q '\[Loupiote\] opened' "$LOG"; do i=$((i + 1)); [ "$i" -gt 100 ] && fail "the launcher did not open"; sleep 0.05; done
        typed "${QUERY:-a}"
        sleep 2
        shell_eval "imports.gi.St.Settings.get().slow_down_factor = ${CAPTURE_SLOW:-40}; globalThis.grab.every = ${CAPTURE_FRAMES_EVERY:-12}; 'ok'" >/dev/null
        chord Control_L+k
        sleep "${CAPTURE_FRAMES_HOLD:-7}"
    elif [ "${CAPTURE_FRAMES_NAV:-0}" = 1 ]; then
        # CAPTURE_FRAMES_NAV=1: the query is typed, then the Down arrow pressed CAPTURE_FRAMES_NAV_STEPS times (6): each
        # step moves the highlighted row, which the shell redraws on its own. After each step one more frame is forced
        # (the whole screen drawn again); nav.txt gives the number of the last natural frame of each step, the forced
        # one follows it. Every frame is kept (CAPTURE_FRAMES_EVERY=1).
        shell_eval "globalThis.grab.every = 1; 'ok'" >/dev/null
        combo
        i=0; until grep -q '\[Loupiote\] opened' "$LOG"; do i=$((i + 1)); [ "$i" -gt 100 ] && fail "the launcher did not open"; sleep 0.05; done
        typed "${QUERY:-a}"
        sleep 2
        : >"$CAPTURE_FRAMES/nav.txt"
        n=0
        while [ "$n" -lt "${CAPTURE_FRAMES_NAV_STEPS:-6}" ]; do
            press Down
            sleep 0.6
            shell_eval "globalThis.grab.frame" >>"$CAPTURE_FRAMES/nav.txt"
            shell_eval "globalThis.grab.next = true; global.stage.queue_redraw(); 'ok'" >/dev/null
            sleep 0.5
            n=$((n + 1))
        done
    elif [ "${CAPTURE_FRAMES_TYPE:-0}" = 1 ]; then
        # CAPTURE_FRAMES_TYPE=1: the frames of the window growing as the first results come in (the query is typed
        # once the window is open, at the slowed-down speed).
        shell_eval "globalThis.grab.every = 1000000; imports.gi.St.Settings.get().slow_down_factor = 1; 'ok'" >/dev/null
        combo
        i=0; until grep -q '\[Loupiote\] opened' "$LOG"; do i=$((i + 1)); [ "$i" -gt 100 ] && fail "the launcher did not open"; sleep 0.05; done
        sleep 1
        shell_eval "imports.gi.St.Settings.get().slow_down_factor = ${CAPTURE_SLOW:-40}; globalThis.grab.every = ${CAPTURE_FRAMES_EVERY:-12}; 'ok'" >/dev/null
        typed "${QUERY:-a}"
        sleep "${CAPTURE_FRAMES_HOLD:-7}"
    else
        combo
        sleep "${CAPTURE_FRAMES_HOLD:-7}"
    fi
    # CAPTURE_EVAL=<javascript>: run in the shell once the window is shown, before the last frame (to try a change).
    [ -z "${CAPTURE_EVAL:-}" ] || { shell_eval "$CAPTURE_EVAL" >/dev/null; sleep 0.5; }
    # One more frame, the window fully shown.
    shell_eval "globalThis.grab.next = true; global.stage.queue_redraw(); 'ok'" >/dev/null
    sleep 1
    escape
    sleep "${CAPTURE_FRAMES_CLOSE:-6}"
    # One more frame, the window gone: the desktop alone.
    shell_eval "globalThis.grab.next = true; global.stage.queue_redraw(); 'ok'" >/dev/null
    sleep 1
    COUNT=$(shell_eval "globalThis.grab.stop()")
    sleep 1
    cp "$LOG" "$CAPTURE_FRAMES/shell.log"
    echo "captured $CAPTURE_FRAMES ($COUNT frames)"
    echo "PASS"
    exit 0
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
