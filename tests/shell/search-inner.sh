#!/bin/sh
# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later
# Runs inside the private D-Bus session started by search.sh. Do not call directly.
set -u

WORK=$1
LOG_FILE=$2
UUID=loupiote@gor3pig.github.io
. "$(dirname "$0")/lib.sh"
SCHEMA=org.gnome.shell.extensions.loupiote
# Budgets for the time from a keystroke to the results being shown (ms), in this VM.
QUERY_BUDGET_MS=50
MEDIAN_BUDGET_MS=16

KEEP_WELCOME=1
SHELL_EXTRA_ARGS=--unsafe-mode
start_shell "$LOG_FILE"
wait_for_extension
gsettings set "$SCHEMA" debug-timings true || fail "could not set debug-timings"
apps_only
ext_call EnableExtension "$UUID" >/dev/null
wait_ext_state "$STATE_ENABLED" || fail "extension not ENABLED (state=$(ext_state))"
start_keys

wait_log() { # wait_log <fixed text> [count] [seconds]: polls until the text appears <count> times
    i=0
    while [ "$i" -lt $((${3:-5} * 20)) ]; do
        [ "$(grep -cF "$1" "$LOG")" -ge "${2:-1}" ] && return 0
        sleep 0.05
        i=$((i + 1))
    done
    return 1
}
clear_entry() { # clear_entry <number of characters>
    n=$1
    while [ "$n" -gt 0 ]; do
        press BackSpace
        n=$((n - 1))
    done
}
type_chip() { # "chip" while the field shows a type of file ("/pdf") before the text
    shell_eval "(function f(a) { const c = a.style_class || ''; if (c.includes('loupiote-type-chip') && !c.includes('date-chip') && a.visible && a.mapped) return 'chip'; for (const k of a.get_children()) { const r = f(k); if (r) return r; } return ''; })(global.stage)"
}
expect_first() { # expect_first <query> <title>: types the query and waits for that top result
    typed "$1"
    wait_log "results: " 1
    wait_log "first=$2 query=$1" || fail "query '$1': expected '$2' first; saw: $(grep -F 'query=' "$LOG" | tail -n 2 | tr '\n' '|')"
    echo "ok: '$1' finds '$2'"
    clear_entry "${#1}"
}

wait_log "search ready" || fail "the search never became ready"

# The welcome line: shown for the first three openings, taken away for good by typing.
welcome_text() { # the text of the welcome line while it shows, else nothing
    shell_eval "(function f(a) { if ((a.style_class || '').includes('loupiote-empty-hint') && a.visible && a.mapped && (a.text || '').includes('?') && (a.text || '').includes('·')) return 'shown'; for (const c of a.get_children()) { const r = f(c); if (r) return r; } return ''; })(global.stage)"
}
welcome_count() { gsettings get "$SCHEMA" welcome-shown 2>/dev/null | tail -n 1; }
OPENED=0
open_once() { # open_once <typing?>: opens the window, says what the welcome line shows, then closes it
    combo
    OPENED=$((OPENED + 1))
    wait_log "[Loupiote] opened" "$OPENED" || fail "the launcher did not open"
    sleep 0.3
    WELCOME=$(welcome_text)
    if [ "$1" = typing ]; then
        typed a
        sleep 0.3
        AFTER=$(welcome_text)
        clear_entry 1
        [ -z "$AFTER" ] || fail "welcome: still shown after typing ('$AFTER')"
    fi
    escape
    wait_log "[Loupiote] closed" "$OPENED" || fail "the launcher did not close"
    sleep 0.2
}
[ "$(welcome_count)" = 0 ] || fail "welcome: the count does not start at 0 (it is $(welcome_count))"
open_once no; FIRST=$WELCOME
[ "$FIRST" = shown ] || fail "welcome: not shown at the first opening ('$FIRST')"
[ "$(welcome_count)" = 1 ] || fail "welcome: the first opening was not counted"
open_once no; [ -n "$WELCOME" ] || fail "welcome: not shown at the second opening"
open_once no; [ -n "$WELCOME" ] || fail "welcome: not shown at the third opening"
open_once no; [ -z "$WELCOME" ] || fail "welcome: shown a fourth time ('$WELCOME')"
[ "$(welcome_count)" = 3 ] || fail "welcome: the count went past 3"
gsettings set "$SCHEMA" welcome-shown 1
open_once typing; [ -n "$WELCOME" ] || fail "welcome: not shown before typing"
[ "$(welcome_count)" = 3 ] || fail "welcome: typing did not end it for good"
open_once no; [ -z "$WELCOME" ] || fail "welcome: back after it was understood ('$WELCOME')"
echo "ok: the welcome line shows for three openings, and typing ends it"
gsettings set "$SCHEMA" welcome-shown 3
combo
OPENED=$((OPENED + 1))
wait_log "[Loupiote] opened" "$OPENED" || fail "the launcher did not open"

