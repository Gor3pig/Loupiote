#!/bin/sh
# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later
# Runs inside the private D-Bus session started by openclose.sh. Do not call directly.
set -u

NAME=$1
ENABLE=$2
CYCLES=$3
UUID=$4
LOG_FILE=$5
. "$(dirname "$0")/lib.sh"

SCHEMA=org.gnome.shell.extensions.loupiote
# Budget for the synchronous part of opening the launcher (ms). The first open
# builds the actors, so it is the slowest.
OPEN_BUDGET_MS=50
# Growth allowed for what the JavaScript heap keeps alive after a collection, over the cycles
# that follow the warm-up (measured: about 110 kB, a fixed cost; this catches a leak of a few kB per cycle).
MAX_HEAP_GROWTH=262144

start_shell "$LOG_FILE"
wait_for_extension

if [ "$ENABLE" = 1 ]; then
    gsettings set "$SCHEMA" debug-timings true || fail "could not set debug-timings"
    apps_only
    ext_call EnableExtension "$UUID" >/dev/null
    wait_ext_state "$STATE_ENABLED" || fail "extension not ENABLED (state=$(ext_state))"
fi

start_keys
count() { grep -c "\[Loupiote\] $1" "$LOG" || true; }
wait_count() { # wait_count <message> <at least n>: polls for up to 5 s
    i=0
    while [ "$i" -lt 100 ]; do
        [ "$(count "$1")" -ge "$2" ] && return 0
        sleep 0.05
        i=$((i + 1))
    done
    return 1
}

WARM_UP=$((CYCLES / 4))
HEAP_START=""
n=1
while [ "$n" -le "$CYCLES" ]; do
    combo
    if [ "$ENABLE" = 1 ]; then
        wait_count 'opened' "$n" || fail "cycle $n: the launcher did not open"
        escape
        wait_count 'closed' "$n" || fail "cycle $n: the launcher did not close on Escape"
    else
        sleep 0.15
        escape
    fi
    kill -0 "$SHELL_PID" 2>/dev/null || fail "cycle $n: the shell died"
    [ "$n" -eq "$WARM_UP" ] && HEAP_START=$(heap_bytes)
    [ $((n % 10)) -eq 0 ] && rss_kb >>"$LOG.rss"
    n=$((n + 1))
done

# What the code keeps alive after a collection, from the end of the warm-up to the end of the
# cycles. (Resident size is a sawtooth, the collector runs late: it is printed, not judged.)
HEAP_END=$(heap_bytes)
if [ "$ENABLE" = 1 ]; then
    [ -n "$HEAP_START" ] && [ -n "$HEAP_END" ] || fail "the JavaScript heap could not be measured (need at least 8 cycles)"
    echo "JavaScript heap after garbage collection: ${HEAP_START} bytes after warm-up, ${HEAP_END} bytes at the end, growth $((HEAP_END - HEAP_START)) bytes (limit ${MAX_HEAP_GROWTH})"
    [ $((HEAP_END - HEAP_START)) -le "$MAX_HEAP_GROWTH" ] || fail "opening and closing keeps growing what the shell holds"
fi

LAST_RSS=$(rss_kb)
echo "$CYCLES open/close cycles done, shell alive"
# One sample every 10 cycles. A shell warms up (caches, JavaScript heap) before its
# memory settles, so a total growth says little. A leak keeps growing, so what counts
# is the growth in the second half of the run, once the curve should be flat.
SAMPLES=$(wc -l <"$LOG.rss")
if [ "$SAMPLES" -ge 4 ]; then
    MIDDLE=$(sed -n "$(((SAMPLES + 1) / 2))p" "$LOG.rss")
    echo "resident memory samples (kB): $(tr '\n' ' ' <"$LOG.rss")"
    echo "resident growth (information only): $((LAST_RSS - MIDDLE)) kB"
fi

