#!/bin/sh
# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later
# Runs inside the private D-Bus session started by files.sh. Do not call directly.
set -u

WORK=$1
LOG_FILE=$2
UUID=loupiote@gor3pig.github.io
. "$(dirname "$0")/lib.sh"
# Budget for the time from a keystroke to the file results being shown (ms), in this VM.
FILES_BUDGET_MS=400

# The test shell starts in the overview and this test leaves it there: Loupiote is used over the
# overview, which is also what a preview must cope with (the keyboard must go to its window).
start_shell "$LOG_FILE"
# The stand-in index also speaks for the indexer, from a file this test writes.
INDEX_MINER_FILE="$WORK/miner-state"
export INDEX_MINER_FILE
echo 'Idle|1' >"$INDEX_MINER_FILE"
start_index_service
wait_for_extension
gsettings set org.gnome.shell.extensions.loupiote debug-timings true || fail "could not set debug-timings"
# GNOME offers Log Out only with several accounts or sessions, or when this asks it to: the test
# must not depend on the accounts of the machine it runs on.
gsettings set org.gnome.shell always-show-log-out true || fail "could not show Log Out"
ext_call EnableExtension "$UUID" >/dev/null
wait_ext_state "$STATE_ENABLED" || fail "extension not ENABLED (state=$(ext_state))"
start_keys

wait_log() { # wait_log <fixed text> [count] [seconds]
    i=0
    while [ "$i" -lt $((${3:-5} * 20)) ]; do
        [ "$(grep -cF "$1" "$LOG")" -ge "${2:-1}" ] && return 0
        sleep 0.05
        i=$((i + 1))
    done
    return 1
}
clear_entry() {
    n=$1
    while [ "$n" -gt 0 ]; do
        press BackSpace
        n=$((n - 1))
    done
}

# ---- Helpers ----

# chip_info: "<number of chips> <index of the checked one>" ("hidden" when the row is not shown).
chip_info() {
    shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-chips')) { const k = a.get_children(); return a.visible ? k.length + ' ' + k.findIndex(c => c.checked) : 'hidden'; } for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)"
}
# chip_center <index>: where to click to hit that chip.
chip_center() {
    shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-chips')) { const c = a.get_children()[$1]; const [x, y] = c.get_transformed_position(); const [w, h] = c.get_transformed_size(); return Math.round(x + w / 2) + ' ' + Math.round(y + h / 2); } for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)"
}
empty_hint_shown() {
    shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-empty-hint')) return String(a.visible); for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)"
}
help_text() {
    shell_eval "(function() { let bar = null; (function w(a) { if (bar) return; if ((a.style_class || '') === 'loupiote-help-bar') { bar = a; return; } a.get_children().forEach(w); })(global.stage); if (!bar || !bar.visible || !bar.mapped) return 'hidden'; return bar.get_children().filter(p => p.get_n_children() > 0).map(p => p.get_children().map(l => l.text).join(' ')).join(' · '); })()"
}
empty_hint_text() {
    shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-empty-hint')) return a.visible ? a.text : 'hidden'; for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)"
}
# wait_last <regex>: the most recent "results:" line of the log matches it (polls for 4 s).
wait_last() {
    i=0
    while [ "$i" -lt 80 ]; do
        grep -F '[Loupiote] results:' "$LOG" | tail -n 1 | grep -qE "$1" && return 0
        sleep 0.05
        i=$((i + 1))
    done
    return 1
}
last_results() { grep -F '[Loupiote] results:' "$LOG" | tail -n 1 | sed 's/.*results: //'; }
# The menu of actions is GNOME's own (a popup menu over the window).
# menu_state: "hidden", or "<number of actions> <index highlighted> <labels>".
menu_state() {
    shell_eval "(function() { let bp = null; (function f(a) { if (bp) return; if ((a.style_class || '').includes('loupiote-context-menu')) { bp = a; return; } a.get_children().forEach(f); })(global.stage); const m = bp && bp._delegate; if (!m || !m.isOpen) return 'hidden'; const rows = m._getMenuItems().filter(i => i.reactive && i.label); const f = global.stage.key_focus; return rows.length + ' ' + rows.findIndex(i => f && (i === f || i.contains(f))) + ' ' + rows.map(i => i.label.text).join(';'); })()"
}
# context_menus: how many of the launcher's menus exist (shown or not): none once one is closed.
context_menus() {
    shell_eval "(function() { let n = 0; (function f(a) { if ((a.style_class || '').includes('loupiote-context-menu')) n++; a.get_children().forEach(f); })(global.stage); return String(n); })()"
}
# focus_in_field: whether the keyboard is in the search field.
focus_in_field() {
    shell_eval "(function() { const f = global.stage.key_focus; let p = f; while (p) { if ((p.style_class || '').includes('loupiote-entry')) return 'yes'; p = p.get_parent(); } return 'no'; })()"
}
results_visible() {
    shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-results-view')) return String(a.visible); for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)"
}
confirmation_shown() {
    shell_eval "(function find(a) { if (a.style_class === 'loupiote-menu-confirmation' && a.mapped) return 'yes'; for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage) || 'no'"
}
clipboard_text() {
    shell_eval "(function() { globalThis.clipValue = '?'; imports.gi.St.Clipboard.get_default().get_text(imports.gi.St.ClipboardType.CLIPBOARD, (c, t) => { globalThis.clipValue = t; }); return 'asked'; })()" >/dev/null
    sleep 0.4
    shell_eval "String(globalThis.clipValue)"
}
launcher_closed_count() { grep -cF "[Loupiote] closed" "$LOG"; }
reopen_launcher() {
    OPENED_NOW=$(grep -cF "[Loupiote] opened" "$LOG")
    combo
    wait_log "[Loupiote] opened" $((OPENED_NOW + 1)) || fail "the launcher did not reopen"
    sleep 0.4
}
# selected_row: the title of the highlighted result, or "none".
selected_row() {
    shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-row') && a.has_style_pseudo_class && a.has_style_pseudo_class('selected')) return (function t(b) { if ((b.style_class || '').includes('loupiote-row-title')) return b.get_children().map(c => c.text || '').join(''); for (const c of b.get_children()) { const r = t(c); if (r) return r; } return ''; })(a) || 'untitled'; for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage) || 'none'"
}
type_label() {
    shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-type-chip')) return a.visible ? a.text : 'hidden'; for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)"
}
# menu_highlighted: the label of the highlighted action. menu_go <label>: Down until it is highlighted.
menu_highlighted() {
    state=$(menu_state)
    index=${state#* }; index=${index%% *}
    case "$index" in ''|*[!0-9]*) return ;; esac
    printf '%s\n' "${state#* * }" | cut -d';' -f$((index + 1))
}
menu_go() {
    n=0
    while [ "$n" -lt 12 ] && [ "$(menu_highlighted)" != "$1" ]; do press Down; sleep 0.1; n=$((n + 1)); done
    [ "$(menu_highlighted)" = "$1" ]
}

# menu_separators: how many lines divide the actions into families (the one under the heading aside).
menu_separators() {
    shell_eval "(function() { let bp = null; (function f(a) { if (bp) return; if ((a.style_class || '').includes('loupiote-context-menu')) { bp = a; return; } a.get_children().forEach(f); })(global.stage); const m = bp && bp._delegate; if (!m || !m.isOpen) return 'hidden'; const items = m._getMenuItems(); return String(items.filter((i, n) => n > 1 && i.constructor.name.includes('Separator')).length); })()"
}

# menu_row_center <index>: where to click to hit that action.
# result_row_center <index>: where to click to hit that row of results; result_row_title <index>: its title.
result_row_center() {
    shell_eval "(function() { const rows = []; (function walk(a) { if (a.style_class === 'loupiote-row' && a.visible) rows.push(a); a.get_children().forEach(walk); })(global.stage); const c = rows[$1]; if (!c) return ''; const [x, y] = c.get_transformed_position(); const [w, h] = c.get_transformed_size(); return Math.round(x + w / 2) + ' ' + Math.round(y + h / 2); })()"
}
menu_title() {
    shell_eval "(function() { let bp = null; (function f(a) { if (bp) return; if ((a.style_class || '').includes('loupiote-context-menu')) { bp = a; return; } a.get_children().forEach(f); })(global.stage); const m = bp && bp._delegate; if (!m || !m.isOpen) return 'none'; const h = m._getMenuItems().find(i => (i.style_class || '').includes('loupiote-context-heading')); if (!h) return 'none'; const labels = []; (function w(a) { if (a instanceof imports.gi.St.Label) labels.push(a.get_text()); a.get_children().forEach(w); })(h); return labels.join(' | '); })()"
}
# escape_preview <count of "back" before>: Escape to the preview until it is closed. Just after it
# opens, the previewer may not handle keys yet and ignores an Escape: then another is sent (four at most).
escape_preview() {
    tries=0
    while [ "$tries" -lt 4 ]; do
        escape
        wait_log "back from the preview" $(($1 + 1)) 1 && return 0
        tries=$((tries + 1))
    done
    return 1
}
menu_row_center() {
    shell_eval "(function() { let bp = null; (function f(a) { if (bp) return; if ((a.style_class || '').includes('loupiote-context-menu')) { bp = a; return; } a.get_children().forEach(f); })(global.stage); const m = bp && bp._delegate; if (!m || !m.isOpen) return ''; const rows = m._getMenuItems().filter(i => i.reactive && i.label); const c = rows[$1]; if (!c) return ''; const [x, y] = c.get_transformed_position(); const [w, h] = c.get_transformed_size(); return Math.round(x + w / 2) + ' ' + Math.round(y + h / 2); })()"
}
# wait_menu: until the menu is shown (the actions are listed first), two seconds at most.
wait_menu() {
    i=0; while [ "$i" -lt 20 ] && [ "$(menu_state)" = hidden ]; do sleep 0.1; i=$((i + 1)); done
    [ "$(menu_state)" != hidden ]
}

# ---- Parts: each can run alone (FILES_PARTS="menu calc"; empty: all of them) ----
part() {
    [ -z "${FILES_PARTS:-}" ] && return 0
    case " $FILES_PARTS " in *" $1 "*) return 0 ;; esac
    return 1
}
# fresh_start: the window open, the field empty (no type label), no menu, All chosen, the usual
# keyboard layout: whatever the part before it left.
# The window is asked about, not guessed from the log: after the races a close may still be under way.
launcher_shown() {
    shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-overlay')) return a.visible && a.opacity === 255 ? 'yes' : 'no'; for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage) || 'no'"
}
fresh_start() {
    gsettings reset org.gnome.desktop.input-sources sources 2>/dev/null || true
    sleep 0.5
    if [ "$(launcher_shown)" != yes ]; then
        reopen_launcher
    fi
    [ "$(launcher_shown)" = yes ] || fail "the launcher is not shown at the start of a part ($(launcher_shown))"
    [ "$(menu_state)" = hidden ] || escape
    clear_entry 30
    chord Control_L+0
    sleep 0.4
}

wait_log "search ready: apps, files" || fail "both providers did not start"
combo
# The first keys of a session may be lost while the key helper settles in on a loaded machine: the
# shortcut is pressed again once, then the window must open.
if ! wait_log "[Loupiote] opened"; then
    combo
    wait_log "[Loupiote] opened" 1 10 || fail "the launcher did not open"
fi

if part basics; then
fresh_start
# Three visible quokka files (the hidden folder and node_modules are excluded): 3 results,
# never 4 or more. No installed application is called "quokka", so the count does not
# depend on the machine.
typed quok
# The line of "quok" itself: a letter typed on the way may give 3 results too ("q" finds three Settings panels on GNOME 50).
i=0
until grep -qE "results: 3 first=.* query=quok$" "$LOG" || [ "$i" -ge 160 ]; do sleep 0.05; i=$((i + 1)); done
grep -qE "results: 3 first=.* query=quok$" "$LOG" || fail "expected 3 results for 'quok'; saw: $(grep -F 'query=quok' "$LOG" | tail -n 2 | tr '\n' '|')"
grep -E "results: 3 first=[Qq]uokka.* query=quok" "$LOG" >/dev/null || fail "the best result is not one of the quokka files"
if grep -E "results: [4-9] .*query=quok" "$LOG" >/dev/null; then
    fail "hidden or excluded files were shown"
fi
echo "ok: files are found, hidden and excluded folders are left out"
# The icon of a row and its text are apart (measured on screen: the space is the box's, not the button's).
GAP=$(shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-row-content') && a.visible) { const [icon, text] = a.get_children(); return String(Math.round(text.x - (icon.x + icon.width))); } for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage) || 'none'")
[ "$GAP" = 12 ] || fail "a row's icon and text should be 12 px apart, they are $GAP"
echo "ok: a row's icon and text are 12 px apart"
clear_entry 4

# Applications and files side by side, applications first.
typed factu
wait_log "results: 2 first=Facture Express query=factu" 1 8 || fail "expected the application and the file for 'factu'; saw: $(grep -F 'query=factu' "$LOG" | tail -n 2 | tr '\n' '|')"
echo "ok: an application and a file for the same word are both shown"

# Tab moves between sections: from the top hit (the application) to the files, and back with Shift+Tab.
press Tab
wait_log "selected: files:file:///home/tester/Documents/Facture" 1 || fail "Tab did not move to the files section"
press ISO_Left_Tab
wait_log "selected: " 2 || fail "Shift+Tab did not select anything"
grep 'selected: ' "$LOG" | tail -n 1 | grep -qF "selected: apps:loupiote-test-facture.desktop" || fail "Shift+Tab did not come back to the top hit"
echo "ok: Tab and Shift+Tab move between sections"
fi

if part categories; then
fresh_start
# Categories: chips under the field, Ctrl+0/1/2 and a click choose where the search goes.
typed factu
wait_last 'results: 2 first=Facture Express query=factu' || fail "categories: the application and the file were not found (last: $(last_results))"

[ "$(chip_info)" = "7 0" ] || fail "categories: expected 7 chips with the first checked, got '$(chip_info)'"
echo "ok: the chips are there (All, Applications, Files, Calculator, System), All is chosen"
chord Control_L+2
wait_last 'results: 1 first=Facture m.* query=factu' || fail "Ctrl+2 did not restrict to files (last: $(last_results))"
[ "$(chip_info)" = "7 2" ] || fail "Ctrl+2 did not check the Files chip ('$(chip_info)')"
chord Control_L+1
wait_last 'results: 1 first=Facture Express query=factu' || fail "Ctrl+1 did not restrict to applications (last: $(last_results))"
[ "$(chip_info)" = "7 1" ] || fail "Ctrl+1 did not check the Applications chip ('$(chip_info)')"
chord Control_L+0
wait_last 'results: 2 first=Facture Express query=factu' || fail "Ctrl+0 did not bring everything back (last: $(last_results))"
[ "$(chip_info)" = "7 0" ] || fail "Ctrl+0 did not check the All chip ('$(chip_info)')"
echo "ok: Ctrl+2 files only, Ctrl+1 applications only, Ctrl+0 everything"
chord Control_L+7
sleep 0.4
[ "$(chip_info)" = "7 0" ] || fail "Ctrl+7 changed the category although there is no seventh source ('$(chip_info)')"
[ "$(wc -l <"$WORK/closed-count" 2>/dev/null || echo 0)" = 0 ] || true
echo "ok: a digit with no source behind it does nothing"

CLOSED_BEFORE=$(grep -cF "[Loupiote] closed" "$LOG")
set -- $(chip_center 2)
pointer "$1" "$2"
sleep 0.3
click
wait_last 'results: 1 first=Facture m.* query=factu' || fail "a click on the Files chip did not restrict to files (last: $(last_results))"
[ "$(chip_info)" = "7 2" ] || fail "the click did not check the Files chip ('$(chip_info)')"
[ "$(grep -cF "[Loupiote] closed" "$LOG")" = "$CLOSED_BEFORE" ] || fail "a click on a chip closed the launcher"
typed ab
sleep 0.3
[ "$(entry_text_length)" = 7 ] || fail "after a click on a chip the keyboard does not reach the field ($(entry_text_length) characters, expected 7)"
clear_entry 2
echo "ok: a click on a chip works, keeps the window open and the keyboard in the field"

clear_entry 5
sleep 0.5
[ "$(empty_hint_shown)" = true ] || fail "an empty field with Files chosen shows no hint about typing"
typed quok
wait_last 'results: 3 first=.*query=quok' || fail "files not found with the Files category (last: $(last_results))"
[ "$(empty_hint_shown)" = false ] || fail "the empty-field hint stays once something is typed"
chord Control_L+1
wait_last 'results: 0 first=- query=quok' || fail "applications only should find no quokka (last: $(last_results))"
sleep 0.3
[ "$(empty_hint_text)" = "Aucun résultat pour « quok »" ] || fail "nothing found, the window does not say so ('$(empty_hint_text)')"
echo "ok: the empty-field hint shows only for an empty field; nothing found is said; a category finds only its own results"

# Every opening starts on All again.
escape
sleep 0.2
escape
wait_log "[Loupiote] closed" $((CLOSED_BEFORE + 1)) || fail "the launcher did not close"
sleep 0.4
combo
wait_log "[Loupiote] opened" 2 || fail "the launcher did not reopen"
sleep 0.4
[ "$(chip_info)" = "7 0" ] || fail "reopening did not start on All ('$(chip_info)')"
[ "$(empty_hint_shown)" = false ] || fail "the hint shows on a fresh opening"
echo "ok: reopening starts on All"
typed quok
wait_last 'results: 3 first=.*query=quok' || fail "the search after reopening still restricted (last: $(last_results))"
clear_entry 4

# A French keyboard: the digit row types & é " ... unshifted, the shortcuts must still be the keys
# in the positions of 1, 2, 3 (read by position, not by symbol).
gsettings set org.gnome.desktop.input-sources sources "[('xkb', 'fr')]" || fail "could not set the French layout"
i=0
while [ "$i" -lt 40 ]; do
    send "code 3"
    sleep 0.15
    [ "$(entry_text_length)" = 1 ] && break
    i=$((i + 1))
done
FIELD=$(shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-entry') && a.get_text) return a.get_text(); for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)")
case "$FIELD" in
    "2") fail "the test shell did not switch to the French layout (the key typed '2')" ;;
    "") fail "the key typed nothing" ;;