# The help: "?" lists what can be typed, and Enter on a line puts its example in the field.
typed '?'
wait_log "query=?" || fail "the help: no answer to '?'"
grep -F "query=?" "$LOG" | grep -q "results: [5-9]" || fail "the help: a list was expected, saw: $(grep -F 'query=?' "$LOG" | tail -n 1)"
grep -F "query=?" "$LOG" | tail -n 1 | grep -q "first=/pdf" || fail "the help: the first line should be the type of file, saw: $(grep -F 'query=?' "$LOG" | tail -n 1)"
CLOSED_BEFORE=$(grep -cF "[Loupiote] closed" "$LOG")
press Return
sleep 0.4
[ "$(grep -cF "[Loupiote] closed" "$LOG")" = "$CLOSED_BEFORE" ] || fail "the help: Enter on a line closed the window"
[ "$(type_chip)" = chip ] || fail "the help: Enter did not put the example in the field (the type of file is not there)"
echo "ok: '?' lists the syntaxes, Enter puts the example in the field and the window stays"
clear_entry 2
sleep 0.3

# Matching: name, keyword, accents, initials.
# A result found by a keyword says so in its subtitle (its name does not contain what was typed).
row_subtitles() { # the subtitles shown, one per line, joined with "|"
    shell_eval "(function f(a, out) { if ((a.style_class || '').split(' ').includes('loupiote-row-subtitle') && a.text) out.push(a.text); a.get_children().forEach(c => f(c, out)); return out; })(global.stage, []).join('|')"
}
first_subtitle() { row_subtitles | cut -d'|' -f1; }
typed zzmark
i=0; until case "$(first_subtitle)" in *"Mot-clé : zzmarker"*) true ;; *) false ;; esac || [ "$i" -ge 40 ]; do sleep 0.1; i=$((i + 1)); done
case "$(first_subtitle)" in *"Mot-clé : zzmarker"*) ;; *) fail "keyword: the result found by its keyword does not say so (got '$(first_subtitle)')" ;; esac
clear_entry 6
typed lou
i=0; until [ -n "$(first_subtitle)" ] || [ "$i" -ge 40 ]; do sleep 0.1; i=$((i + 1)); done
sleep 0.5
case "$(first_subtitle)" in *"Mot-clé"*) fail "keyword: a result found by its name should not say a keyword (got '$(first_subtitle)')" ;; esac
[ -n "$(first_subtitle)" ] || fail "keyword: the search by name shows no row"
clear_entry 3
echo "ok: a result found by a keyword says which; one found by its name does not"

expect_first zzmark "Loupiote Test Marker"
expect_first lou "Loupiote Test Marker"
expect_first fantome "Éditeur Fantôme"
expect_first editeur "Éditeur Fantôme"
expect_first azr "Application Zèbre Rapide"
expect_first zebre "Application Zèbre Rapide"

# Aliases of the user's: the word typed alone brings its application first, even though it is
# nothing like its name; one for an application that is gone says so; the list is read again
# when the setting changes.
gsettings set "$SCHEMA" aliases "[('qz', 'app', 'loupiote-test-zebra.desktop'), ('Oups', 'app', 'removed.desktop')]" || fail "could not set the aliases"
sleep 0.5
expect_first qz "Application Zèbre Rapide"
expect_first QZ "Application Zèbre Rapide"
expect_first oups "Oups"
gsettings set "$SCHEMA" aliases "[('qz', 'app', 'loupiote-test-phantom.desktop')]" || fail "could not change the aliases"
sleep 0.5
expect_first qz "Éditeur Fantôme"
gsettings reset "$SCHEMA" aliases || fail "could not reset the aliases"
sleep 0.5

