#!/bin/sh
# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later
# Runs inside the private D-Bus session started by timer.sh. Do not call directly.
set -u

WORK=$1
LOG_FILE=$2
UUID=$3
. "$(dirname "$0")/lib.sh"

SCHEMA=org.gnome.shell.extensions.loupiote
TIMERS_FILE="$WORK/data/loupiote/timers.json"

start_shell "$LOG_FILE"
wait_for_extension
apps_only
ext_call EnableExtension "$UUID" >/dev/null
wait_ext_state "$STATE_ENABLED" || fail "extension not ENABLED (state=$(ext_state))"
gsettings set "$SCHEMA" debug-timings true || fail "could not set debug-timings"
start_keys

count() { grep -c "\[Loupiote\] $1" "$LOG" || true; }
wait_count() {
    i=0
    while [ "$i" -lt "${3:-100}" ]; do
        [ "$(count "$1")" -ge "$2" ] && return 0
        sleep 0.05
        i=$((i + 1))
    done
    return 1
}
open_launcher() {
    OPENED=$(count opened)
    combo
    wait_count 'opened' $((OPENED + 1)) || fail "the launcher did not open"
    sleep 0.4
}
close_launcher() {
    CLOSED=$(count closed)
    escape
    sleep 0.1
    [ "$(count closed)" -gt "$CLOSED" ] || escape
    wait_count 'closed' $((CLOSED + 1)) || fail "the launcher did not close"
    sleep 0.3
}
# ask <text>: types it and waits for its results.
ask() {
    ASKED=$(count "results: .*query=$1\$")
    typed "$1"
    wait_count "results: .*query=$1\$" $((ASKED + 1)) || fail "no results for '$1' (last: $(grep -F '[Loupiote] results:' "$LOG" | tail -n 1))"
    sleep 0.3
}
timers_in_file() { grep -o '"id"' "$TIMERS_FILE" 2>/dev/null | wc -l; }
wait_file_timers() { # wait_file_timers <n>
    i=0
    while [ "$i" -lt 60 ] && [ "$(timers_in_file)" != "$1" ]; do sleep 0.1; i=$((i + 1)); done
    [ "$(timers_in_file)" = "$1" ]
}
rings() { count 'timer ended'; }
turn_off_and_on() {
    ext_call DisableExtension "$UUID" >/dev/null
    wait_ext_state "$STATE_DISABLED" || fail "not DISABLED (state=$(ext_state))"
}
turn_on() {
    ext_call EnableExtension "$UUID" >/dev/null
    wait_ext_state "$STATE_ENABLED" || fail "not ENABLED again (state=$(ext_state))"
    sleep 0.8
}

# 1. Enter on "timer 4 s tea" starts a timer, written to a private file.
open_launcher
ask "timer 4 s tea"
grep -F '[Loupiote] results:' "$LOG" | tail -n 1 | grep -q 'results: 1 first=Démarrer : tea, 4 s' || fail "start: the row is not 'Démarrer : tea, 4 s' ($(grep -F '[Loupiote] results:' "$LOG" | tail -n 1))"
CLOSED=$(count closed)
press Return
wait_count 'closed' $((CLOSED + 1)) || fail "start: the launcher did not close after Enter"
wait_file_timers 1 || fail "start: the timer was not written down: $(cat "$TIMERS_FILE" 2>/dev/null)"
[ "$(stat -c %a "$TIMERS_FILE")" = 600 ] || fail "start: the file of timers is not private ($(stat -c %a "$TIMERS_FILE"))"
echo "ok: Enter on a length starts a timer, written down in a file only its owner can read"

# 2. It is listed with the keyword alone; turning the extension off and on loses nothing, and it rings once.
sleep 0.4
open_launcher
ask timer
grep -F '[Loupiote] results:' "$LOG" | tail -n 1 | grep -q 'results: 1 first=tea ' || fail "list: the running timer is not listed ($(grep -F '[Loupiote] results:' "$LOG" | tail -n 1))"
close_launcher
turn_off_and_on
turn_on
[ "$(timers_in_file)" = 1 ] || fail "restart: the timer was lost ($(cat "$TIMERS_FILE"))"
wait_count 'timer ended: tea' 1 200 || fail "ring: the timer did not ring"
sleep 1.5
[ "$(count 'timer ended: tea')" = 1 ] || fail "ring: the timer rang $(count 'timer ended: tea') times"
wait_file_timers 0 || fail "ring: a timer that rang is still in the file: $(cat "$TIMERS_FILE")"
# The notification the shell holds: its title, its icon and its sound.
shell_eval "import('resource:///org/gnome/shell/ui/main.js').then(m => { globalThis.testMain = m; }); 'ok'" >/dev/null
sleep 0.5
SEEN=$(shell_eval "(function () { const source = globalThis.testMain.messageTray.getSources().find(s => s.title === 'Loupiote'); return source ? source.notifications.map(n => [n.title, n.gicon ? n.gicon.get_names()[0] : '', n.sound ? n.sound._soundName : ''].join('|')).join(';') : 'no source'; })()")
[ "$SEEN" = 'Minuteur terminé|alarm-symbolic|alarm-clock-elapsed' ] || fail "ring: the notification is not the one expected ($SEEN)"
grep -F '[Loupiote] timer ended: tea' "$LOG" | grep -q '(sound)' || fail "ring: the timer did not ask for its sound ($(grep -F '[Loupiote] timer ended: tea' "$LOG"))"
echo "ok: a timer is listed, survives the extension being turned off and on, rings once, and is gone"