esac
echo "ok: the French layout is active (the key in the position of 2 types '$FIELD')"
clear_entry 1
chord Control_L+0
sleep 0.3
send "code Control_L+3"
sleep 0.5
[ "$(chip_info)" = "7 2" ] || fail "Ctrl and the key in the position of 2 did not choose Files on a French keyboard ('$(chip_info)')"
send "code Control_L+2"
sleep 0.5
[ "$(chip_info)" = "7 1" ] || fail "Ctrl and the key in the position of 1 did not choose Applications on a French keyboard ('$(chip_info)')"
echo "ok: on a French keyboard the shortcuts are the digit-row keys, whatever they type"
gsettings reset org.gnome.desktop.input-sources sources
chord Control_L+0
sleep 0.3

# The menu of actions (Ctrl+K) of the selected result.
fi

if part system; then
fresh_start
# The System source: Settings panels and the shell's own actions. What ends the session is never
# chosen for the user.
clear_entry 8
typed "panneau loupiote"
wait_last 'results: 1 first=Panneau Loupiote de test query=panneau loupiote' || fail "the test panel was not found (last: $(last_results))"
sleep 0.3
[ "$(selected_row)" != none ] || fail "system: an ordinary panel should be selected for the user"
CLOSED_SYS=$(launcher_closed_count)
rm -f "$WORK/panel-ran"
press Return
wait_log "[Loupiote] closed" $((CLOSED_SYS + 1)) || fail "system: the window did not close after Enter on a panel"
i=0; while [ ! -e "$WORK/panel-ran" ] && [ "$i" -lt 60 ]; do sleep 0.1; i=$((i + 1)); done
[ -e "$WORK/panel-ran" ] || fail "system: opening the panel did not run its launcher"
echo "ok: a Settings panel is found by its name, and Enter opens it after the window closes"
# The same through the menu (Ctrl+K, then Open): the window is gone before the panel is opened.
sleep 0.4
reopen_launcher
typed "panneau loupiote"
wait_last 'results: 1 first=Panneau Loupiote de test query=panneau loupiote' || fail "the test panel was not found again (last: $(last_results))"
CLOSED_SYS=$(launcher_closed_count)
ACTIVATED=$(grep -cF '[Loupiote] activating ' "$LOG")
rm -f "$WORK/panel-ran"
chord Control_L+k
wait_menu || fail "system: Ctrl+K did not open the menu"
press Return
wait_log "[Loupiote] closed" $((CLOSED_SYS + 1)) || fail "system: the window did not close after Open in the menu"
i=0; while [ ! -e "$WORK/panel-ran" ] && [ "$i" -lt 60 ]; do sleep 0.1; i=$((i + 1)); done
[ -e "$WORK/panel-ran" ] || fail "system: Open in the menu did not open the panel"
[ "$(grep -cF '[Loupiote] activating ' "$LOG")" = $((ACTIVATED + 1)) ] &&
    grep -F '[Loupiote] activating ' "$LOG" | tail -n 1 | grep -qF '(window closed first)' ||
    fail "system: Open in the menu did not run the panel the usual way, once the window was closed"
echo "ok: Open in the menu of a panel also closes the window first"
sleep 0.4
reopen_launcher
typed "wifi"
wait_last 'results: 1 first=Wi-Fi query=wifi' || fail "the Wi-Fi panel was not found (last: $(last_results))"
chord Control_L+5
sleep 0.5
[ "$(chip_info)" = "7 5" ] || fail "Ctrl+5 did not check the System chip ('$(chip_info)')"
wait_last 'results: 1 first=Wi-Fi query=wifi' || fail "the System category lost the panel (last: $(last_results))"
chord Control_L+0
clear_entry 4
echo "ok: the System category"

# Logging out is offered but never selected for the user; Enter does nothing until an arrow chooses it.
typed "deconnecter"
wait_last 'results: 1 first=Fermer la session query=deconnecter' || fail "the log out action was not found (last: $(last_results))"
sleep 0.4
[ "$(selected_row)" = none ] || fail "system: log out was selected for the user ('$(selected_row)')"
[ "$(help_text)" = 'Choisir ↓' ] || fail "system: the bar does not say to use the arrow when log out is not chosen ('$(help_text)')"
CLOSED_SYS=$(launcher_closed_count)
press Return
sleep 0.6
[ "$(launcher_closed_count)" = "$CLOSED_SYS" ] || fail "system: Enter acted on a result that was not chosen"
press Down
sleep 0.3
[ "$(selected_row)" = "Fermer la session" ] || fail "system: the down arrow did not choose log out ('$(selected_row)')"
[ "$(help_text)" = 'Ouvrir Entrée' ] || fail "system: the bar did not go back to Open once log out was chosen ('$(help_text)')"
echo "ok: an action that ends the session is never chosen for the user; Enter does nothing until an arrow does"

# Locking is not drastic: it is chosen like any result (and not run here: it would lock the test shell).
clear_entry 11
typed "verrouiller"
wait_last 'results: 2 first=Verrouiller' || fail "the lock action was not found (last: $(last_results))"
sleep 0.4
[ "$(selected_row)" != none ] || fail "system: the lock action should be selected like an ordinary result"
echo "ok: locking the screen is chosen like an ordinary result"
clear_entry 12
sleep 0.3
fi

if part preview; then
fresh_start
# The preview: Space on a file chosen with the arrows steps aside for GNOME's previewer (the real
# one, on this private bus), and the window comes back as it was when the preview is closed.
clear_entry 8
typed rapport
wait_last 'results: 1 first=rapport' || fail "the real file was not found (last: $(last_results))"
typed " "
sleep 0.3
[ "$(entry_text_length)" = 8 ] || fail "preview: Space before any arrow should type a space ($(entry_text_length) characters, expected 8)"
press BackSpace
wait_last 'results: 1 first=rapport.* query=rapport$' || fail "results did not come back (last: $(last_results))"
case "$(help_text)" in *"Aperçu Ctrl+Y"*) ;; *) fail "preview: before an arrow, the help does not give Ctrl+Y for the preview ('$(help_text)')" ;; esac
press Down
sleep 0.3
case "$(help_text)" in *"Aperçu Espace"*) ;; *) fail "preview: the help does not say that Space previews the chosen file ('$(help_text)')" ;; esac
HIDDEN=$(grep -cF "hidden for the preview" "$LOG")
BACK=$(grep -cF "back from the preview" "$LOG")
# overlay_state: "<parent> <visible> <opacity> <reactive>" of Loupiote's window.
overlay_state() {
    shell_eval "(function() { let o = null; (function f(a) { if ((a.style_class || '').includes('loupiote-overlay')) o = a; else a.get_children().forEach(f); })(global.stage); if (!o) return 'none'; return [o.get_parent() === global.window_group ? 'windows' : 'shell', o.visible, o.opacity, o.reactive].join(' '); })()"
}
# Started cold, the previewer can take seconds to show its window: it is held for two seconds as
# soon as it starts (stopped, then let go), like a slow first start.
pkill -f "libexec/org[.]gnome[.]NautilusPreviewer" 2>/dev/null
(
    i=0
    while [ "$i" -lt 300 ]; do
        PID=$(pgrep -f "libexec/org[.]gnome[.]NautilusPreviewer" | head -n 1)
        if [ -n "$PID" ]; then
            kill -STOP "$PID"
            sleep 2
            kill -CONT "$PID"
            echo held > "$WORK/previewer-held"
            break
        fi
        sleep 0.01
        i=$((i + 1))
    done
) &
HOLD=$!
typed " "
wait_log "hidden for the preview" $((HIDDEN + 1)) || fail "preview: Space on a chosen file did not step aside"
# Hidden at once, before the preview's window exists: whenever it comes, nothing of Loupiote is over it.
[ "$(overlay_state)" = "shell false 255 true" ] || fail "preview: Loupiote should be hidden as soon as the preview is asked for ('$(overlay_state)')"
wait "$HOLD"
[ -f "$WORK/previewer-held" ] || fail "preview: the previewer was not held, the slow start was not tried"
rm -f "$WORK/previewer-held"
echo "preview: previewer held 2 s as it started"
echo "preview: $(grep -F 'previewer' "$LOG" | tail -n 1 | sed 's/.*\[Loupiote\] //')"
i=0
while [ "$i" -lt 50 ]; do
    shell_eval "global.get_window_actors().map(a => a.meta_window.get_wm_class()).join(',')" | grep -qi previewer && break
    sleep 0.2
    i=$((i + 1))
done
echo "preview: windows now: $(shell_eval "global.get_window_actors().map(a => a.meta_window.get_wm_class()).join(',')")"
# The window gets the keyboard soon after it shows, even after a slow start (held 2 s above): up to 8 s.
i=0
while [ "$i" -lt 40 ]; do
    FOCUSED=$(shell_eval "String(global.display.focus_window?.get_wm_class() ?? 'none')")
    [ "$FOCUSED" = org.gnome.NautilusPreviewer ] && break
    sleep 0.2
    i=$((i + 1))
done
echo "preview: keyboard focus on $FOCUSED"
[ "$FOCUSED" = org.gnome.NautilusPreviewer ] || fail "preview: the preview window did not get the keyboard"
# Loupiote stays hidden the whole time the preview is on screen.
[ "$(overlay_state)" = "shell false 255 true" ] || fail "preview: Loupiote should stay hidden during the preview ('$(overlay_state)')"
echo "ok: Loupiote is hidden as soon as the preview is asked for, and a slow preview still gets the keyboard"
[ -z "${PREVIEW_SHOT:-}" ] || shell_eval "(function() { const s = new imports.gi.Shell.Screenshot(); const f = imports.gi.Gio.File.new_for_path('$PREVIEW_SHOT').replace(null, false, 0, null); s.screenshot(false, f, () => f.close(null)); return 'asked'; })()" >/dev/null
[ -z "${PREVIEW_SHOT:-}" ] || sleep 1
sleep 0.5
escape_preview "$BACK" || fail "preview: the window did not come back after the preview (grab: $(shell_eval "(function() { const g = global.stage.get_grab_actor(); return (!g || g === global.stage) ? 'none' : (g.style_class || g.constructor.name); })()"); key focus: $(shell_eval "String(global.stage.key_focus?.constructor?.name ?? 'none') + ' ' + String(global.stage.key_focus?.style_class ?? '')"); windows: $(shell_eval "global.get_window_actors().map(a => a.meta_window.get_wm_class()).join(',')"); focus: $(shell_eval "String(global.display.focus_window?.get_wm_class() ?? 'none')"); log: $(grep -F '[Loupiote] preview' "$LOG" | tail -n 3 | sed 's/.*\[Loupiote\] //' | tr '\n' ';'))"
grep -F "back from the preview" "$LOG" | tail -n 1 | sed 's/.*\[Loupiote\] /preview: /'
# Back over the windows, opaque and within reach of the pointer.
BACK_STATE=$(shell_eval "(function() { let o = null; (function f(a) { if ((a.style_class || '').includes('loupiote-overlay')) o = a; else a.get_children().forEach(f); })(global.stage); return [o.get_parent() === global.window_group ? 'windows' : 'shell', o.opacity, o.reactive].join(' '); })()")
[ "$BACK_STATE" = "shell 255 true" ] || fail "preview: the window did not come back over the windows, opaque and within reach ('$BACK_STATE')"
sleep 0.4
[ "$(entry_text_length)" = 7 ] || fail "preview: the search was not kept ($(entry_text_length) characters, expected 7)"
echo "ok: Space on a file chosen with the arrows shows the preview; the window comes back with the same search"

# Ctrl+Y works without the arrows; the shortcut of Loupiote during a preview opens it fresh, and the
# end of that preview does not bring the old search back.
HIDDEN=$(grep -cF "hidden for the preview" "$LOG")
BACK=$(grep -cF "back from the preview" "$LOG")
OPENED_NOW=$(grep -cF "[Loupiote] opened" "$LOG")
chord Control_L+y
wait_log "hidden for the preview" $((HIDDEN + 1)) || fail "preview: Ctrl+Y did not show the preview"
sleep 1
combo
wait_log "[Loupiote] opened" $((OPENED_NOW + 1)) || fail "preview: the shortcut did not open the launcher during the preview"
sleep 0.4
[ "$(entry_text_length)" = 0 ] || fail "preview: the launcher opened during a preview should start empty"
escape
sleep 0.5
shell_eval "global.get_window_actors().filter(a => a.meta_window.get_wm_class() === 'org.gnome.NautilusPreviewer').forEach(a => a.meta_window.delete(global.get_current_time())); 'closed'" >/dev/null
sleep 1.5
[ "$(grep -cF "back from the preview" "$LOG")" = "$BACK" ] || fail "preview: the old search came back after the launcher had been opened again"
echo "ok: Ctrl+Y previews; opening Loupiote during a preview starts fresh and nothing comes back afterwards"
# A preview already on screen when another is asked for: it shows the new file without saying it
# became visible. The window must stay out of the way until that preview is closed.
reopen_launcher
typed rapport
wait_last 'results: 1 first=rapport' || fail "results did not come back (last: $(last_results))"
HIDDEN=$(grep -cF "hidden for the preview" "$LOG")
BACK=$(grep -cF "back from the preview" "$LOG")
chord Control_L+y
wait_log "hidden for the preview" $((HIDDEN + 1)) || fail "preview: Ctrl+Y did not show the first preview"
sleep 1.5
combo
sleep 0.6
typed rapport
wait_last 'results: 1 first=rapport' || fail "results did not come back during the preview (last: $(last_results))"
chord Control_L+y
wait_log "hidden for the preview" $((HIDDEN + 2)) || fail "preview: Ctrl+Y did not step aside for the preview already shown"
sleep 6
[ "$(grep -cF "back from the preview" "$LOG")" = "$BACK" ] || fail "preview: the window came back while the preview was still on screen"
shell_eval "global.get_window_actors().filter(a => a.meta_window.get_wm_class() === 'org.gnome.NautilusPreviewer').forEach(a => a.meta_window.delete(global.get_current_time())); 'closed'" >/dev/null
wait_log "back from the preview" $((BACK + 1)) || fail "preview: the window did not come back once the preview already shown was closed"
echo "ok: with a preview already on screen, the window waits for it to be closed"
clear_entry 8
CLOSED_PV=$(launcher_closed_count)
escape
wait_log "[Loupiote] closed" $((CLOSED_PV + 1)) || fail "preview: Escape did not close the window afterwards"
sleep 0.4
reopen_launcher
typed rapport
wait_last 'results: 1 first=rapport' || fail "results did not come back (last: $(last_results))"
HIDDEN=$(grep -cF "hidden for the preview" "$LOG")
BACK=$(grep -cF "back from the preview" "$LOG")
chord Control_L+k
wait_menu || fail "preview: Ctrl+K did not open the menu"
press Down
press Down
sleep 0.2
press Return
wait_log "hidden for the preview" $((HIDDEN + 1)) || fail "preview: the menu's Preview did not show the preview"
sleep 1
escape_preview "$BACK" || fail "preview: the window did not come back after a preview from the menu"
sleep 0.4
[ "$(menu_state)" = hidden ] || fail "preview: the menu was still shown after coming back"
[ "$(entry_text_length)" = 7 ] || fail "preview: the search was not kept after a preview from the menu"
echo "ok: Preview in the menu works the same way"
clear_entry 8
sleep 0.3
fi

if part types; then
fresh_start
# The type filter: "/" lists the types; one chosen becomes a label in the field and restricts the
# search to files of that type; Backspace at the start takes it away; "/etc/hosts" is just text.
clear_entry 12
typed "/"
wait_last 'results: 8 first=Images query=/' || fail "type filter: '/' did not list the eight types (last: $(last_results))"
press Down
press Down
sleep 0.3
press Return
sleep 0.6
[ "$(type_label)" = PDF ] || fail "type filter: choosing PDF did not put the label in the field ('$(type_label)')"
[ "$(entry_text_length)" = 0 ] || fail "type filter: the field should hold only the words ($(entry_text_length) characters)"
[ "$(chip_info)" = "7 2" ] || fail "type filter: the Files category was not chosen with the type ('$(chip_info)')"
typed quok
wait_last 'results: 0 first=- query=/pdf quok' || fail "type filter: /pdf quok should find nothing: the quokka files are images and documents (last: $(last_results))"
clear_entry 4
typed facture
wait_last 'results: 1 first=Facture mars.pdf query=/pdf facture' || fail "type filter: /pdf facture did not find only the PDF (last: $(last_results))"
echo "ok: '/' lists the types; PDF chosen becomes a label and only PDF files are found"
clear_entry 7
sleep 0.3
press BackSpace
sleep 0.5
[ "$(type_label)" = hidden ] || fail "type filter: Backspace at the start did not take the type away ('$(type_label)')"
[ "$(chip_info)" = "7 0" ] || fail "type filter: the category did not come back to All ('$(chip_info)')"
typed "/images quok"
wait_last 'results: 1 first=quokka-photo.png query=/images quok' || fail "type filter: typing /images quok did not find only the image (last: $(last_results))"
[ "$(type_label)" = Images ] || fail "type filter: typing '/images ' did not make the label ('$(type_label)')"
clear_entry 4
typed "zzqq"
wait_last 'results: 0 first=- query=/images zzqq' || fail "type filter: a word that is nowhere found something (last: $(last_results))"
sleep 0.5
[ "$(empty_hint_text)" = 'Aucun résultat pour « zzqq » dans le type « Images »' ] || fail "type filter: nothing found, the window does not say the type ('$(empty_hint_text)')"
clear_entry 4
typed "quok"
wait_last 'results: 1 first=quokka-photo.png query=/images quok' || fail "type filter: the search did not come back (last: $(last_results))"
echo "ok: typing '/images ' makes the label; Backspace at the start takes it away"
clear_entry 6
press BackSpace
sleep 0.4
typed "/etc/hosts"
sleep 0.8
[ "$(type_label)" = hidden ] || fail "type filter: '/etc/hosts' was taken for a type"
last_results | grep -q 'query=/etc/hosts' || fail "type filter: '/etc/hosts' was not searched as text (last: $(last_results))"
clear_entry 10
typed "/etc"
wait_last 'results: [1-9][0-9]* first=etc query=/etc' || fail "path: '/etc' did not offer the folder (last: $(last_results))"
[ "$(type_label)" = hidden ] || fail "path: '/etc' was taken for a type"
clear_entry 4
typed "/pd"
wait_last 'results: 1 first=PDF query=/pd' || fail "type filter: '/pd' did not suggest PDF (last: $(last_results))"
press Tab
sleep 0.6
[ "$(type_label)" = PDF ] || fail "type filter: Tab did not complete the type ('$(type_label)')"
press BackSpace
sleep 0.4
echo "ok: an unknown '/word' is plain text; Tab completes a type"
typed "/pdf "
sleep 0.6
[ "$(type_label)" = PDF ] || fail "type filter: the label did not come for the reopening check"
CLOSED_T=$(launcher_closed_count)
combo
wait_log "[Loupiote] closed" $((CLOSED_T + 1)) || fail "type filter: the launcher did not close"
sleep 0.4
reopen_launcher
[ "$(type_label)" = hidden ] || fail "type filter: reopening kept the type ('$(type_label)')"
echo "ok: reopening starts without a type"
# Choosing another source while a type is shown takes the type away: what the chips say is what is searched.
typed "/pdf facture"
wait_last 'results: 1 first=Facture mars.pdf query=/pdf facture' || fail "type filter: /pdf facture not found again (last: $(last_results))"
chord Control_L+1
sleep 0.6
[ "$(type_label)" = hidden ] || fail "type filter: choosing Applications kept the PDF label"
[ "$(chip_info)" = "7 1" ] || fail "type filter: the Applications chip is not the chosen one ('$(chip_info)')"
wait_last 'results: 1 first=Facture Express query=facture$' || fail "type filter: Applications should search 'facture' among applications (last: $(last_results))"
chord Control_L+0
sleep 0.4
echo "ok: choosing another source takes the type of file away"
clear_entry 8
sleep 0.3
fi

