#!/bin/sh
# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later
# Runs inside the private D-Bus session started by prefs.sh. Do not call directly.
set -u

LOG_FILE=$1
UUID=$2
. "$(dirname "$0")/lib.sh"

start_shell "$LOG_FILE"
wait_for_extension
ext_call EnableExtension "$UUID" >/dev/null
wait_ext_state "$STATE_ENABLED" || fail "the extension is not ENABLED (state=$(ext_state))"
start_keys
# The shell starts in the overview: the plain desktop instead.
gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
    --method org.freedesktop.DBus.Properties.Set org.gnome.Shell OverviewActive '<false>' >/dev/null 2>&1

mark() { echo "MARK $1"; }
prefs_windows() {
    shell_eval "String(global.display.list_all_windows().filter(w => w.get_wm_class() === 'org.gnome.Shell.Extensions').length)"
}
close_prefs() {
    shell_eval "(() => { global.display.list_all_windows().filter(w => w.get_wm_class() === 'org.gnome.Shell.Extensions').forEach(w => w.delete(global.get_current_time())); return 'ok'; })()" >/dev/null
}
# The style of the desktop, changed as the user would in Settings.
restyle() {
    for scheme in prefer-dark default; do
        gsettings set org.gnome.desktop.interface color-scheme "$scheme"
        sleep 0.5
    done
    gsettings set org.gnome.desktop.interface accent-color green
    sleep 0.3
    gsettings set org.gnome.desktop.interface accent-color blue
    sleep 0.5
}

for round in 1 2; do
    mark "opening $round"
    ext_call LaunchExtensionPrefs "$UUID" >/dev/null || fail "the preferences could not be launched"
    i=0; until [ "$(prefs_windows)" = 1 ] || [ "$i" -ge 100 ]; do sleep 0.1; i=$((i + 1)); done
    [ "$(prefs_windows)" = 1 ] || fail "round $round: the preferences window did not open"
    sleep 2
    # The page of the appearance, where the themes are drawn: a click on its tab, in the middle of the
    # window's header (the keyboard does not reach it the same way in every window).
    # pointer-right: x counted from the right edge of the screen, never through the hot corner.
    TAB=$(shell_eval "(() => { const w = global.display.list_all_windows().find(x => x.get_wm_class() === 'org.gnome.Shell.Extensions'); const r = w.get_frame_rect(); return Math.round(global.stage.width - (r.x + r.width / 2 + 10)) + ' ' + Math.round(r.y + 22); })()")
    send "pointer-right $TAB"
    click
    sleep 1.5
    [ "$(shell_eval "String(global.display.list_all_windows().length)")" = 1 ] || fail "round $round: another window opened ($(shell_eval "global.display.list_all_windows().map(w => w.get_title()).join('|')"))"
    mark "shown $round"
    restyle
    mark "closing $round"
    close_prefs
    i=0; until [ "$(prefs_windows)" = 0 ] || [ "$i" -ge 50 ]; do sleep 0.1; i=$((i + 1)); done
    [ "$(prefs_windows)" = 0 ] || fail "round $round: the preferences window did not close ($(shell_eval "global.display.list_all_windows().map(w => w.get_wm_class() + ':' + w.get_title() + ':' + w.is_hidden()).join('|')"))"
    mark "closed $round"
    restyle
    echo "ok: round $round, the preferences opened, restyled, closed and restyled again"
done
mark "end"
echo "PASS"