# Activation with Enter launches the application and records it.
SEEN=$(grep -cF "first=Loupiote Test Marker query=zzmark" "$LOG")
typed zzmark
wait_log "first=Loupiote Test Marker query=zzmark" $((SEEN + 1)) || fail "results for the activation query never came"
press Return
i=0
until [ -e "$WORK/launched" ]; do
    i=$((i + 1))
    [ "$i" -gt 100 ] && fail "Enter did not launch the application"
    sleep 0.05
done
wait_log "[Loupiote] closed" || fail "the launcher stayed open after the activation"
echo "ok: Enter launches the application and closes the launcher"

# The history is written a moment later, to a private file.
HISTORY="$WORK/data/loupiote/frecency.json"
i=0
until [ -s "$HISTORY" ]; do
    i=$((i + 1))
    [ "$i" -gt 100 ] && fail "the history file was not written"
    sleep 0.1
done
grep -q 'apps:loupiote-test-marker.desktop' "$HISTORY" || fail "the history does not mention the application"
[ "$(stat -c %a "$HISTORY")" = 600 ] || fail "the history file is not private (mode $(stat -c %a "$HISTORY"))"
echo "ok: the history is saved, in a private file"

# Recent items appear for an empty query.
combo
wait_log "first=Loupiote Test Marker query= " 1 || wait_log "results: 1 first=Loupiote Test Marker query=" 1 || fail "the used application is not offered as a recent item"
echo "ok: the used application is offered when the query is empty"
escape
wait_log "[Loupiote] closed" 2 || fail "the launcher did not close"

# An application installed while the shell runs is found without restarting.
CHANGES=$(grep -cF 'installed applications changed' "$LOG")
cat >"$WORK/data/applications/loupiote-test-late.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Loupiote Late Arrival
Exec=true
DESKTOP
wait_log 'installed applications changed' $((CHANGES + 1)) 15 || fail "the shell never reported the new application"
combo
wait_log "[Loupiote] opened" 3 || fail "the launcher did not reopen"
expect_first latearr "Loupiote Late Arrival"
CHANGES=$(grep -cF 'installed applications changed' "$LOG")
rm -f "$WORK/data/applications/loupiote-test-late.desktop"
wait_log 'installed applications changed' $((CHANGES + 1)) 15 || fail "the shell never reported the removal"
typed lateX
wait_log "query=lateX" 1 || fail "no answer after the application was removed"
if grep -F "first=Loupiote Late Arrival query=lateX" "$LOG" >/dev/null; then
    fail "a removed application is still offered"
fi
echo "ok: installed and removed applications are noticed"

# Timing. A virtual machine has the odd slow keystroke, so the worst case is shown but
# does not decide: the median must stay within the 16 ms budget and the 90th percentile
# within 50 ms.
grep 'perf query to results:' "$LOG" | sed -n 's/.*results: \([0-9.]*\) ms.*/\1/p' | sort -n >"$LOG.q"
COUNT=$(wc -l <"$LOG.q")
[ "$COUNT" -gt 0 ] || fail "no timing was recorded"
MEDIAN=$(sed -n "$(((COUNT + 1) / 2))p" "$LOG.q")
P90=$(sed -n "$(((COUNT * 9 + 9) / 10))p" "$LOG.q")
WORST=$(tail -n 1 "$LOG.q")
echo "keystroke to results (this VM): median ${MEDIAN} ms, 90th percentile ${P90} ms, worst ${WORST} ms (median budget ${MEDIAN_BUDGET_MS} ms, 90th percentile budget ${QUERY_BUDGET_MS} ms)"
awk -v v="$MEDIAN" -v b="$MEDIAN_BUDGET_MS" 'BEGIN { exit !(v + 0 <= b + 0) }' || fail "the median is above ${MEDIAN_BUDGET_MS} ms"
awk -v v="$P90" -v b="$QUERY_BUDGET_MS" 'BEGIN { exit !(v + 0 <= b + 0) }' || fail "the 90th percentile is above ${QUERY_BUDGET_MS} ms"

ERRORS=$(grep -ciE "$EXTENSION_ERROR_PATTERN" "$LOG" || true)
echo "log lines mentioning an error about the extension: $ERRORS"
if [ "$ERRORS" -gt 0 ]; then
    grep -iE "$EXTENSION_ERROR_PATTERN" "$LOG" | head -20
    fail "errors found in the shell log"
fi
echo "PASS"