if part calc; then
fresh_start
# The calculator: the answer comes first, Enter copies it and says so, the menu offers the whole calculation.
clear_entry 8
typed "2+2*3"
wait_last 'results: 1 first=8 query=2\+2\*3' || fail "no answer for 2+2*3 (last: $(last_results))"
CLOSED_CALC=$(launcher_closed_count)
press Return
sleep 0.1
[ "$(confirmation_shown)" = yes ] || fail "calculator: no confirmation after Enter on the answer"
[ "$(results_visible)" = false ] || fail "calculator: the results are still shown behind the confirmation"
[ "$(clipboard_text)" = "8" ] || fail "calculator: the clipboard holds '$(clipboard_text)', expected 8"
wait_log "[Loupiote] closed" $((CLOSED_CALC + 1)) || fail "calculator: the window did not close after the confirmation"
echo "ok: a calculation is answered first; Enter copies the answer, confirms, then closes"
sleep 0.4
reopen_launcher
# Ctrl+Enter on an answer (it has no other action) does nothing, and the window stays.
typed "3*3"
wait_last 'results: 1 first=9 query=3\*3' || fail "no answer for 3*3 (last: $(last_results))"
CLOSED_CALC=$(launcher_closed_count)
chord Control_L+Return
sleep 0.6
[ "$(launcher_closed_count)" = "$CLOSED_CALC" ] || fail "calculator: Ctrl+Enter on an answer closed the window"
echo "ok: Ctrl+Enter on an answer leaves the window open"
clear_entry 4
typed "5 km en m"
wait_last 'results: 1 first=5000 m query=5 km en m' || fail "no answer for the conversion (last: $(last_results))"
CLOSED_CALC=$(launcher_closed_count)
chord Control_L+k
wait_menu || fail "calculator: Ctrl+K did not open the menu"
set -- $(menu_state)
[ "$1" = 2 ] || fail "calculator: expected 2 actions (copy the result, copy the calculation), got '$(menu_state)'"
[ "$(menu_separators)" = 0 ] || fail "calculator: its two copies are one family, yet $(menu_separators) separators divide them"
press Down
sleep 0.2
press Return
sleep 0.1
[ "$(confirmation_shown)" = yes ] || fail "calculator: no confirmation after copying the whole calculation"
[ "$(clipboard_text)" = "5 km = 5000 m" ] || fail "calculator: the clipboard holds '$(clipboard_text)', expected the whole calculation"
wait_log "[Loupiote] closed" $((CLOSED_CALC + 1)) || fail "calculator: the window did not close"
echo "ok: a conversion is answered, and the menu copies the whole calculation"
sleep 0.4
# While the confirmation is shown the window ignores the keyboard: no second copy, no typing.
reopen_launcher
typed "3*3"
wait_last 'results: 1 first=9 query=3\*3' || fail "no answer for 3*3 (last: $(last_results))"
CLOSED_CALC=$(launcher_closed_count)
COPIES=$(grep -cF "copied the answer" "$LOG")
# Quick, all inside the 0.6 s of the confirmation (which has to be on screen first: the log says so
# faster than a query of the shell could).
SHOWN=$(grep -cF "confirmation shown" "$LOG")
press Return
wait_log "confirmation shown" $((SHOWN + 1)) || fail "calculator: no confirmation for 3*3"
SEARCHES=$(grep -cF '[Loupiote] results:' "$LOG")
typed z
press Return
chord Control_L+k
chord Control_L+1
sleep 0.15
[ "$(menu_state)" = hidden ] || fail "calculator: Ctrl+K during the confirmation opened the menu ('$(menu_state)')"
# A category chosen would search again, and say so in the log.
[ "$(grep -cF '[Loupiote] results:' "$LOG")" = "$SEARCHES" ] || fail "calculator: Ctrl+1 during the confirmation searched again ($(last_results))"
[ "$(entry_text_length)" = 3 ] || fail "calculator: typing during the confirmation reached the field ($(entry_text_length) characters, expected 3)"
[ "$(grep -cF "copied the answer" "$LOG")" = $((COPIES + 1)) ] || fail "calculator: Enter during the confirmation copied again ($(grep -cF "copied the answer" "$LOG") copies, expected $((COPIES + 1)))"
wait_log "[Loupiote] closed" $((CLOSED_CALC + 1)) || fail "calculator: the window did not close after the confirmation"
echo "ok: during the confirmation the keyboard does nothing"
sleep 0.4
# The menu's first action copies the answer, like Enter, and says so.
reopen_launcher
typed "6*7"
wait_last 'results: 1 first=42 query=6\*7' || fail "no answer for 6*7 (last: $(last_results))"
CLOSED_CALC=$(launcher_closed_count)
chord Control_L+k
wait_menu || fail "calculator: Ctrl+K did not open the menu"
press Return
sleep 0.1
[ "$(confirmation_shown)" = yes ] || fail "calculator: no confirmation after Copy Result in the menu"
[ "$(clipboard_text)" = "42" ] || fail "calculator: the clipboard holds '$(clipboard_text)', expected 42"
wait_log "[Loupiote] closed" $((CLOSED_CALC + 1)) || fail "calculator: the window did not close"
echo "ok: Copy Result in the menu copies the answer and confirms"
sleep 0.4
reopen_launcher
typed "2+2"
wait_last 'results: 1 first=4 query=2\+2' || fail "no answer for 2+2 (last: $(last_results))"
chord Control_L+4
sleep 0.5
wait_last 'results: 1 first=4 query=2\+2' || fail "the Calculator category lost the answer"
[ "$(chip_info)" = "7 4" ] || fail "Ctrl+4 did not check the Calculator chip ('$(chip_info)')"
chord Control_L+1
sleep 0.3
wait_last 'results: 0 first=- query=2\+2' || fail "applications only should not answer a calculation (last: $(last_results))"
chord Control_L+0
clear_entry 3
typed "2026-11-26"
wait_last 'results: 0 first=- query=2026-11-26' || fail "a date was taken for a calculation (last: $(last_results))"
echo "ok: the Calculator category, and a date is left alone"
clear_entry 10
sleep 0.3
# A calculation that reads and has no answer says why; the empty categories say what to type.
typed "5/0"
wait_last 'results: 0 first=- query=5/0' || fail "calculator: 5/0 found something (last: $(last_results))"
sleep 0.4
[ "$(empty_hint_text)" = 'Division par zéro dans « 5/0 »' ] || fail "calculator: 5/0 is not explained ('$(empty_hint_text)')"
clear_entry 3
typed "10 kg en km"
wait_last 'results: 0 first=- query=10 kg en km' || fail "calculator: 10 kg en km found something (last: $(last_results))"
sleep 0.4
[ "$(empty_hint_text)" = 'Conversion impossible : kg en km' ] || fail "calculator: kg to km is not explained ('$(empty_hint_text)')"
clear_entry 11
typed "10 xyz en abc"
wait_last 'results: 0 first=- query=10 xyz en abc' || fail "calculator: an unknown unit found something (last: $(last_results))"
sleep 0.4
[ "$(empty_hint_text)" = 'Aucun résultat pour « 10 xyz en abc »' ] || fail "calculator: a unit that is not known is said wrongly ('$(empty_hint_text)')"
clear_entry 13
typed "100 usd en eur"
wait_last 'results: 0 first=- query=100 usd en eur' || fail "calculator: a conversion of money found something (last: $(last_results))"
sleep 0.4
[ "$(empty_hint_text)" = 'Les devises ne sont pas converties' ] || fail "calculator: money is not said to be left alone ('$(empty_hint_text)')"
clear_entry 14
typed "timer"
wait_last 'results: 1 first=Aucun minuteur en cours query=timer' || fail "timer: the word alone does not say that none is running (last: $(last_results))"
sleep 0.4
[ "$(selected_row)" = 'Aucun minuteur en cours' ] || fail "timer: the line that says how to start one is not the chosen one ('$(selected_row)')"
clear_entry 5
typed "timer 10"
wait_last 'results: [1-9][0-9]* first=Ajoutez une unité au nombre query=timer 10' || fail "timer: a number with no unit is not told to have one (last: $(last_results))"
clear_entry 8
chord Control_L+4
sleep 0.4
typed "timer"
wait_last 'results: 0 first=- query=timer' || fail "timer: the word alone found something in the Calculator (last: $(last_results))"
sleep 0.4
[ "$(empty_hint_text)" = 'Aucun résultat pour « timer »' ] || fail "timer: a chosen source that is not the timer shows its example ('$(empty_hint_text)')"
clear_entry 5
chord Control_L+0
sleep 0.3
chord Control_L+3
sleep 0.5
[ "$(empty_hint_text)" = 'Tapez pour chercher dans vos dossiers' ] || fail "folders: the empty category gives no sentence of its own ('$(empty_hint_text)')"
chord Control_L+0
sleep 0.3
chord Control_L+4
sleep 0.5
[ "$(empty_hint_text)" = 'Tapez un calcul ou une conversion : 12*8, 10 km en miles' ] || fail "calculator: the empty category gives no example ('$(empty_hint_text)')"
chord Control_L+0
echo "ok: an impossible calculation says why (and a unit not known says nothing wrong); an empty category gives an example"
sleep 0.3
fi

if part folders; then
fresh_start
# Folders: a section and a category of their own, the folder icon, their own menu, no preview.
# section_titles: the headings of the list, in order; row_icons: each row's icon name.
section_titles() {
    shell_eval "(function() { const t = []; (function w(a) { if ((a.style_class || '') === 'loupiote-section-title' && a.visible) t.push(a.text); a.get_children().forEach(w); })(global.stage); return t.join(';'); })()"
}
row_icons() {
    shell_eval "(function() { const t = []; (function w(a) { if ((a.style_class || '') === 'loupiote-row-icon' && a.mapped) t.push(a.icon_name || (a.gicon ? a.gicon.to_string() : '?')); a.get_children().forEach(w); })(global.stage); return t.join(';'); })()"
}
clear_entry 8
typed pinson
wait_last 'results: 3 first=.*query=pinson' || fail "folders: expected the two folders and the file (last: $(last_results))"
case ";$(section_titles);" in *";Dossiers;"*) ;; *) fail "folders: no section of their own ('$(section_titles)')" ;; esac
case "$(row_icons)" in *folder*) ;; *) fail "folders: no row has the folder icon ('$(row_icons)')" ;; esac
grep -F '[Loupiote] results:' "$LOG" | tail -n 1 | grep -q 'pinsonnet-cache' && fail "folders: a hidden folder was listed"
echo "ok: folders have a section of their own ($(section_titles)) and the folder icon"
chord Control_L+3
wait_last 'results: 2 first=Pinsonnet.* query=pinson' || fail "folders: Ctrl+3 did not keep the folders only (last: $(last_results))"
[ "$(chip_info)" = "7 3" ] || fail "folders: Ctrl+3 did not check the Folders chip ('$(chip_info)')"
echo "ok: Ctrl+3 searches folders only"
chord Control_L+k
wait_menu || fail "folders: Ctrl+K did not open the menu of a folder"
case "$(menu_state)" in *"Afficher dans le dossier parent"*) ;; *) fail "folders: the menu of a folder does not show it in its parent folder ('$(menu_state)')" ;; esac
case "$(menu_state)" in *"Aperçu"*) fail "folders: a folder offers a preview ('$(menu_state)')" ;; esac
case "$(menu_state)" in *" Ouvrir;"*"Afficher dans le dossier parent;"*"Copier le dossier;"*) ;; *) fail "folders: the menu of a folder is not in the order open, place, copy ('$(menu_state)')" ;; esac
[ "$(menu_separators)" = 2 ] || fail "folders: expected the actions of a folder in three families, got $(menu_separators) separators"
escape
sleep 0.4
LENGTH=$(entry_text_length)
HIDDEN=$(grep -cF "hidden for the preview" "$LOG")
press Down
press Up
typed " "
sleep 0.6
[ "$(grep -cF "hidden for the preview" "$LOG")" = "$HIDDEN" ] || fail "folders: Space on a folder tried to preview it"
[ "$(entry_text_length)" = $((LENGTH + 1)) ] || fail "folders: the space typed on a folder did not reach the field"
echo "ok: a folder has its own menu, and Space on it types a space"
clear_entry 8
typed "/dossiers pinson"
wait_last 'results: 2 first=Pinsonnet.* query=/dossiers pinson' || fail "folders: '/dossiers' did not find the folders (last: $(last_results))"
[ "$(chip_info)" = "7 3" ] || fail "folders: '/dossiers' did not choose the Folders chip ('$(chip_info)')"
case ";$(section_titles);" in *";Dossiers;"*) ;; *) fail "folders: '/dossiers' did not list them as folders ('$(section_titles)')" ;; esac
echo "ok: '/dossiers' chooses the Folders chip and finds the folders"
clear_entry 20
press BackSpace
chord Control_L+0
clear_entry 8
sleep 0.3
fi

if part help; then
fresh_start
# The bar under the results says what the keys do for the chosen result.
clear_entry 8
typed rapport
wait_last 'results: 1 first=rapport' || fail "help: the real file was not found (last: $(last_results))"
sleep 0.3
[ "$(help_text)" = "Ouvrir Entrée · Aperçu Ctrl+Y · Actions Ctrl+K" ] || fail "help: a file says '$(help_text)'"
press Down
sleep 0.3
[ "$(help_text)" = "Ouvrir Entrée · Aperçu Espace · Actions Ctrl+K" ] || fail "help: a file chosen with an arrow says '$(help_text)'"
clear_entry 8
typed pinson
wait_last 'results: 3 first=.*query=pinson' || fail "help: the folders were not found (last: $(last_results))"
chord Control_L+3
wait_last 'results: 2 first=Pinsonnet.* query=pinson' || fail "help: Ctrl+3 did not keep the folders (last: $(last_results))"
sleep 0.3
[ "$(help_text)" = "Ouvrir dans Fichiers Entrée · Actions Ctrl+K" ] || fail "help: a folder says '$(help_text)'"
chord Control_L+0
clear_entry 8
typed "6*7"
wait_last 'results: 1 first=42 query=6\*7' || fail "help: no answer for 6*7 (last: $(last_results))"
sleep 0.3
[ "$(help_text)" = "Copier le résultat Entrée · Actions Ctrl+K" ] || fail "help: a calculation says '$(help_text)'"
CLOSED_HELP=$(launcher_closed_count)
SHOWN=$(grep -cF "confirmation shown" "$LOG")
press Return
wait_log "confirmation shown" $((SHOWN + 1)) || fail "help: no confirmation for 6*7"
[ "$(help_text)" = hidden ] || fail "help: the bar is shown during the confirmation ('$(help_text)')"
wait_log "[Loupiote] closed" $((CLOSED_HELP + 1)) || fail "help: the window did not close after the confirmation"
echo "ok: the bar under the results says what Enter, Space and Ctrl+K do for a file, a folder, a calculation; not during a confirmation"
sleep 0.4
reopen_launcher
typed rapport
wait_last 'results: 1 first=rapport' || fail "help: the real file was not found again (last: $(last_results))"
# (Keys a person types are apart; sent back to back, the input method may not have moved the cursor
# for the first when the second is read.)
press Left
sleep 0.2
press Right
sleep 0.5
[ "$(menu_state)" = hidden ] || fail "help: the right arrow inside the text opened the menu"
press Right
wait_menu || fail "help: the right arrow at the end of the field did not open the menu"
set -- $(menu_state)
[ "$2" = 0 ] || fail "help: the menu of the right arrow does not highlight its first action ('$(menu_state)')"
escape
sleep 0.4
echo "ok: the right arrow at the end of the field opens the actions; inside the text it moves the cursor"
clear_entry 8
sleep 0.3
fi

if part menu; then
fresh_start
clear_entry 8
typed rapport
wait_last 'results: 1 first=rapport' || fail "the real file was not found (last: $(last_results))"
CLOSED_BEFORE=$(launcher_closed_count)
chord Control_L+k
wait_menu || fail "menu: Ctrl+K did not open the menu"
set -- $(menu_state)
[ "$1" = 9 ] && [ "$2" = 0 ] || fail "menu: expected 9 actions with the first highlighted, got '$(menu_state)'"
[ "$(results_visible)" = true ] || fail "menu: the results are hidden behind the menu"
case "$(menu_title)" in "rapport-test.txt | "*/docs) ;; *) fail "menu: the heading is '$(menu_title)', expected the file and its folder" ;; esac
[ "$(menu_separators)" = 2 ] || fail "menu: expected the actions in three families (2 separators), got $(menu_separators) ('$(menu_state)')"
case "$(menu_state)" in *" Ouvrir;Ouvrir avec…;Aperçu;Afficher dans le dossier;Propriétés;Ouvrir son dossier dans Terminal;Copier le fichier;Copier le chemin;Copier le nom") ;;
    *) fail "menu: the actions are not in the order open, place, copy ('$(menu_state)')" ;; esac