# 3. One that ends while the extension is off is said once when it comes back, as late.
open_launcher
ask "timer 3 s eggs"
CLOSED=$(count closed)
press Return
wait_count 'closed' $((CLOSED + 1)) || fail "late: the launcher did not close"
wait_file_timers 1 || fail "late: the timer was not written down"
turn_off_and_on
GONE=$(shell_eval "(function () { const source = globalThis.testMain.messageTray.getSources().find(s => s.title === 'Loupiote'); return source ? 'still there' : 'gone'; })()")
[ "$GONE" = gone ] || fail "off: Loupiote's notifications are still in the shell after the extension was turned off ($GONE)"
sleep 4.5
turn_on
wait_count 'timer ended: eggs (late)' 1 60 || fail "late: a timer that ended while the extension was off was not said"
turn_off_and_on
turn_on
sleep 1
[ "$(count 'timer ended: eggs')" = 1 ] || fail "late: it was said $(count 'timer ended: eggs') times"
grep -F '[Loupiote] timer ended: eggs (late)' "$LOG" | grep -q '(silent)' || fail "late: a timer that rang long ago asked for its sound"
echo "ok: a timer that ended while the extension was off is said once, when it comes back, without a sound"

# 3b. With the setting off, a timer rings without a sound.
gsettings set "$SCHEMA" timer-sound false || fail "could not turn the timer sound off"
open_launcher
ask "timer 2 s mute"
CLOSED=$(count closed)
press Return
wait_count 'closed' $((CLOSED + 1)) || fail "mute: the launcher did not close"
wait_count 'timer ended: mute' 1 200 || fail "mute: the timer did not ring"
grep -F '[Loupiote] timer ended: mute' "$LOG" | grep -q '(silent)' || fail "mute: the timer asked for its sound with the setting off"
gsettings set "$SCHEMA" timer-sound true
echo "ok: the setting turns the sound of a timer off"

# 3c. The screen locks. GNOME turns the extension off for the lock screen and back on at the unlock
# (what the shell does is switch the session to "unlock-dialog" and back): a timer that rang just
# before must still be in the notifications, and the one that rings after joins it in the same list.
waiting() { # waiting: how many sources named Loupiote, and the titles of what they hold
    shell_eval "(function () { const sources = globalThis.testMain.messageTray.getSources().filter(s => s.title === 'Loupiote'); return sources.length + ':' + sources.flatMap(s => s.notifications.map(n => n.title)).join(';'); })()"
}
[ "$(waiting)" = '1:Minuteur terminé' ] || fail "lock: before the lock the notification of the timer is not waiting ($(waiting))"
DISABLINGS=$(count disabling)
shell_eval "globalThis.testMain.sessionMode.pushMode('unlock-dialog'); 'ok'" >/dev/null
wait_count 'disabling' $((DISABLINGS + 1)) 100 || fail "lock: the extension was not turned off for the lock screen"
[ "$(shell_eval "globalThis.testMain.sessionMode.isLocked")" = true ] || fail "lock: the session is not locked"
[ "$(waiting)" = '1:Minuteur terminé' ] || fail "lock: the notification of the timer did not stay while the screen is locked ($(waiting))"
ENABLED=$(count enabled)
shell_eval "globalThis.testMain.sessionMode.popMode('unlock-dialog'); 'ok'" >/dev/null
wait_count 'enabled' $((ENABLED + 1)) 100 || fail "lock: the extension was not turned on again at the unlock"
wait_ext_state "$STATE_ENABLED" || fail "lock: not ENABLED after the unlock (state=$(ext_state))"
[ "$(waiting)" = '1:Minuteur terminé' ] || fail "lock: the notification of the timer is gone after the unlock ($(waiting))"
sleep 0.5
open_launcher
ask "timer 2 s after"
CLOSED=$(count closed)
press Return
wait_count 'closed' $((CLOSED + 1)) || fail "lock: the launcher did not close"
wait_count 'timer ended: after' 1 200 || fail "lock: a timer started after the unlock did not ring"
sleep 0.5
[ "$(waiting)" = '1:Minuteur terminé;Minuteur terminé' ] || fail "lock: the new notification did not join the waiting one in the same list ($(waiting))"
# Turned off the usual way, everything goes, the notification kept through the lock included.
turn_off_and_on
[ "$(waiting)" = '0:' ] || fail "lock: Loupiote's notifications are still in the shell after the extension was turned off ($(waiting))"
turn_on
echo "ok: a lock of the screen keeps the notification of a timer that rang, the next one joins it, and turning the extension off still takes them all"

# 4. The menu of a running timer cancels it.
open_launcher
ask "timer 1 h pizza"
CLOSED=$(count closed)
press Return
wait_count 'closed' $((CLOSED + 1)) || fail "cancel: the launcher did not close"
wait_file_timers 1 || fail "cancel: the timer was not written down"
open_launcher
ask timer
grep -F '[Loupiote] results:' "$LOG" | tail -n 1 | grep -q 'results: 1 first=pizza ' || fail "cancel: the timer is not listed ($(grep -F '[Loupiote] results:' "$LOG" | tail -n 1))"
chord Control_L+k
sleep 0.6
# Nothing to open in the menu of a running timer: Cancel is the first and only action.
press Return
wait_file_timers 0 || fail "cancel: the menu did not cancel the timer: $(cat "$TIMERS_FILE")"
echo "ok: the menu of a running timer cancels it"
# (A confirmation is said, then the window closes by itself.)
sleep 2

kill -0 "$SHELL_PID" 2>/dev/null || fail "the shell died"
[ -z "$(log_errors 'JS ERROR|CRITICAL|\[Loupiote\] .*error')" ] || fail "errors in the log: $(log_errors 'JS ERROR|CRITICAL|\[Loupiote\] .*error' | head -n 6)"
echo "PASS"