if [ "$ENABLE" = 1 ]; then
    # Timing of the synchronous part of opening.
    grep 'perf open:' "$LOG" | sed -n 's/.*perf open: \([0-9.]*\) ms.*/\1/p' >"$LOG.open"
    FIRST=$(head -n 1 "$LOG.open")
    MAX=$(sort -n "$LOG.open" | tail -n 1)
    echo "opening time (handler only, not the compositor frame): first ${FIRST} ms, worst ${MAX} ms, budget ${OPEN_BUDGET_MS} ms"
    awk -v max="$MAX" -v budget="$OPEN_BUDGET_MS" 'BEGIN { exit !(max + 0 <= budget + 0) }' ||
        fail "opening is slower than the ${OPEN_BUDGET_MS} ms budget"

    # The shortcut is a toggle: pressed again while the launcher is open, it closes it.
    OPENED=$(count opened)
    CLOSED=$(count closed)
    combo
    wait_count 'opened' $((OPENED + 1)) || fail "toggle: the launcher did not open"
    combo
    wait_count 'closed' $((CLOSED + 1)) || fail "toggle: the shortcut did not close the open launcher"
    echo "toggle: the shortcut closes the open launcher"

    # Pointer clicks: anywhere but the panel closes the launcher (the empty window, the top
    # bar, a corner); a click on the text field does not. The test monitor is 1280x720, so the
    # panel is the strip around x 329-951, y 180-258 (a quarter of the way down).
    for spot in "640 650" "100 300" "640 8" "3 3" "1200 300"; do
        OPENED=$(count opened)
        CLOSED=$(count closed)
        combo
        wait_count 'opened' $((OPENED + 1)) || fail "click ($spot): the launcher did not open"
        pointer $spot
        sleep 0.2
        click
        wait_count 'closed' $((CLOSED + 1)) || fail "click outside the panel at $spot did not close the launcher"
        sleep 0.3
    done
    # Inside the panel: on the text field, and on the panel's own margin next to it (the field
    # takes the click itself, so only the margin proves the window leaves panel clicks alone).
    OPENED=$(count opened)
    CLOSED=$(count closed)
    combo
    wait_count 'opened' $((OPENED + 1)) || fail "click inside: the launcher did not open"
    sleep 0.3
    set -- $(actor_geometry loupiote-panel)
    PANEL_X=$1
    PANEL_Y=$2
    PANEL_W=$3
    set -- $(actor_geometry loupiote-entry)
    ENTRY_X=$1
    ENTRY_Y=$2
    MARGIN_X=$((PANEL_X + (ENTRY_X - PANEL_X) / 2))
    [ "$MARGIN_X" -gt "$PANEL_X" ] && [ "$MARGIN_X" -lt "$ENTRY_X" ] ||
        fail "the margin of the panel is too thin to click (panel x=$PANEL_X, field x=$ENTRY_X)"
    for spot in "$((ENTRY_X + 40)) $((ENTRY_Y + 10))" "$MARGIN_X $((ENTRY_Y + 10))" "$((PANEL_X + PANEL_W / 2)) $((PANEL_Y + 2))"; do
        pointer $spot
        sleep 0.2
        click
        sleep 0.6
        [ "$(count closed)" = "$CLOSED" ] || fail "a click inside the panel at $spot closed the launcher"
    done
    escape
    wait_count 'closed' $((CLOSED + 1)) || fail "click inside: Escape did not close the launcher afterwards"
    echo "clicks: outside the panel closes, inside the panel does not"

    # The search field takes at most 256 characters, however much is typed or pasted.
    OPENED=$(count opened)
    CLOSED=$(count closed)
    combo
    wait_count 'opened' $((OPENED + 1)) || fail "length: the launcher did not open"
    LONG=$(printf 'abcdefghij%.0s' $(seq 1 30))
    typed "$LONG"
    sleep 1
    LENGTH=$(entry_text_length)
    [ "$LENGTH" = 256 ] || fail "the search field took $LENGTH characters out of the 300 typed (expected 256)"
    escape
    escape
    wait_count 'closed' $((CLOSED + 1)) || fail "length: the launcher did not close"
    echo "length: the search field is capped at 256 characters"

    # Super and Alt+Tab mean "I am going elsewhere": the shell ignores them while the
    # launcher holds the keyboard, so the launcher closes (and the keys then work again).
    for leave in "key Super_L" "chord Alt_L+Tab"; do
        OPENED=$(count opened)
        CLOSED=$(count closed)
        combo
        wait_count 'opened' $((OPENED + 1)) || fail "leave ($leave): the launcher did not open"
        send "$leave"
        wait_count 'closed' $((CLOSED + 1)) || fail "leave ($leave): the launcher stayed open"
        sleep 0.5
        # Super may have opened the overview: leave it.
        escape
        sleep 0.5
    done
    OPENED=$(count opened)
    CLOSED=$(count closed)
    combo
    wait_count 'opened' $((OPENED + 1)) || fail "leave keys: the launcher does not open again afterwards"
    escape
    wait_count 'closed' $((CLOSED + 1)) || fail "leave keys: the launcher does not close on Escape afterwards"
    echo "leave keys: Super and Alt+Tab close the launcher, and it works again afterwards"

    # Whatever takes the keyboard away (here the overview, opened from outside the
    # keyboard path), the launcher closes: nothing typed would reach it any more.
    OPENED=$(count opened)
    CLOSED=$(count closed)
    combo
    wait_count 'opened' $((OPENED + 1)) || fail "focus: the launcher did not open"
    gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.freedesktop.DBus.Properties.Set \
        org.gnome.Shell OverviewActive '<true>' >/dev/null 2>&1 || fail "focus: could not open the overview"
    wait_count 'keyboard focus left' 1 || fail "focus: the launcher did not notice the keyboard going elsewhere"
    wait_count 'closed' $((CLOSED + 1)) || fail "focus: the launcher stayed open"
    gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.freedesktop.DBus.Properties.Set \
        org.gnome.Shell OverviewActive '<false>' >/dev/null 2>&1 || true
    sleep 0.7
    echo "focus: the launcher closes when something else takes the keyboard"

    # Disabling the extension while the launcher is open must release the keyboard
    # and free the shortcut; re-enabling must then work normally.
    OPENED=$(count opened)
    combo
    wait_count 'opened' $((OPENED + 1)) || fail "the launcher did not open before the disable test"
    [ "$(loupiote_actors)" -gt 0 ] || fail "the actor check is blind: no actor of the extension found while the launcher is open"
    ext_call DisableExtension "$UUID" >/dev/null
    wait_ext_state "$STATE_DISABLED" || fail "disable while open: not DISABLED (state=$(ext_state))"
    OPENED=$(count opened)
    combo
    sleep 0.5
    [ "$(count opened)" = "$OPENED" ] || fail "the shortcut still works after the extension was disabled"
    [ "$(loupiote_actors)" = 0 ] || fail "disable: actors of the extension are still in the scene ($(loupiote_actors))"
    echo "disable while open: clean, the shortcut is freed, no actor is left in the scene"
    ext_call EnableExtension "$UUID" >/dev/null
    wait_ext_state "$STATE_ENABLED" || fail "re-enable: not ENABLED (state=$(ext_state))"
    CLOSED=$(count closed)
    combo
    wait_count 'opened' $((OPENED + 1)) || fail "the launcher did not open after re-enabling"
    escape
    wait_count 'closed' $((CLOSED + 1)) || fail "the launcher did not close after re-enabling"

    # The style follows the session while it runs: dark, light, then dark again (the shell reloads
    # an extension's stylesheet only if its name says which style it is for).
    panel_bg() {
        shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-panel')) { const c = a.get_theme_node().get_background_color(); return (c.red + c.green + c.blue > 382 ? 'light' : 'dark') + ' ' + [c.red, c.green, c.blue, c.alpha].join(','); } for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)"
    }
    style_now() { # style_now <color-scheme>: the style Loupiote's window shows under it
        gsettings set org.gnome.desktop.interface color-scheme "$1" >/dev/null 2>&1
        sleep 0.8
        OPENED=$(count opened)
        combo
        wait_count 'opened' $((OPENED + 1)) || fail "style: the launcher did not open"
        sleep 0.3
        STYLE=$(panel_bg)
        CLOSED=$(count closed)
        escape
        wait_count 'closed' $((CLOSED + 1)) || fail "style: the launcher did not close"
        echo "$STYLE"
    }
    S1=$(style_now prefer-dark); case "$S1" in dark\ *) ;; *) fail "style: not dark in the dark style ($S1)" ;; esac
    S2=$(style_now prefer-light); case "$S2" in light\ *) ;; *) fail "style: not light after switching to the light style ($S2)" ;; esac
    S3=$(style_now prefer-dark); case "$S3" in dark\ *) ;; *) fail "style: still light after switching back to the dark style ($S3)" ;; esac
    echo "style: follows dark, light and dark again while the session runs"

    # The GNOME theme follows GNOME's accent colour, in both styles, while the session runs: the
    # outline of the field (focused when the window opens) has exactly the colour of the generated
    # sheet for that accent and style, which must win over the launcher's own stylesheet, reloaded
    # by the shell when the style changes.
    field_outline() {
        shell_eval "(function find(a) { if ((a.style_class || '').split(' ').includes('loupiote-entry') && a.mapped) { const s = a.get_theme_node().get_box_shadow(); if (!s) return 'none'; const c = s.color; return '#' + [c.red, c.green, c.blue].map(v => v.toString(16).padStart(2, '0')).join(''); } for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)"
    }
    sheet_outline() { # sheet_outline <accent> <dark|light>: the outline colour the generated sheet sets
        sed -n 's/^\.loupiote-panel \.loupiote-entry:focus { box-shadow: inset 0 0 0 2px \(#[0-9a-f]*\);.*/\1/p' "$(dirname "$0")/../../src/themes/gnome-$1-$2.css"
    }
    accent_now() { # accent_now <accent> <color-scheme>: the field's outline under them
        gsettings set org.gnome.desktop.interface accent-color "$1" >/dev/null 2>&1
        gsettings set org.gnome.desktop.interface color-scheme "$2" >/dev/null 2>&1
        sleep 0.8
        OPENED=$(count opened)
        combo
        wait_count 'opened' $((OPENED + 1)) || fail "accent: the launcher did not open"
        sleep 0.3
        CHIP=$(field_outline)
        CLOSED=$(count closed)
        escape
        wait_count 'closed' $((CLOSED + 1)) || fail "accent: the launcher did not close"
        echo "$CHIP"
    }
    for case in "purple prefer-dark dark" "yellow prefer-dark dark" "yellow prefer-light light" "teal prefer-light light" "blue prefer-dark dark"; do
        set -- $case
        WANT=$(sheet_outline "$1" "$3")
        [ -n "$WANT" ] || fail "accent: no generated sheet for $1 $3"
        GOT=$(accent_now "$1" "$2")
        [ "$GOT" = "$WANT" ] || fail "accent: with $1 in the $3 style the field's outline is '$GOT', expected $WANT (src/themes/gnome-$1-$3.css; loaded: $(shell_eval "imports.gi.St.ThemeContext.get_for_stage(global.stage).get_theme().get_custom_stylesheets().map(f => f.get_basename()).join(' ') + ' accent=' + imports.gi.St.Settings.get().accent_color"))"
    done
    gsettings reset org.gnome.desktop.interface accent-color >/dev/null 2>&1
    gsettings reset org.gnome.desktop.interface color-scheme >/dev/null 2>&1
    echo "accent: the field's outline follows GNOME's accent colour, light and dark, while the session runs"

    # A fixed theme replaces the window's colours at once, and the GNOME theme comes back as it was.
    theme_now() { # theme_now <theme>: the window's background under it
        gsettings set org.gnome.shell.extensions.loupiote theme "$1" >/dev/null 2>&1
        sleep 0.5
        OPENED=$(count opened)
        combo
        wait_count 'opened' $((OPENED + 1)) || fail "theme: the launcher did not open"
        sleep 0.3
        BG=$(panel_bg)
        CLOSED=$(count closed)
        escape
        wait_count 'closed' $((CLOSED + 1)) || fail "theme: the launcher did not close"
        echo "$BG"
    }
    gsettings set org.gnome.desktop.interface color-scheme prefer-dark >/dev/null 2>&1
    GNOME_BG=$(theme_now gnome)
    T1=$(theme_now gruvbox-dark); [ "$T1" = "dark 40,40,40,255" ] || fail "theme: Gruvbox dark gave '$T1', expected the background #282828"
    T2=$(theme_now catppuccin-latte); [ "$T2" = "light 239,241,245,255" ] || fail "theme: Catppuccin Latte gave '$T2', expected the background #eff1f5 (even in GNOME's dark style)"
    T3=$(theme_now gnome); [ "$T3" = "$GNOME_BG" ] || fail "theme: back to GNOME gave '$T3', expected '$GNOME_BG' as before"
    gsettings reset org.gnome.shell.extensions.loupiote theme >/dev/null 2>&1
    gsettings reset org.gnome.desktop.interface color-scheme >/dev/null 2>&1
    echo "theme: a fixed theme recolours the window while the session runs, and GNOME's comes back as it was"

    # Transparency: only the background is let through; the blur is there while the window is open,
    # and only when something shows through (the blur and what ends it: two effects, none after).
    panel_blur() {
        shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-panel')) { const e = a.get_effect('loupiote-blur'); const n = a.get_effects().filter(f => f.get_name() !== 'loupiote-shadow').length; return e ? 'blur' + Math.round(e.radius) + (n === 2 ? '' : '+' + n + 'effects') : n === 0 ? 'none' : n + 'effects'; } for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)"
    }
    panel_shadow() { # "shadow" when the window draws its own drop shadow outside its outline (see shadow.js), else "none"
        shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-panel')) return a.get_effect('loupiote-shadow') ? 'shadow' : 'none'; for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)"
    }
    look_now() { # look_now <opacity> <blur>: "<background> <blur>" while open, then the blur once closed (and the shadow, in $LOG.shadow)
        gsettings set org.gnome.shell.extensions.loupiote panel-opacity "$1" >/dev/null 2>&1
        gsettings set org.gnome.shell.extensions.loupiote background-blur "$2" >/dev/null 2>&1
        sleep 0.3
        OPENED=$(count opened)
        combo
        wait_count 'opened' $((OPENED + 1)) || fail "transparency: the launcher did not open"
        sleep 0.3
        LOOK="$(panel_bg) $(panel_blur)"
        panel_shadow >"$LOG.shadow"
        # (look_now runs in a subshell: what the screen shows at the corner goes through a file.)
        corner_look loupiote-panel >"$LOG.corner"
        CLOSED=$(count closed)
        escape
        wait_count 'closed' $((CLOSED + 1)) || fail "transparency: the launcher did not close"
        sleep 0.6
        echo "$LOOK $(panel_blur)"
    }
    gsettings set org.gnome.desktop.interface color-scheme prefer-dark >/dev/null 2>&1
    L1=$(look_now 75 false); case "$L1" in "dark 42,42,45,19"[12]" none none") ;; *) false ;; esac || fail "transparency: at 75 % without blur got '$L1'"
    [ "$(cat "$LOG.shadow")" = shadow ] || fail "transparency: a see-through window must draw its shadow outside its outline only (got '$(cat "$LOG.shadow")')"
    # What the screen shows at the window's corner without blur: the test card as it is.
    SHARP=$(cat "$LOG.corner")
    corner_sharp "$SHARP" || fail "transparency: without blur the test card behind the window's corner should show sharp (dot, bar, beside, plain: '$SHARP')"
    L2=$(look_now 75 true); case "$L2" in "dark 42,42,45,19"[12]" blur30 none") ;; *) false ;; esac || fail "transparency: at 75 % with the blur got '$L2' (medium blur, 30, expected; it must go when the window closes)"
    CORNER=$(cat "$LOG.corner")
    corner_blurred "$CORNER" "$SHARP" || fail "transparency: with the blur, the screen at the window's corner shows '$CORNER' (dot, bar, beside, plain; '$SHARP' without blur): the bar should be smoothed away inside the window, the dot outside its rounded corner as sharp as without blur, and the plain place unchanged"
    gsettings set org.gnome.shell.extensions.loupiote blur-strength strong
    L4=$(look_now 75 true); case "$L4" in *" blur40 none") ;; *) false ;; esac || fail "transparency: the strong blur gave '$L4', expected a radius of 40"
    gsettings set org.gnome.shell.extensions.loupiote blur-strength light
    L5=$(look_now 75 true); case "$L5" in *" blur15 none") ;; *) false ;; esac || fail "transparency: the light blur gave '$L5', expected a radius of 15"
    gsettings reset org.gnome.shell.extensions.loupiote blur-strength
    L3=$(look_now 100 true); [ "$L3" = "dark 42,42,45,255 none none" ] || fail "transparency: fully opaque, the blur must not be used (got '$L3')"
    [ "$(cat "$LOG.shadow")" = none ] || fail "transparency: fully opaque, the shadow is the stylesheet's own (got '$(cat "$LOG.shadow")')"
    # High contrast: nothing is let through, whatever the settings say.
    gsettings set org.gnome.desktop.a11y.interface high-contrast true >/dev/null 2>&1
    L6=$(look_now 75 true); case "$L6" in *",255 none none") ;; *) false ;; esac || fail "transparency: with high contrast the window must be opaque and not blurred (got '$L6')"
    gsettings reset org.gnome.desktop.a11y.interface high-contrast >/dev/null 2>&1
    L7=$(look_now 75 true); case "$L7" in "dark 42,42,45,19"[12]" blur30 none") ;; *) false ;; esac || fail "transparency: without high contrast again the blur must come back (got '$L7')"
    gsettings reset org.gnome.shell.extensions.loupiote panel-opacity
    gsettings reset org.gnome.shell.extensions.loupiote background-blur
    gsettings reset org.gnome.desktop.interface color-scheme >/dev/null 2>&1
    echo "transparency: the background is let through, the blur at the strength chosen, inside the rounded outline, only while open and only when something shows, never with high contrast"

    # The magnifier in the top bar: a click opens Loupiote, a right click its menu, whose first entry
    # opens Loupiote too; the setting shows or hides it at once.
    top_bar_button() { # "<x> <y>" of its centre, or "none"
        shell_eval "(function f(a) { if ((a.style_class || '').split(' ').includes('loupiote-top-bar-button') && a.mapped) { const [x, y] = a.get_transformed_position(); const [w, h] = a.get_transformed_size(); return Math.round(x + w / 2) + ' ' + Math.round(y + h / 2); } for (const c of a.get_children()) { const r = f(c); if (r) return r; } return ''; })(global.stage) || 'none'"
    }
    top_bar_menu() { # "open" or "closed"
        shell_eval "(function f(a) { if ((a.style_class || '').split(' ').includes('loupiote-top-bar-button')) return a.menu.isOpen ? 'open' : 'closed'; for (const c of a.get_children()) { const r = f(c); if (r) return r; } return ''; })(global.stage) || 'none'"
    }
    WHERE=$(top_bar_button)
    [ "$WHERE" != none ] || fail "top bar: the magnifier is not shown by default"
    set -- $WHERE
    OPENED=$(count opened)
    pointer "$1" "$2"
    sleep 0.2
    click
    wait_count 'opened' $((OPENED + 1)) || fail "top bar: a click on the magnifier did not open Loupiote"
    [ "$(top_bar_menu)" = closed ] || fail "top bar: a left click opened the menu as well"
    CLOSED=$(count closed)
    escape
    wait_count 'closed' $((CLOSED + 1)) || fail "top bar: Loupiote did not close"
    sleep 0.3
    set -- $(top_bar_button)
    OPENED=$(count opened)
    pointer "$1" "$2"
    sleep 0.2
    send rclick
    sleep 0.4
    [ "$(top_bar_menu)" = open ] || fail "top bar: a right click did not show the menu"
    [ "$(count opened)" = "$OPENED" ] || fail "top bar: a right click opened Loupiote instead of only the menu"
    # The first entry says the shortcut that opens Loupiote.
    MENU_TEXTS=$(shell_eval "(function f(a) { if ((a.style_class || '').split(' ').includes('loupiote-top-bar-button')) { const t = []; (function g(b) { if (b.text !== undefined && b.text !== null && b.text !== '') t.push(b.text); b.get_children().forEach(g); })(a.menu.box); return t.join('|'); } for (const c of a.get_children()) { const r = f(c); if (r) return r; } return ''; })(global.stage)")
    case "$MENU_TEXTS" in *"Ctrl+Alt+"*) ;; *) fail "top bar: the menu does not show the shortcut ('$MENU_TEXTS')" ;; esac
    case "$MENU_TEXTS" in *"Guide d’utilisation"*) ;; *) fail "top bar: the menu has no entry for the user guide ('$MENU_TEXTS')" ;; esac
    press Down
    press Return
    wait_count 'opened' $((OPENED + 1)) || fail "top bar: Open Loupiote in the menu did not open it"
    CLOSED=$(count closed)
    escape
    wait_count 'closed' $((CLOSED + 1)) || fail "top bar: Loupiote did not close after the menu"
    gsettings set org.gnome.shell.extensions.loupiote show-indicator false
    sleep 0.5
    [ "$(top_bar_button)" = none ] || fail "top bar: the magnifier is still there with the setting off"
    gsettings set org.gnome.shell.extensions.loupiote show-indicator true
    sleep 0.5
    [ "$(top_bar_button)" != none ] || fail "top bar: the magnifier did not come back with the setting on"
    gsettings reset org.gnome.shell.extensions.loupiote show-indicator
    echo "top bar: a click opens Loupiote, a right click its menu, which opens it too; the setting shows and hides it at once"
    # The icon of the magnifier is one of a short list, changed at once, the usual one by default; an unknown value is the usual one.
    top_bar_icon() { # the icon's theme name, or the name of its file
        shell_eval "(function f(a) { if ((a.style_class || '').split(' ').includes('loupiote-top-bar-button')) { const i = a.get_children().find(c => c.icon_name !== undefined); return i.gicon && i.gicon.get_file ? 'file:' + i.gicon.get_file().get_basename() + ':' + i.gicon.get_file().query_exists(null) : i.icon_name; } for (const c of a.get_children()) { const r = f(c); if (r) return r; } return ''; })(global.stage)"
    }
    [ "$(top_bar_icon)" = system-search-symbolic ] || fail "top bar icon: the usual magnifier is not the default (got '$(top_bar_icon)')"
    # A choice that no longer exists (the 1.8 preview had one) is the usual magnifier.
    gsettings set org.gnome.shell.extensions.loupiote indicator-icon search
    sleep 0.4
    [ "$(top_bar_icon)" = system-search-symbolic ] || fail "top bar icon: 'search' gave '$(top_bar_icon)'"
    gsettings set org.gnome.shell.extensions.loupiote indicator-icon loupiote
    sleep 0.4
    [ "$(top_bar_icon)" = "file:loupiote-symbolic.svg:true" ] || fail "top bar icon: the icon of Loupiote gave '$(top_bar_icon)'"
    for choice in bulb sparks eye target bolt compass flipped; do
        gsettings set org.gnome.shell.extensions.loupiote indicator-icon $choice
        sleep 0.4
        [ "$(top_bar_icon)" = "file:top-bar-$choice-symbolic.svg:true" ] || fail "top bar icon: '$choice' gave '$(top_bar_icon)'"
    done
    gsettings set org.gnome.shell.extensions.loupiote indicator-icon loupiote
    sleep 0.4
    gsettings set org.gnome.shell.extensions.loupiote show-indicator false
    sleep 0.3
    gsettings set org.gnome.shell.extensions.loupiote show-indicator true
    sleep 0.4
    [ "$(top_bar_icon)" = "file:loupiote-symbolic.svg:true" ] || fail "top bar icon: the choice was lost when the magnifier came back (got '$(top_bar_icon)')"
    gsettings reset org.gnome.shell.extensions.loupiote indicator-icon
    sleep 0.4
    [ "$(top_bar_icon)" = system-search-symbolic ] || fail "top bar icon: back to the default gave '$(top_bar_icon)'"
    echo "top bar icon: the choices, changed at once, kept when the magnifier comes back"
    # The same click, reached from the top-right corner: the way to move the pointer in a real session,
    # where the top-left corner is GNOME's hot corner.
    set -- $(top_bar_button)
    WIDTH=$(shell_eval "Math.round(global.stage.width)")
    OPENED=$(count opened)
    pointer_right $((WIDTH - $1)) "$2"
    sleep 0.2
    click
    wait_count 'opened' $((OPENED + 1)) || fail "top bar: a click on the magnifier, the pointer put from the top-right corner, did not open Loupiote"
    CLOSED=$(count closed)
    escape
    wait_count 'closed' $((CLOSED + 1)) || fail "top bar: Loupiote did not close (pointer from the top-right corner)"
    echo "top bar: the pointer put from the top-right corner reaches the magnifier too"
    # Taken away and put back five times, the magnifier leaves nothing behind: the shell keeps a
    # link to the menu of each button in the top bar (its signal tracker), undone for ours.
    n=0
    while [ "$n" -lt 5 ]; do
        gsettings set org.gnome.shell.extensions.loupiote show-indicator false
        sleep 0.2
        gsettings set org.gnome.shell.extensions.loupiote show-indicator true
        sleep 0.2
        n=$((n + 1))
    done
    shell_eval "import('resource:///org/gnome/shell/misc/signalTracker.js').then(m => { globalThis.loupioteTrackers = [...m.debugGetSignalTrackers().keys()].filter(owner => (owner?.sourceActor?.style_class ?? '').includes('loupiote-top-bar-button')).length; }); 'asked'" >/dev/null
    sleep 0.5
    TRACKED=$(shell_eval "String(globalThis.loupioteTrackers)")
    [ "$TRACKED" = 1 ] || fail "top bar: the shell still holds the menus of magnifiers taken away ($TRACKED links, 1 expected)"
    echo "top bar: a magnifier taken away and put back five times leaves nothing behind"

    # Screen lock: an open launcher closes, and the shortcut does nothing while locked.
    LOCK_HINT_BEFORE=$(busctl get-property org.freedesktop.login1 /org/freedesktop/login1/session/auto \
        org.freedesktop.login1.Session LockedHint 2>&1)
    OPENED=$(count opened)
    CLOSED=$(count closed)
    DISABLINGS=$(count disabling)
    combo
    wait_count 'opened' $((OPENED + 1)) || fail "the launcher did not open before the lock test"
    gdbus call --session --dest org.gnome.ScreenSaver --object-path /org/gnome/ScreenSaver \
        --method org.gnome.ScreenSaver.Lock >/dev/null || fail "could not lock the screen"
    sleep 1
    if ! gdbus call --session --dest org.gnome.ScreenSaver --object-path /org/gnome/ScreenSaver \
        --method org.gnome.ScreenSaver.GetActive 2>&1 | grep -q true; then
        # Without a login session (a container, say) the shell cannot lock the screen at
        # all. Only that exact situation is reported as "not exercised"; anywhere else a
        # screen that does not lock is a failure.
        if grep -q 'Could not get proxy for session' "$LOG"; then
            echo "screen lock: NOT EXERCISED, this environment has no login session so the screen cannot lock"
            LOCK_SKIPPED=1
        else
            fail "the screen did not lock"
        fi
    fi
    if [ -z "${LOCK_SKIPPED:-}" ]; then
        # Locking either closes the launcher or, in shells that switch extensions off while
        # the lock screen is shown, disables the extension, which destroys the launcher.
        i=0
        until [ "$(count closed)" -ge $((CLOSED + 1)) ] || [ "$(count disabling)" -ge $((DISABLINGS + 1)) ]; do
            i=$((i + 1))
            [ "$i" -gt 100 ] && fail "the launcher stayed open after the screen locked"
            sleep 0.05
        done
        OPENED=$(count opened)
        combo
        sleep 1
        [ "$(count opened)" = "$OPENED" ] || fail "the launcher opened on a locked screen"
        echo "screen lock: the open launcher closed, and the shortcut is ignored while locked"
    fi
    # The nested shell told logind that its session is locked: put it back.
    busctl call org.freedesktop.login1 /org/freedesktop/login1/session/auto \
        org.freedesktop.login1.Session SetLockedHint b false >/dev/null 2>&1 || true
    echo "logind LockedHint before: ${LOCK_HINT_BEFORE}; after restore: $(busctl get-property org.freedesktop.login1 \
        /org/freedesktop/login1/session/auto org.freedesktop.login1.Session LockedHint 2>&1)"
fi

ERRORS=$(grep -ciE "$EXTENSION_ERROR_PATTERN" "$LOG" || true)
echo "log lines mentioning an error about the extension or a disposed object: $ERRORS"
if [ "$ERRORS" -gt 0 ]; then
    grep -iE "$EXTENSION_ERROR_PATTERN" "$LOG" | head -20
    fail "errors found in the shell log"
fi

echo "PASS"