echo "ok: Ctrl+K opens GNOME's menu with the 9 actions of a file in three families, over the results, the file and its folder at the top"
# A fixed theme gives the menu its colours (its background, its muted keys), whatever its
# transparency.
menu_colour() { # menu_colour <style class> <bg|fg>: that part of the open menu, as #rrggbb
    shell_eval "(function() { let bp = null; (function f(a) { if (bp) return; if ((a.style_class || '').includes('loupiote-context-menu')) { bp = a; return; } a.get_children().forEach(f); })(global.stage); if (!bp) return 'none'; let part = null; (function g(a) { if (part) return; if ((a.style_class || '').split(' ').includes('$1')) { part = a; return; } a.get_children().forEach(g); })(bp); if (!part) return 'none'; const n = part.get_theme_node(); const c = '$2' === 'bg' ? n.get_background_color() : n.get_foreground_color(); return '#' + [c.red, c.green, c.blue].map(v => v.toString(16).padStart(2, '0')).join(''); })()"
}
menu_again() {
    escape
    sleep 0.3
    chord Control_L+k
    wait_menu || fail "menu: Ctrl+K did not open the menu again"
    sleep 0.2
}
GNOME_MENU=$(menu_colour popup-menu-content bg)
gsettings set org.gnome.shell.extensions.loupiote theme gruvbox-dark
menu_again
[ "$(menu_colour popup-menu-content bg)" = "#32302f" ] || fail "menu: with Gruvbox the menu is '$(menu_colour popup-menu-content bg)', expected the theme's #32302f"
[ "$(menu_colour loupiote-context-hint fg)" = "#a89984" ] || fail "menu: with Gruvbox the keys are '$(menu_colour loupiote-context-hint fg)', expected the theme's muted #a89984"
gsettings set org.gnome.shell.extensions.loupiote menu-transparency false
menu_again
[ "$(menu_colour popup-menu-content bg)" = "#32302f" ] || fail "menu: with an opaque menu the menu is '$(menu_colour popup-menu-content bg)', still expected the theme's #32302f"
[ "$(menu_colour loupiote-context-hint fg)" = "#a89984" ] || fail "menu: with an opaque menu the keys are '$(menu_colour loupiote-context-hint fg)', still expected the theme's #a89984"
gsettings reset org.gnome.shell.extensions.loupiote menu-transparency
gsettings reset org.gnome.shell.extensions.loupiote theme
menu_again
[ "$(menu_colour popup-menu-content bg)" = "$GNOME_MENU" ] || fail "menu: back to the GNOME theme the menu is '$(menu_colour popup-menu-content bg)', expected $GNOME_MENU"
echo "ok: a fixed theme colours the menu of actions, transparent or not; GNOME's theme leaves it as GNOME draws it"
menu_alpha() {
    shell_eval "(function() { let bp = null; (function f(a) { if (bp) return; if ((a.style_class || '').includes('loupiote-context-menu')) { bp = a; return; } a.get_children().forEach(f); })(global.stage); if (!bp) return 'none'; let part = null; (function g(a) { if (part) return; if ((a.style_class || '').split(' ').includes('popup-menu-content')) { part = a; return; } a.get_children().forEach(g); })(bp); return part ? String(part.get_theme_node().get_background_color().alpha) : 'none'; })()"
}
# The look is read when the window opens (the preferences are changed while it is closed).
menu_reopened() {
    escape
    sleep 0.3
    CLOSED_LOOK=$(launcher_closed_count)
    combo
    wait_log "[Loupiote] closed" $((CLOSED_LOOK + 1)) || fail "menu: the window did not close"
    sleep 0.4
    reopen_launcher
    typed rapport
    wait_last 'results: 1 first=rapport' || fail "results did not come back (last: $(last_results))"
    chord Control_L+k
    wait_menu || fail "menu: Ctrl+K did not open the menu after reopening"
    sleep 0.2
}
gsettings set org.gnome.shell.extensions.loupiote panel-opacity 75
# With the blur, the menu is drawn straight on the screen, with no buffer (GNOME draws its menus through one, where a
# background blur would see nothing); without it, as GNOME draws it.
menu_redirect() {
    shell_eval "(function() { let bp = null; (function f(a) { if (bp) return; if ((a.style_class || '').includes('loupiote-context-menu')) { bp = a; return; } a.get_children().forEach(f); })(global.stage); return bp ? String(bp.get_offscreen_redirect()) : 'none'; })()"
}
# See-through without the blur, the results under the menu would read through it: it stays opaque.
menu_reopened
[ "$(menu_alpha)" = 255 ] || fail "menu: at 75 % without blur the menu should stay opaque (alpha $(menu_alpha))"
[ "$(menu_redirect)" = "$(shell_eval 'String(imports.gi.Clutter.OffscreenRedirect.ALWAYS)')" ] || fail "menu: without the blur the menu should be drawn as GNOME draws it ($(menu_redirect))"
# The dot of the test card lies outside the menu's rounded corner: whatever the menu, it shows as
# sharp as the screen draws it. Read here, it is what the blur must leave as it is.
set -- $(corner_look popup-menu-content)
[ "$#" = 4 ] || fail "menu: the screen at the menu's corner could not be read ('$*')"
DOT_SHARP=$1
gsettings set org.gnome.shell.extensions.loupiote background-blur true
menu_reopened
case "$(menu_alpha)" in 19[12]) ;; *) fail "menu: at 75 % with the blur the menu's background has alpha $(menu_alpha), expected 191 or 192 like the window" ;; esac
[ "$(menu_redirect)" = 0 ] || fail "menu: with the blur the menu must be drawn on the screen for the blur to see behind it ($(menu_redirect))"
MENU_CORNER=$(corner_look popup-menu-content)
set -- $MENU_CORNER
corner_blurred "$MENU_CORNER" "$DOT_SHARP $2 $3 $4" || fail "menu: with the blur, the screen at the menu's corner shows '$MENU_CORNER' (dot, bar, beside, plain; the dot was $DOT_SHARP without blur): the bar should be smoothed away inside the menu, the dot outside its rounded corner left sharp"
gsettings set org.gnome.shell.extensions.loupiote menu-transparency false
menu_reopened
[ "$(menu_alpha)" = 255 ] || fail "menu: with the option off the menu should stay opaque, even blurred (alpha $(menu_alpha))"
gsettings reset org.gnome.shell.extensions.loupiote menu-transparency
gsettings reset org.gnome.shell.extensions.loupiote background-blur
gsettings reset org.gnome.shell.extensions.loupiote panel-opacity
menu_reopened
[ "$(menu_alpha)" = 255 ] || fail "menu: back to 100 % the menu is not opaque (alpha $(menu_alpha))"
echo "ok: the menu of actions is as see-through as the window when it is blurred; opaque without the blur or with the option off"
# The window was closed and reopened above: what follows counts its closings from here.
CLOSED_BEFORE=$(launcher_closed_count)
# From the keyboard the menu opens under the start of the row's name, like the menu key in Files:
# below the row, never over the field.
# When it does not fit below the row (a short screen), it opens as low as it can, still under the
# field, and whole on screen.
set -- $(actor_geometry loupiote-context-menu) $(actor_geometry loupiote-entry) $(result_row_center 0)
MENU_X=$1; MENU_Y=$2; MENU_H=$4; ENTRY_Y=$6; ENTRY_H=$8; ROW_Y=${10}
if [ $((ROW_Y + MENU_H)) -le 720 ]; then
    [ "$MENU_Y" -gt "$ROW_Y" ] || fail "menu: the menu of Ctrl+K is not below its row (menu at y=$MENU_Y, row centre at y=$ROW_Y)"
fi
[ $((MENU_Y + MENU_H)) -le 720 ] || fail "menu: the menu of Ctrl+K runs past the bottom of the screen (y=$MENU_Y, height=$MENU_H)"
[ "$MENU_Y" -ge $((ENTRY_Y + ENTRY_H)) ] || fail "menu: the menu of Ctrl+K covers the field (menu at y=$MENU_Y)"
[ "$MENU_X" -gt "$5" ] || fail "menu: the menu of Ctrl+K does not start at the row's name (x=$MENU_X)"
echo "ok: from the keyboard the menu opens under the row's name (as low as it fits), below the field, whole on screen"
chord Control_L+k
sleep 0.4
[ "$(menu_state)" = hidden ] || fail "menu: Ctrl+K again did not close the menu"
[ "$(launcher_closed_count)" = "$CLOSED_BEFORE" ] || fail "menu: Ctrl+K again closed the whole window"
[ "$(focus_in_field)" = yes ] || fail "menu: the keyboard did not come back to the field after Ctrl+K"
LENGTH=$(entry_text_length)
SEARCHES=$(grep -cF '[Loupiote] results:' "$LOG")
chord Control_L+k
wait_menu || fail "menu: Ctrl+K did not open the menu again"
typed s
sleep 0.5
[ "$(menu_state)" = hidden ] || fail "menu: a letter typed did not close the menu"
[ "$(entry_text_length)" = $((LENGTH + 1)) ] || fail "menu: the letter typed in the menu did not reach the field ($(entry_text_length) characters)"
[ "$(grep -cF '[Loupiote] results:' "$LOG")" -gt "$SEARCHES" ] || fail "menu: the letter typed in the menu did not search"
clear_entry 1
wait_last 'results: 1 first=rapport' || fail "results did not come back (last: $(last_results))"
echo "ok: Ctrl+K closes the menu it opened; a letter typed in the menu goes to the search"
chord Control_L+k
wait_menu || fail "menu: Ctrl+K did not open the menu"
press Down
sleep 0.3
set -- $(menu_state)
[ "$2" = 1 ] || fail "menu: the down arrow did not move the highlight ('$(menu_state)')"
press Up
press Up
sleep 0.3
set -- $(menu_state)
[ "$2" = 8 ] || fail "menu: the up arrow did not wrap to the last action ('$(menu_state)')"
echo "ok: the arrows move the highlight and wrap around"
escape
sleep 0.4
[ "$(menu_state)" = hidden ] || fail "menu: Escape did not close the menu"
[ "$(launcher_closed_count)" = "$CLOSED_BEFORE" ] || fail "menu: Escape closed the whole window"
[ "$(focus_in_field)" = yes ] || fail "menu: the keyboard did not come back to the field"
[ "$(context_menus)" = 0 ] || fail "menu: the menu closed is still there ($(context_menus))"
LENGTH=$(entry_text_length)
typed x
sleep 0.4
[ "$(entry_text_length)" = $((LENGTH + 1)) ] || fail "menu: typing after the menu did not reach the field ($(entry_text_length) characters, expected $((LENGTH + 1)))"
clear_entry 1
echo "ok: Escape closes the menu only; the keyboard is back in the field"

# Copy the path: a confirmation, the clipboard holds the path, then the window closes.
wait_last 'results: 1 first=rapport' || fail "results did not come back (last: $(last_results))"
chord Control_L+k
wait_menu || fail "menu: Ctrl+K did not open the menu"
n=0; while [ "$n" -lt 7 ]; do press Down; n=$((n + 1)); done
sleep 0.2
press Return
i=0; while [ "$i" -lt 20 ] && [ "$(confirmation_shown)" != yes ]; do sleep 0.05; i=$((i + 1)); done
[ "$(confirmation_shown)" = yes ] || fail "menu: no confirmation after Copy Path"
[ "$(clipboard_text)" = "$WORK/docs/rapport-test.txt" ] || fail "menu: the clipboard holds '$(clipboard_text)', expected the path"
wait_log "[Loupiote] closed" $((CLOSED_BEFORE + 1)) || fail "menu: the window did not close after the confirmation"
echo "ok: Copy Path puts the path on the clipboard, confirms, then closes"
sleep 0.4
reopen_launcher
typed rapport
wait_last 'results: 1 first=rapport' || fail "results did not come back (last: $(last_results))"
chord Control_L+k
wait_menu || fail "menu: Ctrl+K did not open the menu"
n=0; while [ "$n" -lt 8 ]; do press Down; n=$((n + 1)); done
sleep 0.2
press Return
sleep 0.4
[ "$(clipboard_text)" = "rapport-test.txt" ] || fail "menu: the clipboard holds '$(clipboard_text)', expected the file name"
wait_log "[Loupiote] closed" $((CLOSED_BEFORE + 2)) || fail "menu: the window did not close after Copy Name"
echo "ok: Copy Name puts the name on the clipboard"
sleep 0.4

# The first action of the menu (Open, highlighted when the menu opens) runs with Enter: a choice at
# position 0 is a choice like any other.
reopen_launcher
typed factu
wait_last 'results: 2 first=Facture Express query=factu' || fail "results did not come back (last: $(last_results))"
CLOSED_NOW=$(launcher_closed_count)
RAN=$(grep -cF "menu action: open" "$LOG")
chord Control_L+k
wait_menu || fail "menu: Ctrl+K did not open the menu"
press Return
wait_log "menu action: open" $((RAN + 1)) || fail "menu: Enter on the first action (Open) ran nothing"
grep -F "menu action: " "$LOG" | tail -n 1 | grep -qx '.*menu action: open' || fail "menu: Enter on the first action ran '$(grep -F "menu action: " "$LOG" | tail -n 1)'"
wait_log "[Loupiote] closed" $((CLOSED_NOW + 1)) || fail "menu: the window did not close after Open"
echo "ok: the first action of the menu (Open) runs with Enter"
sleep 0.4

# Open With: a plain action, right under Open, that hands the file to GNOME's own chooser (the desktop
# portal, asked to ask the user) and closes the window.
reopen_launcher
typed rapport
wait_last 'results: 1 first=rapport' || fail "results did not come back (last: $(last_results))"
CLOSED_NOW=$(launcher_closed_count)
chord Control_L+k
wait_menu || fail "menu: Ctrl+K did not open the menu"
press Down
sleep 0.2
set -- $(menu_state)
[ "$2" = 1 ] || fail "menu: Down did not move to the second action ('$(menu_state)')"
case "$(menu_state)" in *" Ouvrir;Ouvrir avec…;"*) ;; *) fail "menu: Open With is not right under Open ('$(menu_state)')" ;; esac
press Right
sleep 0.4
set -- $(menu_state)
[ "$1" = 9 ] && [ "$2" = 1 ] || fail "menu: Open With unfolded something ('$(menu_state)')"
press Return
i=0; while [ "$i" -lt 30 ] && [ ! -s "$PORTAL_RECORD" ]; do sleep 0.1; i=$((i + 1)); done
[ "$(cat "$PORTAL_RECORD" 2>/dev/null)" = "OpenFile $WORK/docs/rapport-test.txt ask=true" ] ||
    fail "menu: Open With asked the portal '$(cat "$PORTAL_RECORD" 2>/dev/null)', expected the file and ask=true"
wait_log "[Loupiote] closed" $((CLOSED_NOW + 1)) || fail "menu: the window did not close after Open With"
echo "ok: Open With hands the file to GNOME's chooser (the portal, asked to ask) and closes the window"
sleep 0.4
reopen_launcher
clear_entry 8

# Ctrl+C copies the chosen file for Files to paste, and says so; with text selected in the field it
# copies that text instead, as usual.
clipboard_types() {
    shell_eval "imports.gi.St.Clipboard.get_default().get_mimetypes(imports.gi.St.ClipboardType.CLIPBOARD).join(';')"
}
clear_entry 8
typed rapport
wait_last 'results: 1 first=rapport' || fail "results did not come back (last: $(last_results))"
CLOSED_NOW=$(launcher_closed_count)
SHOWN=$(grep -cF "confirmation shown" "$LOG")
chord Control_L+c
wait_log "confirmation shown" $((SHOWN + 1)) || fail "copy: Ctrl+C on a file did not say it was copied"
[ "$(confirmation_shown)" = yes ] || fail "copy: no confirmation on screen after Ctrl+C"
case ";$(clipboard_types);" in *";x-special/gnome-copied-files;"*) ;; *) fail "copy: the clipboard does not hold a file for Files ('$(clipboard_types)')" ;; esac
wait_log "[Loupiote] closed" $((CLOSED_NOW + 1)) || fail "copy: the window did not close after the confirmation"
sleep 0.4
reopen_launcher
typed rapport
wait_last 'results: 1 first=rapport' || fail "results did not come back (last: $(last_results))"
SHOWN=$(grep -cF "confirmation shown" "$LOG")
chord Control_L+a
chord Control_L+c
sleep 0.6
[ "$(grep -cF "confirmation shown" "$LOG")" = "$SHOWN" ] || fail "copy: Ctrl+C with text selected copied the file"
[ "$(clipboard_text)" = "rapport" ] || fail "copy: Ctrl+C with text selected did not copy that text (clipboard: '$(clipboard_text)')"
echo "ok: Ctrl+C copies the chosen file for Files; with text selected, the text"
# A terminal opens in the file's folder (the stand-in writes down its arguments).
clear_entry 8
typed rapport
wait_last 'results: 1 first=rapport' || fail "results did not come back (last: $(last_results))"
rm -f "$TERMINAL_RECORD"
CLOSED_TERM=$(launcher_closed_count)
sleep 0.3
chord Control_L+k
wait_menu || fail "terminal: Ctrl+K did not open the menu"
case "$(menu_state)" in *"Ouvrir son dossier dans Terminal;"*) ;; *) fail "terminal: the menu does not name the automatic terminal ('$(menu_state)')" ;; esac
n=0; while [ "$n" -lt 5 ]; do press Down; n=$((n + 1)); done
sleep 0.2
press Return
i=0; while [ ! -s "$TERMINAL_RECORD" ] && [ "$i" -lt 50 ]; do sleep 0.1; i=$((i + 1)); done
[ "$(cat "$TERMINAL_RECORD" 2>/dev/null)" = "$(printf -- '--new-window\n--working-directory=%s' "$WORK/docs")" ] ||
    fail "terminal: the terminal was asked '$(cat "$TERMINAL_RECORD" 2>/dev/null)'"
wait_log "[Loupiote] closed" $((CLOSED_TERM + 1)) || fail "terminal: the window did not close once the terminal was asked for"
echo "ok: a terminal opens in the file's folder, its folder given as one argument, and the window closes"
sleep 0.4
reopen_launcher
clear_entry 8
# The terminal chosen in the preferences is the one named and started, its folder given apart.
gsettings set org.gnome.shell.extensions.loupiote terminal loupiote-test-terminal.desktop
typed rapport
wait_last 'results: 1 first=rapport' || fail "results did not come back (last: $(last_results))"
rm -f "$TERMINAL_RECORD"
CLOSED_TERM=$(launcher_closed_count)
sleep 0.3
chord Control_L+k
wait_menu || fail "terminal: Ctrl+K did not open the menu"
case "$(menu_state)" in *"Ouvrir son dossier dans Terminal de test"*) ;; *) fail "terminal: the menu does not name the terminal chosen ('$(menu_state)')" ;; esac
n=0; while [ "$n" -lt 5 ]; do press Down; n=$((n + 1)); done
sleep 0.2
press Return
i=0; while [ ! -s "$TERMINAL_RECORD" ] && [ "$i" -lt 50 ]; do sleep 0.1; i=$((i + 1)); done
[ "$(cat "$TERMINAL_RECORD" 2>/dev/null)" = "$(printf -- '-d\n%s' "$WORK/docs")" ] ||
    fail "terminal: the terminal chosen was asked '$(cat "$TERMINAL_RECORD" 2>/dev/null)'"
wait_log "[Loupiote] closed" $((CLOSED_TERM + 1)) || fail "terminal: the window did not close once the chosen terminal was asked for"
gsettings reset org.gnome.shell.extensions.loupiote terminal
echo "ok: the terminal chosen in the preferences is named in the menu and opened in the folder"
sleep 0.4
reopen_launcher
clear_entry 8

# A path typed: the entries of its folder that begin so, the rest of the name in grey after the
# text, and Tab completing it (a folder gets its "/", and its own entries follow).
ghost_text() {
    shell_eval "(function f(a) { if ((a.style_class || '').split(' ').includes('loupiote-entry-ghost')) return a.visible ? a.text : '(hidden)'; for (const c of a.get_children()) { const r = f(c); if (r) return r; } return ''; })(global.stage)"
}
entry_text() {
    shell_eval "(function f(a) { if ((a.style_class || '').split(' ').includes('loupiote-entry')) return a.get_text(); for (const c of a.get_children()) { const r = f(c); if (r) return r; } return ''; })(global.stage)"
}
typed "$WORK/do"
wait_last 'results: 1 first=docs ' || fail "path: the folder typed was not listed (last: $(last_results))"
[ "$(ghost_text)" = "cs/" ] || fail "path: the rest of the name should show in grey after the text (got '$(ghost_text)')"
# Where it is: on the line of the text, just past the cursor (not under it, not far from it).
GAP=$(shell_eval "(function() { let g = null, e = null; (function f(a) { const c = (a.style_class || '').split(' '); if (c.includes('loupiote-entry-ghost')) g = a; if (c.includes('loupiote-entry')) e = a; a.get_children().forEach(f); })(global.stage); const t = e.clutter_text; const [, x, y] = t.position_to_coords(-1); const [tx, ty] = t.get_transformed_position(); const [gx, gy] = g.get_transformed_position(); return Math.round(gx - tx - x) + ' ' + Math.round(gy - ty - y); })()")
case "$GAP" in "2 0"|"3 0"|"4 0") ;; *) fail "path: the grey rest is not just past the cursor, on the line (gap, rise: '$GAP')" ;; esac
press Tab
i=0; while [ "$(entry_text)" != "$WORK/docs/" ] && [ "$i" -lt 30 ]; do sleep 0.1; i=$((i + 1)); done
[ "$(entry_text)" = "$WORK/docs/" ] || fail "path: Tab did not complete the folder (field: '$(entry_text)')"
# (The folder holds two files: the report and the test image of the thumbnails.)
wait_last 'results: 2 first=zimage-red.png ' || fail "path: the completed folder's entries did not follow (last: $(last_results))"
[ "$(ghost_text)" = "zimage-red.png" ] || fail "path: the first entry should show in grey (got '$(ghost_text)')"
# The field emptied key by key, as everywhere here; then the empty field's list is back.
clear_entry $(( ${#WORK} + 24 ))
wait_last 'results: [0-9]+ first=.* query=$' || fail "path: the field was not emptied (last: $(last_results))"
echo "ok: a path typed lists its folder's entries, shows the rest in grey, and Tab completes it"

# Under the pointer a row takes a light tint, unlike the chosen one; the chosen one under the pointer
# keeps its own. row_tint <index>: "<red>,<green>,<blue>,<alpha>" of that row's background.
row_tint() {
    shell_eval "(function() { const rows = []; (function walk(a) { if (a.style_class === 'loupiote-row' && a.visible) rows.push(a); a.get_children().forEach(walk); })(global.stage); const r = rows[$1]; if (!r) return ''; const c = r.get_theme_node().get_background_color(); return [c.red, c.green, c.blue, c.alpha].join(','); })()"
}
hover_check() { # hover_check <style>: the tints of the rows under the pointer, in that style
    STYLE=$1
    clear_entry 12
    typed quok
    wait_last 'results: 3 first=.*query=quok' || fail "results did not come back (last: $(last_results))"
    CHOSEN=$(row_tint 0)
    # (The list may still be growing into place for a moment after the results are logged.)
    i=0; while [ "$i" -lt 20 ]; do set -- $(result_row_center 2); [ "$#" = 2 ] && break; sleep 0.1; i=$((i + 1)); done
    [ "$#" = 2 ] || fail "hover ($STYLE): the third row was not found"
    pointer "$1" "$2"
    i=0; while [ "$i" -lt 30 ]; do HOVERED=$(row_tint 2); case "$HOVERED" in *,0|"") ;; *) break ;; esac; sleep 0.1; i=$((i + 1)); done
    [ -n "$HOVERED" ] && [ "$HOVERED" != "$CHOSEN" ] || fail "hover ($STYLE): the row under the pointer looks chosen ($HOVERED, chosen $CHOSEN)"
    case "$HOVERED" in *,0) fail "hover ($STYLE): the row under the pointer shows nothing ($HOVERED)" ;; esac
    set -- $(result_row_center 0)
    [ "$#" = 2 ] || fail "hover ($STYLE): the first row was not found"
    pointer "$1" "$2"
    i=0; while [ "$i" -lt 30 ] && [ "$(row_tint 2)" = "$HOVERED" ]; do sleep 0.1; i=$((i + 1)); done
    [ "$(row_tint 0)" = "$CHOSEN" ] || fail "hover ($STYLE): the chosen row under the pointer lost its tint ($(row_tint 0), was $CHOSEN)"
}
hover_check light
# The dark style has tints of its own: the same there.
gsettings set org.gnome.desktop.interface color-scheme prefer-dark
sleep 0.5
hover_check dark
gsettings reset org.gnome.desktop.interface color-scheme
sleep 0.5
echo "ok: the row under the pointer has a light tint of its own, in the light and the dark style; the chosen one keeps its tint"

# A right click on a row shows the actions of that result (not of the one selected before).
clear_entry 12
typed quok
wait_last 'results: 3 first=.*query=quok' || fail "results did not come back (last: $(last_results))"
# The list is read and clicked once it is no longer redrawn (the files arrive after the
# applications): the same rows twice in a row.
row_names() {
    shell_eval "(function() { const rows = []; (function walk(a) { if (a.style_class === 'loupiote-row' && a.visible) rows.push(a); a.get_children().forEach(walk); })(global.stage); return rows.map(r => r.get_accessible_name?.() ?? '').join(';'); })()"
}
PREVIOUS=''; i=0
while [ "$i" -lt 30 ]; do CURRENT=$(row_names); [ -n "$CURRENT" ] && [ "$CURRENT" = "$PREVIOUS" ] && break; PREVIOUS=$CURRENT; sleep 0.25; i=$((i + 1)); done
CLOSED_RC=$(launcher_closed_count)
# (The list may still be redrawn for a moment after the results are logged.)
i=0; while [ "$i" -lt 20 ]; do set -- $(result_row_center 1); [ "$#" = 2 ] && break; sleep 0.1; i=$((i + 1)); done
[ "$#" = 2 ] || fail "right click: the second row was not found"
SECOND=$(shell_eval "(function() { const rows = []; (function walk(a) { if (a.style_class === 'loupiote-row' && a.visible) rows.push(a); a.get_children().forEach(walk); })(global.stage); return rows[1] ? rows[1].get_accessible_name?.() ?? '' : ''; })()")
[ -n "$SECOND" ] || fail "right click: the second row has no name"
pointer "$1" "$2"
# A click that lands while the list is redrawn (the files arrive after the applications) is lost:
# up to three tries, the row's place read again each time.
tries=0
while [ "$tries" -lt 3 ]; do
    send rclick
    wait_menu && break
    tries=$((tries + 1))
    set -- $(result_row_center 1)
    [ "$#" = 2 ] && pointer "$1" "$2"
done
[ "$(menu_state)" != hidden ] || fail "right click: no menu of actions"
TITLE=$(menu_title | sed 's/ | .*//')
[ "$TITLE" != none ] && [ -n "$TITLE" ] || fail "right click: the menu has no title"
case "$SECOND" in *"$TITLE"*) ;; *) fail "right click: the menu is for '$TITLE', not for the row clicked ('$SECOND')" ;; esac
grep -F '[Loupiote] selected: ' "$LOG" | tail -n 1 | grep -qF "$(printf '%s' "$TITLE" | cut -c1-6)" || fail "right click: the row clicked was not chosen"
escape
sleep 0.3
[ "$(menu_state)" = hidden ] || fail "right click: Escape did not close the menu"
[ "$(launcher_closed_count)" = "$CLOSED_RC" ] || fail "right click: the window closed"
[ "$(focus_in_field)" = yes ] || fail "right click: the keyboard did not come back to the field"
# Another row right-clicked while a menu is open: its own menu, at once. (The menu's corner is at
# the pointer: the part of the rows left of it stays in sight.)
FIRST=$(shell_eval "(function() { const rows = []; (function walk(a) { if (a.style_class === 'loupiote-row' && a.visible) rows.push(a); a.get_children().forEach(walk); })(global.stage); return rows[0] ? rows[0].get_accessible_name?.() ?? '' : ''; })()")
set -- $(result_row_center 1)
pointer "$1" "$2"
send rclick
wait_menu || fail "right click: no menu for the second row"
SECOND_TITLE=$(menu_title)
# Left of the pointer: the menu starts at the pointer and may go up over the row above.
set -- $(result_row_center 0)
pointer $(($1 - 200)) "$2"
send rclick
i=0; while [ "$i" -lt 30 ] && { [ "$(menu_title)" = "$SECOND_TITLE" ] || [ "$(menu_state)" = hidden ]; }; do sleep 0.1; i=$((i + 1)); done
[ "$(menu_state)" != hidden ] || fail "right click: a right click on another row, menu open, only closed the menu"
case "$(menu_title)" in "$SECOND_TITLE") fail "right click: the menu stayed the second row's" ;; esac
case "$FIRST" in *"$(menu_title | sed 's/ | .*//')"*) ;; *) fail "right click: the menu is '$(menu_title)', not the first row's ('$FIRST')" ;; esac
escape
sleep 0.4
echo "ok: a right click on another row, menu open, opens that row's menu at once"
# A click beside the menu closes the menu only.
set -- $(result_row_center 1)
pointer "$1" "$2"
send rclick
wait_menu || fail "right click: the menu did not open again"
# Left of the pointer, where the menu never is.
set -- $(result_row_center 0)
pointer $(($1 - 200)) "$2"
click
sleep 0.5
[ "$(menu_state)" = hidden ] || fail "right click: a click beside the menu did not close it"
[ "$(launcher_closed_count)" = "$CLOSED_RC" ] || fail "right click: a click beside the menu closed the window"
[ "$(focus_in_field)" = yes ] || fail "right click: the keyboard did not come back to the field after a click beside the menu"
# Menu open, a click outside the window closes both.
set -- $(result_row_center 1)
pointer "$1" "$2"
send rclick
wait_menu || fail "right click: the menu did not open before the click outside"
pointer 60 650
click
wait_log "[Loupiote] closed" $((CLOSED_RC + 1)) || fail "right click: a click outside the window, menu open, did not close the window"
sleep 0.4
[ "$(context_menus)" = 0 ] || fail "right click: the menu is still there after the window closed ($(context_menus))"
reopen_launcher
CLOSED_RC=$(launcher_closed_count)
pointer 60 650
send rclick
wait_log "[Loupiote] closed" $((CLOSED_RC + 1)) || fail "right click outside the window did not close it"
echo "ok: a right click shows the actions of the row clicked; Escape or a click beside closes the menu only; a click outside the window closes both"
sleep 0.4
reopen_launcher
CLOSED_NOW=$(launcher_closed_count)

# Show in Folder (Ctrl+Enter) asks the file manager to show the file itself, selected in its folder.
clear_entry 12
typed rapport
wait_last 'results: 1 first=rapport' || fail "the real file was not found (last: $(last_results))"
CLOSED_SF=$(launcher_closed_count)
chord Control_L+Return
wait_log "[Loupiote] closed" $((CLOSED_SF + 1)) || fail "show in folder: the window did not close"
i=0; while ! grep -q "ShowItems" "$FILEMANAGER_RECORD" 2>/dev/null && [ "$i" -lt 50 ]; do sleep 0.1; i=$((i + 1)); done
grep -qx "ShowItems file://$INDEX_REAL_FILE" "$FILEMANAGER_RECORD" ||
    fail "show in folder: the file manager was not asked to show the file ($(cat "$FILEMANAGER_RECORD" 2>/dev/null))"
echo "ok: Show in Folder asks the file manager to show the file itself, selected"
sleep 0.4
reopen_launcher
CLOSED_NOW=$(launcher_closed_count)

# Properties (Alt+Enter) asks the file manager for the properties window of the file itself.
clear_entry 12
typed rapport
wait_last 'results: 1 first=rapport' || fail "the real file was not found (last: $(last_results))"
CLOSED_PR=$(launcher_closed_count)
chord Alt_L+Return
wait_log "[Loupiote] closed" $((CLOSED_PR + 1)) || fail "properties: the window did not close"
i=0; while ! grep -q "ShowItemProperties" "$FILEMANAGER_RECORD" 2>/dev/null && [ "$i" -lt 50 ]; do sleep 0.1; i=$((i + 1)); done
grep -qx "ShowItemProperties file://$INDEX_REAL_FILE" "$FILEMANAGER_RECORD" ||
    fail "properties: the file manager was not asked for the properties of the file ($(cat "$FILEMANAGER_RECORD" 2>/dev/null))"
echo "ok: Alt+Enter asks the file manager for the properties of the file itself"
sleep 0.4
reopen_launcher
CLOSED_NOW=$(launcher_closed_count)

# An action that fails (the file of the index is not there) leaves the window open, the keyboard in the field.
clear_entry 7
typed quok
wait_last 'results: 3 first=.*query=quok' || fail "results did not come back (last: $(last_results))"
chord Control_L+k
wait_menu || fail "menu: Ctrl+K did not open the menu"
menu_go "Afficher dans le dossier" || fail "menu: Show in Folder could not be reached ('$(menu_state)')"
sleep 0.2
press Return
wait_log "the file is no longer there" 1 || fail "menu: the failure of Show in Folder was not logged"
sleep 0.5
[ "$(launcher_closed_count)" = "$CLOSED_NOW" ] || fail "menu: a failed action closed the window"
[ "$(focus_in_field)" = yes ] || fail "menu: the keyboard is not in the field after a failed action"
echo "ok: a failed action is logged and leaves the window open"

# An application: its own declared action runs (the test one just runs "true").
clear_entry 4
typed factu
wait_last 'results: 2 first=Facture Express query=factu' || fail "the application was not found (last: $(last_results))"
chord Control_L+k
wait_menu || fail "menu: Ctrl+K did not open the menu"
set -- $(menu_state)
[ "$1" = 2 ] || fail "menu: expected Open and the application's own action, got '$(menu_state)'"
[ "$(menu_separators)" = 1 ] || fail "menu: Open and the application's own actions should be two families ($(menu_separators) separators)"
press Down
sleep 0.2
press Return
wait_log "action app-action:new-test on apps:loupiote-test-facture.desktop done" 1 || fail "menu: the application's own action did not run"
wait_log "[Loupiote] closed" $((CLOSED_NOW + 1)) || fail "menu: the window did not close after the application's action"
echo "ok: an application's own action runs and the window closes"
sleep 0.4

# A click on an action runs it; closing the window with the menu shown leaves no menu behind.
reopen_launcher
typed rapport
wait_last 'results: 1 first=rapport' || fail "results did not come back (last: $(last_results))"
CLOSED_NOW=$(launcher_closed_count)
chord Control_L+k
wait_menu || fail "menu: Ctrl+K did not open the menu"
set -- $(menu_row_center 8)
pointer "$1" "$2"
sleep 0.3
click
sleep 0.2
[ "$(clipboard_text)" = "rapport-test.txt" ] || fail "menu: a click on Copy Name did not copy the name (clipboard: '$(clipboard_text)')"
wait_log "[Loupiote] closed" $((CLOSED_NOW + 1)) || fail "menu: the window did not close after the click"
echo "ok: a click on an action runs it"
sleep 0.4
reopen_launcher
typed rapport
wait_last 'results: 1 first=rapport' || fail "results did not come back (last: $(last_results))"
chord Control_L+k
wait_menu || fail "menu: the menu did not open"
combo
sleep 0.6
[ "$(context_menus)" = 0 ] || fail "menu: the menu is still there after the window was closed ($(context_menus))"
reopen_launcher
[ "$(menu_state)" = hidden ] || fail "menu: the menu was still there after closing the window with the shortcut and reopening"
[ "$(results_visible)" = true ] || fail "menu: the results were not shown after reopening"
echo "ok: closing the window with the menu shown leaves no menu behind"
clear_entry 8
escape
wait_log "[Loupiote] closed" $((CLOSED_NOW + 3)) || fail "the launcher did not close"
sleep 0.4

# Races: the menu asked for and the window closed, reopened, typed into at once.
reopen_launcher
typed factu
wait_last 'results: 2 first=Facture Express query=factu' || fail "results did not come back (last: $(last_results))"
n=0
while [ "$n" -lt 20 ]; do
    chord Control_L+k
    escape
    escape
    combo
    chord Control_L+k
    typed a
    escape
    escape
    escape
    combo
    n=$((n + 1))
done
sleep 1
kill -0 "$SHELL_PID" 2>/dev/null || fail "menu: the shell died during the race"
[ "$(context_menus)" -le 1 ] || fail "menu: menus were left behind by the race ($(context_menus))"
# (The failure provoked on purpose above is logged as an error: it is the only one expected.)
if log_errors 'JS ERROR|CRITICAL' | grep -vF 'the file is no longer there' | grep -q .; then
    log_errors 'JS ERROR|CRITICAL' | grep -vF 'the file is no longer there' | head -5
    fail "menu: errors in the log after the race"
fi
echo "ok: asking for the menu while closing, reopening and typing leaves no error behind"
OPENED_NOW=$(grep -cF "[Loupiote] opened" "$LOG")
CLOSED_NOW=$(grep -cF "[Loupiote] closed" "$LOG")
if [ $((OPENED_NOW - CLOSED_NOW)) = 0 ]; then
    reopen_launcher
fi
clear_entry 8
fi

if part clicks; then
# How a click opens a result, set in the preferences (read at each click). Single (the default): one
# click opens. Double: one click chooses the row, a second one on it within GNOME's delay opens it;
# a click on another row only chooses that one.
# click_row <index>: the pointer on that row of results, then a left click.
click_row() {
    set -- $(result_row_center "$1")
    [ -n "${1:-}" ] || fail "clicks: no row to click"
    pointer "$1" "$2"
    sleep 0.15
}
fresh_start
typed quok
wait_last 'results: 3 first=.*query=quok' || fail "results did not come back (last: $(last_results))"
sleep 0.6
gsettings set org.gnome.shell.extensions.loupiote open-click double
sleep 0.5
ACTIVATED=$(grep -cF "activating " "$LOG")
FIRST=$(selected_row)
click_row 2
click
sleep 0.6
[ "$(launcher_shown)" = yes ] || fail "clicks: with the double click, one click closed the window"
[ "$(grep -cF "activating " "$LOG")" = "$ACTIVATED" ] || fail "clicks: with the double click, one click opened the result"
CHOSEN=$(selected_row)
[ "$CHOSEN" != "$FIRST" ] && [ "$CHOSEN" != none ] || fail "clicks: one click did not choose the row clicked (chosen: '$CHOSEN', before: '$FIRST')"
echo "ok: set to the double click, one click chooses the row and opens nothing"
click_row 0
click
sleep 0.6
[ "$(grep -cF "activating " "$LOG")" = "$ACTIVATED" ] || fail "clicks: a click on one row then another opened a result"
[ "$(selected_row)" != "$CHOSEN" ] || fail "clicks: the second row clicked was not chosen"
echo "ok: a click on another row only chooses that one"
CLOSED_NOW=$(launcher_closed_count)
click_row 1
click
click
wait_log "activating " $((ACTIVATED + 1)) || fail "clicks: a double click did not open the result"
wait_log "[Loupiote] closed" $((CLOSED_NOW + 1)) || fail "clicks: the window did not close after the double click"
echo "ok: a double click opens the result"
sleep 0.4
gsettings set org.gnome.shell.extensions.loupiote open-click single
sleep 0.5
reopen_launcher
typed quok
wait_last 'results: 3 first=.*query=quok' || fail "results did not come back (last: $(last_results))"
sleep 0.6
CLOSED_NOW=$(launcher_closed_count)
click_row 1
click
wait_log "activating " $((ACTIVATED + 2)) || fail "clicks: back to the single click, one click did not open the result"
wait_log "[Loupiote] closed" $((CLOSED_NOW + 1)) || fail "clicks: the window did not close after the click"
echo "ok: back to the single click, one click opens the result"
sleep 0.4
fi

# A quick setting: its row says its state; Enter turns it, says so, and the window closes.
if part quick; then
fresh_start
G="gsettings"
SCHEME=$(G_MESSAGES_DEBUG= $G get org.gnome.desktop.interface color-scheme 2>/dev/null)
G_MESSAGES_DEBUG= $G set org.gnome.desktop.interface color-scheme default
badge_of() { # badge_of <title>: the state shown on the right of that row, or "none"
    shell_eval "(function() { let found = 'none'; (function walk(a) { if (a.style_class === 'loupiote-row') { const labels = []; (function all(b) { if (b instanceof imports.gi.St.Label) labels.push(b); b.get_children().forEach(all); })(a); if (labels.map(l => l.text).join('').startsWith('$1')) { const badge = labels.find(l => (l.style_class || '').includes('loupiote-row-badge')); found = badge ? badge.text + (badge.style_class.includes('loupiote-row-badge-on') ? ' on' : ' off') : 'no badge'; } } a.get_children().forEach(walk); })(global.stage); return found; })()"
}
typed sombre
wait_last 'results: [0-9]+ first=Style sombre query=sombre' || fail "quick: the dark style was not found (last: $(last_results))"
# Every source has answered before Enter: turning the dark style restyles the whole shell, which
# would be counted in the time of a search still running.
# (The slowest source, the content, answers within 150 + 400 ms.)
sleep 0.8
[ "$(badge_of 'Style sombre')" = "Désactivé off" ] || fail "quick: the row should say the dark style is off ('$(badge_of 'Style sombre')')"
# A document holds the word too: it comes after, in its own section, and is not the one chosen.
grep -F "[Loupiote] results:" "$LOG" | tail -n 1 | grep -qF "first=Style sombre" || fail "quick: the dark style should be the first result, before the content ($(last_results))"
SHOWN=$(grep -cF "confirmation shown" "$LOG")
CLOSED_Q=$(launcher_closed_count)
press Return
wait_log "confirmation shown" $((SHOWN + 1)) || fail "quick: no confirmation once turned"
i=0; while [ "$(G_MESSAGES_DEBUG= $G get org.gnome.desktop.interface color-scheme 2>/dev/null)" != "'prefer-dark'" ] && [ "$i" -lt 30 ]; do sleep 0.1; i=$((i + 1)); done
[ "$(G_MESSAGES_DEBUG= $G get org.gnome.desktop.interface color-scheme 2>/dev/null)" = "'prefer-dark'" ] || fail "quick: Enter did not turn the dark style on"
wait_log "[Loupiote] closed" $((CLOSED_Q + 1)) || fail "quick: the window did not close after the confirmation"
reopen_launcher
typed sombre
wait_last 'results: [0-9]+ first=Style sombre query=sombre' || fail "quick: the dark style was not found again (last: $(last_results))"
[ "$(badge_of 'Style sombre')" = "Activé on" ] || fail "quick: the row should now say the dark style is on ('$(badge_of 'Style sombre')')"
G_MESSAGES_DEBUG= $G set org.gnome.desktop.interface color-scheme "$SCHEME"
echo "ok: a quick setting shows its state, Enter turns it, says so and closes the window"
fi

# Emoji after ":": a grid of tiles; the four arrows go through it by rows; Enter copies the character.
if part emoji; then
fresh_start
tiles() { # the number of tiles shown, and the characters of the first row
    shell_eval "(function() { const t = []; (function walk(a) { if ((a.style_class || '').split(' ').includes('loupiote-tile')) t.push(a); a.get_children().forEach(walk); })(global.stage); return t.length + ' ' + t.slice(0, 6).map(x => x.get_child().get_first_child().text).join(''); })()"
}
last_selected() { grep -F '[Loupiote] selected:' "$LOG" | tail -n 1 | sed 's/.*selected: //'; }
typed :coeur
# The line of ":coeur" itself: ":coe" and ":coeu" give twelve tiles too, in another order.
wait_last 'results: 12 first=.* query=:coeur$' || fail "emoji: ':coeur' did not fill the grid (last: $(last_results))"
TILES=$(tiles)
case "$TILES" in "12 ❤️"*) ;; *) fail "emoji: twelve tiles, the red heart first, expected ('$TILES')" ;; esac
# selected_after <key> <was>: presses the key and waits for the choice to move from <was>.
selected_after() {
    press "$1"
    i=0; while [ "$(last_selected)" = "$2" ] && [ "$i" -lt 30 ]; do sleep 0.1; i=$((i + 1)); done
    last_selected
}
FIRST=$(last_selected)
# Before going into the grid, left and right move the cursor in the field, to fix what was typed.
entry_cursor() {
    shell_eval "(function() { let e = null; (function f(a) { if (e) return; if (a.mapped && (a.style_class || '').split(' ').includes('loupiote-entry')) e = a; else a.get_children().forEach(f); })(global.stage); if (!e) return ''; const p = e.clutter_text.get_cursor_position(); return String(p === -1 ? e.get_text().length : p); })()"
}
[ "$(entry_cursor)" = 6 ] || fail "emoji: the cursor should be at the end of ':coeur' ($(entry_cursor))"
press Left
sleep 0.3
[ "$(entry_cursor)" = 5 ] || fail "emoji: before going into the grid, the left arrow should move the cursor ($(entry_cursor))"
press Right
sleep 0.3
[ "$(entry_cursor)" = 6 ] || fail "emoji: before going into the grid, the right arrow should move the cursor ($(entry_cursor))"
[ "$(last_selected)" = "$FIRST" ] || fail "emoji: the arrows in the field moved along the grid ('$(last_selected)')"
# Down goes into the grid; then the four arrows go through it.
BELOW=$(selected_after Down "$FIRST")
case "$BELOW" in emoji:emoji:*) ;; *) fail "emoji: the down arrow did not go to the next row ('$BELOW')" ;; esac
# (The first tile, chosen at once, is not logged as chosen: the red heart, as the tiles above say.)
TOP=$(selected_after Up "$BELOW")
case "$TOP" in "emoji:emoji:❤️") ;; *) fail "emoji: the up arrow did not come back to the first tile ('$TOP')" ;; esac
SECOND=$(selected_after Right "$TOP")
case "$SECOND" in emoji:emoji:*) ;; *) fail "emoji: the right arrow did not move along the grid ('$SECOND')" ;; esac
[ "$SECOND" != "$TOP" ] || fail "emoji: the right arrow did not move along the grid"
[ "$(selected_after Left "$SECOND")" = "$TOP" ] || fail "emoji: the left arrow did not move back along the grid"
SHOWN=$(grep -cF "confirmation shown" "$LOG")
CLOSED_E=$(launcher_closed_count)
press Return
wait_log "confirmation shown" $((SHOWN + 1)) || fail "emoji: no confirmation once copied"
[ "$(clipboard_text)" = "❤️" ] || fail "emoji: Enter did not copy the red heart (clipboard: '$(clipboard_text)')"
wait_log "[Loupiote] closed" $((CLOSED_E + 1)) || fail "emoji: the window did not close after the copy"
sleep 0.4
reopen_launcher
echo "ok: ':' shows a grid of emoji, the arrows go through it by rows, Enter copies the character"
fi

rows_shown() { # the titles of the rows shown, as the window says them, separated by ";"
    shell_eval "(function() { const out = []; (function walk(a) { if ((a.style_class || '') === 'loupiote-row' && a.visible) out.push((a.get_accessible_name?.() ?? '').split(',')[0]); a.get_children().forEach(walk); })(global.stage); return out.join(';'); })()"
}
wait_rows() { # wait_rows <expected titles, sorted, separated by ";">: until the rows shown are those
    i=0
    while [ "$i" -lt 60 ]; do
        [ "$(rows_shown | tr ';' '\n' | sort | tr '\n' ';')" = "$1;" ] && return 0
        sleep 0.1
        i=$((i + 1))
    done
    return 1
}

# What a search of files can say beyond words: a phrase, an exclusion, a time. Four made-up files
# share a word and have ages of their own (see index-service.js).
if part syntax; then
fresh_start
typed zebrure
wait_rows 'Zebrure brouillon.odt;Zebrure compte.odt;Zebrure recent.odt;Zebrure vieux.odt' || fail "syntax: the four files were not all found ($(rows_shown))"
clear_entry 7
typed 'zebrure -brouillon'
wait_rows 'Zebrure compte.odt;Zebrure recent.odt;Zebrure vieux.odt' || fail "syntax: -brouillon did not leave out the file ($(rows_shown))"
echo "ok: -word leaves out the files whose name has it"
clear_entry 18
typed '"zebrure compte"'
wait_rows 'Zebrure compte.odt' || fail "syntax: a phrase between quotes did not find the one file ($(rows_shown))"
echo "ok: a phrase between quotes finds the words together"
clear_entry 17
typed 'zebrure last 7 days'
wait_rows 'Zebrure recent.odt' || fail "syntax: 'last 7 days' did not keep the recent file ($(rows_shown))"
echo "ok: a time ('last 7 days') keeps the files that changed in it"
date_chip() { # the chip of the time read: its text, "hidden" or "none"
    shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-date-chip')) return a.visible ? a.get_label() : 'hidden'; for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage) || 'none'"
}
date_chip_center() {
    shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-date-chip') && a.visible) { const [x, y] = a.get_transformed_position(); const [w, h] = a.get_transformed_size(); return Math.round(x + w / 2) + ' ' + Math.round(y + h / 2); } for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)"
}
text_typed() { # the field's text (the quotes come back from the shell escaped)
    shell_eval "(function f(a) { if ((a.style_class || '').split(' ').includes('loupiote-entry')) return a.get_text(); for (const c of a.get_children()) { const r = f(c); if (r) return r; } return ''; })(global.stage)" | tr -d '\\'
}
[ "$(date_chip)" = "7 derniers jours ×" ] || fail "syntax: the chip should say the time read ('$(date_chip)')"
set -- $(date_chip_center)
pointer "$1" "$2"
sleep 0.3
click
i=0; while [ "$(text_typed)" != 'zebrure "last 7 days"' ] && [ "$i" -lt 30 ]; do sleep 0.1; i=$((i + 1)); done
[ "$(text_typed)" = 'zebrure "last 7 days"' ] || fail "syntax: a click on the chip did not put the words of the time between quotes ('$(text_typed)')"
[ "$(date_chip)" = hidden ] || fail "syntax: the chip stays after the time was left out ('$(date_chip)')"
wait_rows '' || fail "syntax: the words of the time between quotes are searched for, no file has them ($(rows_shown))"
echo "ok: the chip says the time read; a click leaves the time out and searches its words"
clear_entry 25
typed zebrure
wait_rows 'Zebrure brouillon.odt;Zebrure compte.odt;Zebrure recent.odt;Zebrure vieux.odt' || fail "syntax: the four files were not found again ($(rows_shown))"
[ "$(date_chip)" = hidden ] || fail "syntax: a chip is shown with no time in the text ('$(date_chip)')"
clear_entry 7
echo "ok: no chip when no time is read"
typed 'zebrure last 7 days'
wait_rows 'Zebrure recent.odt' || fail "syntax: 'last 7 days' did not keep the recent file again ($(rows_shown))"
clear_entry 19
typed 'zebrure in '"$(date -d '800 days ago' +%Y)"
wait_rows 'Zebrure vieux.odt' || fail "syntax: 'in <year>' did not keep the old file ($(rows_shown))"
clear_entry 17
typed 'zebrure la semaine derni'
sleep 0.5
typed 'ere'
sleep 0.8
[ "$(rows_shown)" = '' ] || fail "syntax: no file changed last week, but rows are shown ($(rows_shown))"
[ "$(empty_hint_text)" = 'Aucun résultat pour « zebrure » sur la période « La semaine dernière »' ] || fail "syntax: nothing found, the window does not say the time that narrowed it ('$(empty_hint_text)')"
clear_entry 28
typed '"zebrure co'
wait_rows 'Zebrure compte.odt' || fail "syntax: a phrase still being typed was not read as a prefix ($(rows_shown))"
clear_entry 11
echo "ok: a year, a time said in French, a phrase still being typed"
typed '-brouillon'
sleep 1
[ "$(rows_shown)" = '' ] || fail "syntax: an exclusion alone showed rows ($(rows_shown))"
clear_entry 10
typed '12 -3'
wait_last 'results: [0-9]+ first=9 ' || fail "syntax: a subtraction is no longer a calculation (last: $(last_results))"
clear_entry 5
echo "ok: an exclusion alone finds nothing; 12 -3 is still a calculation"
fi

# The content of documents: a section "Dans le contenu" with the passage, after the files; a file
# found by its name too is shown once, in the files.
if part content; then
fresh_start
section_rows() { # section_rows: "<section title>=<row titles>;..." as shown
    shell_eval "(function() { const out = []; (function walk(a) { if ((a.style_class || '') === 'loupiote-section-title') out.push('|' + a.text + ':'); if ((a.style_class || '') === 'loupiote-row' && a.visible) out.push((a.get_accessible_name?.() ?? '').split(',')[0] + ';'); a.get_children().forEach(walk); })(global.stage); return out.join(''); })()"
}
typed zibel
wait_log "query=zibel" 1 8 || fail "content: no search for 'zibel'"
i=0; while ! section_rows | grep -qF 'Dans le contenu:Notes diverses.txt'; do [ "$i" -lt 30 ] || break; sleep 0.1; i=$((i + 1)); done
section_rows | grep -qF '|Dans le contenu:Notes diverses.txt' || fail "content: a word of a document's content did not find it ('$(section_rows)')"
MARKED=$(shell_eval "(function() { const t = []; (function walk(a) { if ((a.style_class || '').includes('loupiote-row-subtitle-match')) t.push(a.text); a.get_children().forEach(walk); })(global.stage); return t.join(','); })()")
[ "$MARKED" = "zibeline" ] || fail "content: the word found should be marked in the passage ('$MARKED')"
clear_entry 6
typed quokk
wait_last 'results: [0-9]+ first=.*query=quokk' || fail "content: no results for 'quokk' (last: $(last_results))"
sleep 0.5
[ "$(section_rows | grep -o 'Quokka annuel.odt' | wc -l)" = 1 ] || fail "content: a file found by its name and its content is shown twice ('$(section_rows)')"
section_rows | grep -qF 'Dans le contenu' && fail "content: the file found by its name was repeated in the content ('$(section_rows)')"
clear_entry 6
# A word of one letter in the text is not asked of the content: "x zibel" finds what "zibel" finds.
typed "x zibel"
i=0; while ! section_rows | grep -qF 'Dans le contenu:Notes diverses.txt'; do [ "$i" -lt 40 ] || break; sleep 0.1; i=$((i + 1)); done
section_rows | grep -qF '|Dans le contenu:Notes diverses.txt' || fail "content: a lone letter kept the document from being found ('$(section_rows)')"
clear_entry 7
echo "ok: a word of a document finds it in a section of its own; a file found by its name is not repeated; a lone letter is left out"
fi

# A source switched off or on in the preferences takes effect at once, the window open: its results
# and its chip go, then come back.
if part sources; then
fresh_start
CHIPS=$(chip_info)
typed quok
wait_last 'results: 3 first=.*query=quok' || fail "sources: results did not come back (last: $(last_results))"
# (Without the debug messages of GLib, which this shell would print with the value.)
ENABLED=$(G_MESSAGES_DEBUG= gsettings get org.gnome.shell.extensions.loupiote providers-enabled 2>/dev/null)
gsettings set org.gnome.shell.extensions.loupiote providers-enabled "['apps']"
wait_log "[Loupiote] sources restarted: apps" || fail "sources: switching the files off did not restart the sources"
wait_last 'results: 0 first=- query=quok' || fail "sources: the files still answer once switched off (last: $(last_results))"
[ "$(chip_info)" = hidden ] || fail "sources: with one source left there is nothing to choose, yet the chips show ('$(chip_info)')"
gsettings set org.gnome.shell.extensions.loupiote providers-enabled "$ENABLED"
wait_log "[Loupiote] sources restarted: apps, files, paths" || fail "sources: switching the files back on did not start them with their paths"
wait_last 'results: 3 first=.*query=quok' || fail "sources: the files did not come back (last: $(last_results))"
[ "$(chip_info)" = "$CHIPS" ] || fail "sources: the chips did not come back ('$(chip_info)', were '$CHIPS')"
echo "ok: a source switched off or on takes effect at once, results and chips"
fi

if part longpath; then
fresh_start
# A folder too long for its row: the middle of the path gives way, the date and the size stay whole,
# and the whole path comes in a tip when the pointer rests on the row, and goes with the pointer.
# subtitle_info: "<folder>|<cut or whole>| · <date> · <size>|<cut or whole>" of the first row with such a line (the date and size are in the column on its right).
subtitle_info() {
    shell_eval "(function() { let line = null, column = null; (function w(a) { if (!a.mapped) return; const c = a.style_class || ''; if (!line && c === 'loupiote-row-subtitle-line') line = a; if (!column && c.includes('loupiote-row-column')) column = a; a.get_children().forEach(w); })(global.stage); if (!line || !column) return ''; const h = line.get_children()[0]; const labels = column.get_children(); const cut = labels.some(l => l.clutter_text.get_layout().is_ellipsized()); return [h.text, h.clutter_text.get_layout().is_ellipsized() ? 'cut' : 'whole', ' · ' + labels.map(l => l.text).join(' · '), cut ? 'cut' : 'whole', h.clutter_text.ellipsize, labels[0].clutter_text.ellipsize].join('|'); })()"
}
# tip_text: what the tip says, 'hidden' when it is not shown, 'none' when it was never made.
tip_text() {
    shell_eval "(function() { let out = 'none'; (function w(a) { if ((a.style_class || '').includes('loupiote-tip')) out = a.visible && a.mapped ? a.text : 'hidden'; a.get_children().forEach(w); })(global.stage); return out; })()"
}
wait_tip() { # wait_tip <expected text> <seconds>
    i=0
    while [ "$i" -lt $(($2 * 20)) ]; do
        [ "$(tip_text)" = "$1" ] && return 0
        sleep 0.05
        i=$((i + 1))
    done
    return 1
}
clear_entry 8
typed sphinx
wait_last 'results: 1 first=sphinx-inventaire.odt query=sphinx' || fail "long path: the file was not found (last: $(last_results))"
sleep 0.5
INFO=$(subtitle_info)
FOLDER=$(echo "$INFO" | cut -d'|' -f1)
[ "$(echo "$INFO" | cut -d'|' -f2)" = cut ] || fail "long path: the folder is not cut short ($INFO)"
[ "$(echo "$INFO" | cut -d'|' -f4)" = whole ] || fail "long path: the date and size are cut ($INFO)"
[ "$(echo "$INFO" | cut -d'|' -f5)" = 2 ] || fail "long path: the folder is not cut in the middle ($INFO)"
[ "$(echo "$INFO" | cut -d'|' -f6)" = 0 ] || fail "long path: the date and size may be cut ($INFO)"
case "$(echo "$INFO" | cut -d'|' -f3)" in " · "*) ;; *) fail "long path: the date and size are missing ($INFO)" ;; esac
case "$FOLDER" in *"Pièces justificatives numérisées en attente de classement") ;; *) fail "long path: the label does not hold the whole folder ($FOLDER)" ;; esac
echo "ok: the folder of a long path is cut short, its date and size stay whole"

# Not before the pointer has stayed still on the row, and every movement starts the wait again.
GEOMETRY=$(actor_geometry 'loupiote-row')
set -- $GEOMETRY
PX=$(($1 + $3 / 2))
PY=$(($2 + $4 / 2))
pointer $PX $PY
sleep 0.6
[ "$(tip_text)" != "$FOLDER" ] || fail "long path: the tip came at once"
move 4 0
sleep 0.6
# 1.2 s or more after the pointer came, 0.6 s after the last movement: only a wait that restarted is still running.
[ "$(tip_text)" != "$FOLDER" ] || fail "long path: a movement did not start the wait again"
wait_tip "$FOLDER" 3 || fail "long path: the tip did not show the whole path ($(tip_text))"
# Inside the screen.
TIP_BOX=$(shell_eval "(function() { let out = ''; (function w(a) { if ((a.style_class || '').includes('loupiote-tip') && a.mapped) { const [x, y] = a.get_transformed_position(); const [w, h] = a.get_transformed_size(); out = [x, y, x + w, y + h].map(Math.round).join(' '); } a.get_children().forEach(w); })(global.stage); return out; })()")
set -- $TIP_BOX
[ "$1" -ge 0 ] && [ "$2" -ge 0 ] && [ "$3" -le 1280 ] && [ "$4" -le 800 ] || fail "long path: the tip is not inside the screen ($TIP_BOX)"
# Next to the pointer: a little to its right, and under it.
[ "$1" -ge $((PX + 4)) ] && [ "$1" -le $((PX + 40)) ] && [ "$2" -gt $PY ] && [ "$2" -le $((PY + 50)) ] || fail "long path: the tip is not next to the pointer at $((PX + 4)) $PY ($TIP_BOX)"
echo "ok: the whole path shows in a tip after the pointer rests on the row ($TIP_BOX)"

# It goes with a movement, even one that stays on the row.
move 6 0
wait_tip hidden 2 || fail "long path: the tip stayed when the pointer moved ($(tip_text))"
wait_tip "$FOLDER" 3 || fail "long path: the tip did not come back after the pointer stopped ($(tip_text))"
# And when the pointer leaves.
pointer 5 5
wait_tip hidden 3 || fail "long path: the tip stayed when the pointer left ($(tip_text))"
# And with a key (one that changes nothing else: the shift key alone).
pointer $PX $PY
wait_tip "$FOLDER" 3 || fail "long path: the tip did not come back ($(tip_text))"
press Shift_L
sleep 0.4
[ "$(tip_text)" = hidden ] || fail "long path: the tip stayed after a key was pressed ($(tip_text))"
# And when the list changes with no key at all (the text set from the shell): no result is left.
move 3 0
wait_tip "$FOLDER" 3 || fail "long path: the tip did not come back after the key ($(tip_text))"
shell_eval "(function() { (function w(a) { if ((a.style_class || '').includes('loupiote-entry') && a.set_text) a.set_text('sphinxz'); a.get_children().forEach(w); })(global.stage); return 'set'; })()" >/dev/null
wait_last 'results: 0 first=- query=sphinxz' || fail "long path: the text set did not empty the list (last: $(last_results))"
sleep 0.4
[ "$(tip_text)" = hidden ] || fail "long path: the tip stayed after the list changed ($(tip_text))"
sleep 1.2
[ "$(tip_text)" = hidden ] || fail "long path: the tip came back over an empty list ($(tip_text))"
# And when the window closes with no key and no movement (the keyboard taken away by the shell).
clear_entry 8
typed sphinx
wait_last 'results: 1 first=sphinx-inventaire.odt query=sphinx' || fail "long path: the file was not found again (last: $(last_results))"
sleep 0.5
pointer 5 5
sleep 0.2
pointer $PX $PY
wait_tip "$FOLDER" 3 || fail "long path: the tip did not come back on the row found again ($(tip_text))"
CLOSED_TIP=$(launcher_closed_count)
shell_eval "(function() { global.stage.set_key_focus(null); return 'unset'; })()" >/dev/null
wait_log "[Loupiote] closed" $((CLOSED_TIP + 1)) || fail "long path: taking the keyboard away did not close the window"
sleep 0.2
[ "$(tip_text)" = hidden ] || fail "long path: the tip stayed after the window closed ($(tip_text))"
reopen_launcher
echo "ok: the tip goes when the pointer leaves, the list changes or the window closes"
# A folder that is not cut has nothing more to say: no tip.
clear_entry 8
typed quok
wait_last 'results: 3 first=.*query=quok' || fail "long path: the short paths were not found (last: $(last_results))"
sleep 0.4
GEOMETRY=$(actor_geometry 'loupiote-row')
set -- $GEOMETRY
pointer $(($1 + $3 / 2)) $(($2 + $4 / 2))
sleep 2.2
[ "$(tip_text)" = hidden ] || fail "long path: a tip showed for a path that is not cut ($(tip_text))"
echo "ok: no tip when the folder is not cut"
pointer 5 5

# The tip can be turned off: the folder is still cut short, nothing shows.
LOU=org.gnome.shell.extensions.loupiote
gsettings set $LOU path-tip false || fail "could not turn the tip off"
clear_entry 8
typed sphinx
wait_last 'results: 1 first=sphinx-inventaire.odt query=sphinx' || fail "setting: the file was not found (last: $(last_results))"
sleep 0.5
GEOMETRY=$(actor_geometry 'loupiote-row')
set -- $GEOMETRY
pointer $(($1 + $3 / 2)) $(($2 + $4 / 2))
sleep 2.2
[ "$(tip_text)" != "$FOLDER" ] || fail "setting: the tip showed with the setting off"
gsettings set $LOU path-tip true
move 3 0
wait_tip "$FOLDER" 3 || fail "setting: the tip did not come back with the setting on ($(tip_text))"
echo "ok: the setting turns the tip off"
pointer 5 5

# The date and the size can each be left out, and a folder left alone is still cut in the middle with its tip.
seps() { echo "$1" | awk -F' · ' '{print NF - 1}'; }
search_sphinx() {
    clear_entry 8
    typed sphinx
    wait_last 'results: 1 first=sphinx-inventaire.odt query=sphinx' || fail "details: the file was not found (last: $(last_results))"
    sleep 0.5
}
gsettings set $LOU show-file-size false
search_sphinx
TAIL=$(subtitle_info | cut -d'|' -f3)
[ "$(seps "$TAIL")" = 1 ] || fail "details: the date alone should follow the folder ($TAIL)"
echo "$TAIL" | grep -qE '[0-9] ?(k?[oB]|[kMG]B|[kMG]o)$' && fail "details: a size shows with the size off ($TAIL)"
gsettings set $LOU show-file-size true
gsettings set $LOU show-file-date false
search_sphinx
TAIL=$(subtitle_info | cut -d'|' -f3)
[ "$(seps "$TAIL")" = 1 ] || fail "details: the size alone should follow the folder ($TAIL)"
echo "$TAIL" | grep -qE '[0-9] ?(k?[oB]|[kMG]B|[kMG]o)$' || fail "details: the size is missing with the date off ($TAIL)"
echo "ok: the date and the size can each be turned off"
gsettings set $LOU show-file-size false
search_sphinx
[ -z "$(subtitle_info)" ] || fail "details: a split line is shown with nothing to follow the folder ($(subtitle_info))"
ALONE=''
for _try in 1 2 3 4 5 6 7 8 9 10; do
    ALONE=$(shell_eval "(function() { let out = ''; (function w(a) { if (out) return; if ((a.style_class || '') === 'loupiote-row-subtitle' && a.mapped && (a.text.startsWith('/') || a.text.startsWith('~'))) out = [a.text, a.clutter_text.get_layout().is_ellipsized() ? 'cut' : 'whole', a.clutter_text.ellipsize].join('|'); a.get_children().forEach(w); })(global.stage); return out; })()")
    case "$ALONE" in *"|cut|"*) break ;; esac
    sleep 0.5
done
case "$ALONE" in *"|cut|2") ;; *) fail "details: the folder alone is not cut in the middle ($ALONE)" ;; esac
GEOMETRY=$(actor_geometry 'loupiote-row')
set -- $GEOMETRY
pointer $(($1 + $3 / 2)) $(($2 + $4 / 2))
wait_tip "$FOLDER" 3 || fail "details: the folder alone has no tip ($(tip_text))"
echo "ok: with no date and no size, the folder is cut in the middle and has its tip"
pointer 5 5
gsettings reset $LOU show-file-size
gsettings reset $LOU show-file-date
fi

if part menuheading; then
fresh_start
# The heading of the menu of a file: a long folder gives way at its START (the folder that holds the
# file stays in sight) and the menu stays no wider than its heading may be; a short folder is whole.
# heading_info: "<folder>|<is cut: cut or whole>|<ellipsize mode>|<menu width>"
heading_info() {
    shell_eval "(function() { let out = ''; (function f(a) { if (out) return; if ((a.style_class || '').includes('loupiote-context-heading') && a.mapped) { const labels = []; (function g(b) { if (b.clutter_text) labels.push(b); b.get_children().forEach(g); })(a); const where = labels[1]; let menu = a; while (menu && !(menu.style_class || '').includes('loupiote-context-menu')) menu = menu.get_parent(); out = [where.text, where.clutter_text.get_layout().is_ellipsized() ? 'cut' : 'whole', where.clutter_text.ellipsize, Math.round((menu ?? a).get_transformed_size()[0])].join('|'); return; } a.get_children().forEach(f); })(global.stage); return out; })()"
}
clear_entry 8
typed sphinx
wait_last 'results: 1 first=sphinx-inventaire.odt query=sphinx' || fail "menu heading: the file was not found (last: $(last_results))"
sleep 0.5
chord Control_L+k
wait_menu || fail "menu heading: Ctrl+K did not open the menu"
sleep 0.3
INFO=$(heading_info)
[ "$(echo "$INFO" | cut -d'|' -f2)" = cut ] || fail "menu heading: the long folder is not cut ($INFO)"
[ "$(echo "$INFO" | cut -d'|' -f3)" = 1 ] || fail "menu heading: the folder is not cut at its start ($INFO)"
[ "$(echo "$INFO" | cut -d'|' -f4)" -le 420 ] || fail "menu heading: the menu is too wide ($INFO)"
echo "ok: the long folder of the menu is cut at its start, the menu stays narrow ($INFO)"
press Escape
sleep 0.4
clear_entry 8
typed "quokka annuel"
wait_last 'results: ' || fail "menu heading: the short folder file was not found"
sleep 0.5
chord Control_L+k
wait_menu || fail "menu heading: Ctrl+K did not open the menu of the short folder"
sleep 0.3
INFO=$(heading_info)
[ "$(echo "$INFO" | cut -d'|' -f2)" = whole ] || fail "menu heading: a short folder is cut ($INFO)"
echo "ok: a short folder of the menu is shown whole ($INFO)"
press Escape
sleep 0.3
fi

# Opening a file is covered by the unit tests, with an injected opener: the files here do not exist.
fresh_start
typed quok
wait_last 'results: 3 first=.*query=quok' || fail "results did not come back (last: $(last_results))"

grep 'perf query to final results:' "$LOG" | sed -n 's/.*final results: \([0-9.]*\) ms.*/\1/p' >"$LOG.q"
[ -s "$LOG.q" ] || fail "no timing was recorded for the final results"
WORST=$(sort -n "$LOG.q" | tail -n 1)
echo "keystroke to complete results, files included, 50 ms debounce included (this VM): worst ${WORST} ms, budget ${FILES_BUDGET_MS} ms"
awk -v w="$WORST" -v b="$FILES_BUDGET_MS" 'BEGIN { exit !(w + 0 <= b + 0) }' || fail "results took longer than ${FILES_BUDGET_MS} ms"

# ---- Resuming the search left (an option, off by default) ----
if part resume; then
    fresh_start
    SCHEMA=org.gnome.shell.extensions.loupiote
    entry_state() { # the text in the field, then what is selected in it
        shell_eval "(function f(a) { if ((a.style_class || '').split(' ').includes('loupiote-entry')) return a.get_text() + '|' + (a.clutter_text.get_selection() || ''); for (const c of a.get_children()) { const r = f(c); if (r) return r; } return ''; })(global.stage)"
    }
    reopen() { # close the window with the shortcut (Escape would clear the text first), then open it again
        closed_before=$(grep -cF "[Loupiote] closed" "$LOG")
        opened_before=$(grep -cF "[Loupiote] opened" "$LOG")
        combo
        wait_log "[Loupiote] closed" $((closed_before + 1)) || fail "resume: the launcher did not close"
        combo
        wait_log "[Loupiote] opened" $((opened_before + 1)) || fail "resume: the launcher did not open again"
        sleep 0.4
    }
    state_is() { # state_is <expected>: polls for a moment
        i=0
        while [ "$(entry_state)" != "$1" ] && [ "$i" -lt 20 ]; do sleep 0.1; i=$((i + 1)); done
        [ "$(entry_state)" = "$1" ]
    }
    [ "$(gsettings get "$SCHEMA" resume-last-search 2>/dev/null | tail -n 1)" = false ] || fail "resume: the option should be off by default"
    typed zzresume
    sleep 0.5
    reopen
    state_is '|' || fail "resume: with the option off, the text came back ('$(entry_state)')"
    echo "ok: the search left does not come back unless asked"
    gsettings set "$SCHEMA" resume-last-search true || fail "could not turn the resume on"
    sleep 0.3
    typed zzresume
    sleep 0.5
    reopen
    state_is 'zzresume|zzresume' || fail "resume: the search left should come back selected ('$(entry_state)')"
    echo "ok: the search left comes back, selected"
    typed q
    state_is 'q|' || fail "resume: typing should replace the text ('$(entry_state)')"
    echo "ok: typing replaces it"
    reopen
    state_is 'q|q' || fail "resume: the newest search should come back ('$(entry_state)')"
    press BackSpace
    sleep 0.3
    reopen
    state_is '|' || fail "resume: closing on an empty field should leave nothing ('$(entry_state)')"
    echo "ok: an empty field leaves nothing to bring back"
    typed zzesc
    sleep 0.3
    escape
    sleep 0.3
    reopen
    state_is '|' || fail "resume: a search cleared with Escape came back ('$(entry_state)')"
    echo "ok: a search cleared with Escape is not brought back"
    # (An application of the test: choosing it runs `true`, whatever else is installed.)
    typed "facture express"
    wait_last 'first=Facture Express query=facture express' || fail "resume: the test application was not found ($(last_results))"
    press Return
    sleep 1
    reopen_launcher
    state_is '|' || fail "resume: a search that led to a choice came back ('$(entry_state)')"
    echo "ok: a search that led to a choice is not brought back"
    typed zzresume
    sleep 0.3
    gsettings set "$SCHEMA" resume-last-search false || fail "could not turn the resume off"
    sleep 0.3
    reopen
    gsettings set "$SCHEMA" resume-last-search true
    sleep 0.3
    reopen
    state_is '|' || fail "resume: turning the option off should forget the search ('$(entry_state)')"
    echo "ok: turning the option off forgets the search"
    gsettings reset "$SCHEMA" resume-last-search
fi

# ---- A word typed again: its files come with the first results, and the rows shown stay ----
if part retype; then
    fresh_start
    rows_kept() { # rows_kept mark: marks the rows shown (says how many); rows_kept: "<rows still marked> <rows>"
        shell_eval "(function() { const out = []; (function walk(a) { if ((a.style_class || '').split(' ').includes('loupiote-row')) out.push(a); else a.get_children().forEach(walk); })(global.stage); if ('${1:-}' === 'mark') { out.forEach(r => { r.lpKept = true; }); return String(out.length); } return out.filter(r => r.lpKept === true).length + ' ' + out.length; })()"
    }
    results_lines() { grep -cF '[Loupiote] results:' "$LOG" || true; }
    typed quok
    wait_last 'results: 3 first=.* query=quok$' || fail "retype: the quokka files were not found (last: $(last_results))"
    sleep 0.6
    [ "$(rows_kept mark)" = 3 ] || fail "retype: three rows expected ($(rows_kept))"
    # The same search again (a space after the word is the same text): the rows shown are kept, not built anew.
    n=$(results_lines)
    typed ' '
    wait_log '[Loupiote] results:' $((n + 1)) 4 || fail "retype: no new results for the same text"
    sleep 0.6
    [ "$(rows_kept)" = "3 3" ] || fail "retype: the rows were built anew for the same results ($(rows_kept))"
    echo "ok: the rows of the results still shown are kept"
    # One more letter: the same rows stay, their highlighted letters follow the text.
    matched() { # the highlighted letters of each row shown, in order
        shell_eval "(function() { const out = []; (function walk(a) { if ((a.style_class || '').split(' ').includes('loupiote-row') && !(a.style_class || '').includes('tile')) { const m = []; (function w(b) { if ((b.style_class || '') === 'loupiote-row-match') m.push(b.text); b.get_children().forEach(w); })(a); out.push(m.join('')); } else a.get_children().forEach(walk); })(global.stage); return out.join(';'); })()"
    }
    # (Both texts asked once already: a text never typed has no answer kept, its section waits for the index.)
    clear_entry 1
    typed k
    wait_last 'results: 3 first=.* query=quokk$' || fail "retype: the quokka files were not found with one more letter (last: $(last_results))"
    sleep 0.6
    clear_entry 1
    wait_last 'results: 3 first=.* query=quok$' || fail "retype: the quokka files were not found again (last: $(last_results))"
    sleep 0.6
    [ "$(matched | tr 'Q' 'q')" = "quok;quok;quok" ] || fail "retype: the highlighted letters did not follow one letter less ('$(matched)')"
    rows_kept mark >/dev/null
    typed k
    wait_last 'results: 3 first=.* query=quokk$' || fail "retype: the quokka files were not found with one more letter (last: $(last_results))"
    sleep 0.6
    [ "$(rows_kept)" = "3 3" ] || fail "retype: the rows were built anew for one more letter ($(rows_kept))"
    [ "$(matched | tr 'Q' 'q')" = "quokk;quokk;quokk" ] || fail "retype: the highlighted letters did not follow the text ('$(matched)')"
    echo "ok: one more letter keeps the rows and highlights it"
    clear_entry 5
    # A result that keeps its place but changes what it says (the calculator) is drawn again.
    first_title() { # the title shown by the first row
        shell_eval "(function() { let row = null; (function walk(a) { if (row) return; if ((a.style_class || '').split(' ').includes('loupiote-row')) { row = a; return; } a.get_children().forEach(walk); })(global.stage); if (!row) return ''; const t = []; (function w(b) { if ((b.style_class || '') === 'loupiote-row-title') b.get_children().forEach(l => t.push(l.text)); else b.get_children().forEach(w); })(row); return t.join(''); })()"
    }
    typed '2+2'
    wait_last 'results: 1 first=4 query=2\+2$' || fail "retype: no answer for 2+2 (last: $(last_results))"
    sleep 0.4
    clear_entry 1
    typed 3
    wait_last 'results: 1 first=5 query=2\+3$' || fail "retype: no answer for 2+3 (last: $(last_results))"
    sleep 0.4
    [ "$(first_title)" = 5 ] || fail "retype: the answer shown did not change with the calculation ('$(first_title)')"
    echo "ok: an answer that changes is drawn again"
    clear_entry 3
    sleep 0.6
    # Typed again: the first results shown for the word already hold its files (the index's last answer).
    n=$(results_lines)
    typed quok
    wait_last 'results: 3 first=.* query=quok$' || fail "retype: the quokka files were not found again (last: $(last_results))"
    first=$(grep -F '[Loupiote] results:' "$LOG" | tail -n +$((n + 1)) | grep -E 'query=quok$' | head -n 1)
    case "$first" in *"results: 3 "*) ;; *) fail "retype: the files of a word typed again came after the first results ($first)" ;; esac
    echo "ok: a word typed again shows its files with the first results"
    clear_entry 4
    sleep 0.6
    # A setting changed: the answers kept are forgotten, the files come from the index again.
    gsettings set org.gnome.shell.extensions.loupiote show-file-size false || fail "retype: could not change a setting"
    sleep 0.5
    n=$(results_lines)
    typed quok
    wait_last 'results: 3 first=.* query=quok$' || fail "retype: the quokka files were not found after a setting changed (last: $(last_results))"
    first=$(grep -F '[Loupiote] results:' "$LOG" | tail -n +$((n + 1)) | grep -E 'query=quok$' | head -n 1)
    case "$first" in *"results: 3 "*) fail "retype: the answer kept before a setting changed was shown ($first)" ;; esac
    echo "ok: a setting changed forgets the answers kept"
    gsettings reset org.gnome.shell.extensions.loupiote show-file-size
    clear_entry 4
fi

# ---- Thumbnails of images and PDF files, once GNOME made them ----
if part thumbs; then
    fresh_start
    default=$(gsettings get org.gnome.shell.extensions.loupiote show-thumbnails 2>/dev/null | tail -n 1)
    [ "$default" = false ] || fail "thumbs: the thumbnails should be off by default ($default)"
    gsettings set org.gnome.shell.extensions.loupiote show-thumbnails true || fail "thumbs: could not turn the thumbnails on"
    sleep 0.5
    icon_files() { # what each row shows in its square, in order: "thumb:<file of the thumbnail>", the file of its icon, or "-" (a theme icon)
        shell_eval "(function() { const out = []; (function walk(a) { if ((a.name || '').startsWith('loupiote-thumbnail ')) out.push('thumb:' + a.name.slice(19)); else if ((a.style_class || '') === 'loupiote-row-icon') out.push(a.gicon && a.gicon.file ? a.gicon.file.get_path() : '-'); a.get_children().forEach(walk); })(global.stage); return out.join(';'); })()"
    }
    # thumb_geometry: "<width>x<height> of the thumbnail drawn, <width>x<height> of its square, <x>,<y> of the thumbnail in it" (empty: none shown yet).
    thumb_geometry() {
        shell_eval "(function() { let t = null; const sides = []; (function walk(a) { if ((a.name || '').startsWith('loupiote-thumbnail ')) t = a; if ((a.style_class || '') === 'loupiote-row-icon' && a.mapped) sides.push(Math.round(a.get_parent().width)); a.get_children().forEach(walk); })(global.stage); if (!t || t.width === 0) return ''; const p = t.get_parent(); return Math.round(t.width) + 'x' + Math.round(t.height) + ' ' + Math.round(p.width) + 'x' + Math.round(p.height) + ' ' + Math.round(t.x) + ',' + Math.round(t.y); })()"
    }
    wait_icons() { # wait_icons <expected>: polls for a few seconds
        i=0
        while [ "$(icon_files)" != "$1" ] && [ "$i" -lt 40 ]; do sleep 0.1; i=$((i + 1)); done
        [ "$(icon_files)" = "$1" ]
    }
    typed zimage
    wait_icons "thumb:$(basename "$THUMBNAIL")" || fail "thumbs: the thumbnail GNOME made is not the icon of the image ('$(icon_files)')"
    echo "ok: an image shows the thumbnail GNOME made"
    # The thumbnail is wide (4:3): drawn whole, as wide as the square of an icon and three quarters as
    # high, never stretched to a square; the square keeps its size.
    i=0
    while [ -z "$(thumb_geometry)" ] && [ "$i" -lt 40 ]; do sleep 0.1; i=$((i + 1)); done
    geometry=$(thumb_geometry)
    echo "$geometry" | awk '{ split($1, t, "x"); split($2, q, "x"); split($3, at, ","); ok = (t[1] == q[1] && q[1] == q[2] && t[2] < t[1] && (t[2] - t[1] * 0.75) ^ 2 <= 1 && q[1] >= 16 && at[1] == 0 && (at[2] - (q[2] - t[2]) / 2) ^ 2 <= 1); exit !ok }' \
        || fail "thumbs: the thumbnail is not drawn whole and centred in its square, in its own proportions ('$geometry': thumbnail, square, place)"
    echo "ok: the thumbnail keeps its proportions in the square of the icon ($geometry)"
    clear_entry 6
    typed quokka
    sleep 1
    case "$(icon_files)" in *thumb:*|'') fail "thumbs: an image with no thumbnail should keep its icon ('$(icon_files)')" ;; esac
    echo "ok: an image without a thumbnail keeps its icon"
    clear_entry 6
    typed facture
    sleep 1
    case "$(icon_files)" in *thumb:*|'') fail "thumbs: a PDF with no thumbnail should keep its icon ('$(icon_files)')" ;; esac
    clear_entry 7
    gsettings set org.gnome.shell.extensions.loupiote show-thumbnails false || fail "thumbs: could not turn the thumbnails off"
    sleep 0.5
    typed zimage
    wait_last 'results: [1-9][0-9]* first=zimage-red.png query=zimage' || fail "thumbs: the image was not found with the thumbnails off (last: $(last_results))"
    sleep 0.5
    case "$(icon_files)" in *thumb:*|'') fail "thumbs: the thumbnail shows although it is turned off ('$(icon_files)')" ;; esac
    echo "ok: turned off, the icon stays"
    clear_entry 6
    gsettings set org.gnome.shell.extensions.loupiote show-thumbnails true
    sleep 0.5
    typed zimage
    wait_icons "thumb:$(basename "$THUMBNAIL")" || fail "thumbs: the thumbnail does not come back once turned on ('$(icon_files)')"
    echo "ok: turned on again, it comes back"
    clear_entry 6
    # What the thumbnails cost to show the list: "show results" of searches whose rows are images, on and off.
    show_times() { # show_times <on|off>: writes the time to show the results of 12 searches (ms), sorted, in "$LOG.<on|off>" (not on the output: fail must stay readable)
        gsettings set org.gnome.shell.extensions.loupiote show-thumbnails "$([ "$1" = on ] && echo true || echo false)"
        sleep 0.5
        before=$(grep -c 'perf show results:' "$LOG")
        round=0
        while [ "$round" -lt 12 ]; do
            typed zimage
            sleep 0.5
            clear_entry 6
            sleep 0.3
            round=$((round + 1))
        done
        grep 'perf show results:' "$LOG" | tail -n +$((before + 1)) | sed -n 's/.*results: \([0-9.]*\) ms.*/\1/p' | sort -n >"$LOG.$1"
    }
    show_times off
    show_times on
    MED_OFF=$(awk '{ v[NR] = $1 } END { printf "%s", v[int((NR + 1) / 2)] }' "$LOG.off")
    MED_ON=$(awk '{ v[NR] = $1 } END { printf "%s", v[int((NR + 1) / 2)] }' "$LOG.on")
    echo "ok: time to show the rows (this VM), median: thumbnails off ${MED_OFF} ms, on ${MED_ON} ms"
    awk -v a="$MED_ON" -v b="$MED_OFF" 'BEGIN { exit !(a + 0 <= b + 2) }' || fail "thumbs: showing the rows is slower with the thumbnails (${MED_ON} ms against ${MED_OFF} ms)"
    gsettings reset org.gnome.shell.extensions.loupiote show-thumbnails
fi

# ---- The state of the file index, under the results ----
if part indexstate; then
    fresh_start
    index_note() { # the line under the results: its text, "hidden" or "none"
        shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-index-note')) return a.visible ? a.text : 'hidden'; for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage) || 'none'" | sed 's/\xe2\x80\xaf/ /g; s/\xc2\xa0/ /g' # (French sets a no-break space before the %)
    }
    # The percent and the colon are separated by non-breaking spaces here: read as plain ones, so the sentence is compared as it is written.
    plain_note() { index_note | sed 's/\xc2\xa0/ /g; s/\xe2\x80\xaf/ /g'; }
    wait_note() { # wait_note <text, or hidden>: polls for a few seconds
        i=0
        while [ "$(plain_note)" != "$1" ] && [ "$i" -lt 40 ]; do sleep 0.1; i=$((i + 1)); done
        [ "$(plain_note)" = "$1" ]
    }
    typed zebrure
    wait_rows 'Zebrure brouillon.odt;Zebrure compte.odt;Zebrure recent.odt;Zebrure vieux.odt' || fail "indexstate: the files were not found ($(rows_shown))"
    wait_note hidden || fail "indexstate: a line is shown while the index is fine ('$(index_note)')"
    echo "ok: nothing is said while the index is fine"
    clear_entry 8
    echo 'Processing…|0.63' >"$INDEX_MINER_FILE"
    sleep 3.2
    typed zebrure
    wait_rows 'Zebrure brouillon.odt;Zebrure compte.odt;Zebrure recent.odt;Zebrure vieux.odt' || fail "indexstate: results are held back while the indexer works ($(rows_shown))"
    wait_note 'Indexation en cours (63 %) : des fichiers récents peuvent manquer.' || fail "indexstate: the line for a busy indexer is wrong ('$(index_note)')"
    echo "ok: a busy indexer is said, the results still shown"
    clear_entry 8
    wait_note hidden || fail "indexstate: the line stays with an empty field ('$(index_note)')"
    echo 'Idle|1' >"$INDEX_MINER_FILE"
    sleep 3.2
    typed zebrure
    wait_rows 'Zebrure brouillon.odt;Zebrure compte.odt;Zebrure recent.odt;Zebrure vieux.odt' || fail "indexstate: files not found again ($(rows_shown))"
    wait_note hidden || fail "indexstate: the line stays once the indexer is idle ('$(index_note)')"
    echo "ok: the line goes when the indexer is idle"
    clear_entry 8
    kill "$INDEX_PID" 2>/dev/null
    INDEX_PID=
    sleep 3.2
    typed zebrure
    wait_note 'La recherche de fichiers est indisponible : activez-la dans Paramètres › Recherche.' || fail "indexstate: the line for a missing index is wrong ('$(index_note)') DIAG: $(grep -nE 'Loupiote\] (perf|results|.*index|.*unavailable|.*failed|.*no answer)' "$LOG" | tail -14 | sed 's/^.*\[Loupiote\]/|/' | tr '\n' ' ')"
    echo "ok: a missing index is said"
    clear_entry 8
fi

# GNOME 51 warns at each use of a deprecated name: Loupiote uses none.
DEPRECATED=$(grep -cE "St\.ButtonMask\.(ONE|THREE) is deprecated" "$LOG")
[ "$DEPRECATED" = 0 ] || fail "deprecated names of the mouse buttons are used ($DEPRECATED warnings)"
# (The failures provoked on purpose are the errors expected: Show in Folder of a file that is gone, and the index stopped in the test of its state.)
ERRORS=$(grep -iE "$EXTENSION_ERROR_PATTERN" "$LOG" | grep -vF -e 'the file is no longer there' -e 'LocalSearch3 exited' | wc -l)
echo "log lines mentioning an error about the extension: $ERRORS"
if [ "$ERRORS" -gt 0 ]; then
    grep -iE "$EXTENSION_ERROR_PATTERN" "$LOG" | grep -vF -e 'the file is no longer there' -e 'LocalSearch3 exited' | head -10
    fail "errors found in the shell log"
fi
echo "PASS"
