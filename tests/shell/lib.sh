# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later
# Helpers shared by the headless shell tests. Source it, do not run it.
# Must be sourced from inside the private D-Bus session started by the outer scripts.

DEST=org.gnome.Shell.Extensions
OBJ=/org/gnome/Shell/Extensions
STATE_ENABLED=1.0
STATE_DISABLED=2.0
# Log lines that mean the extension misbehaved. The temporary directories of the
# tests contain "loupiote", so match the extension's own markers, not the word.
# Messages of GNOME Shell itself, about what a headless test session lacks (no login session, no
# parental controls service) or about its own screen sharing indicator, which it may destroy before
# reading it at the end of a remote desktop session. Exact texts only: any other error still counts.
SHELL_NOISE='Failed to get parental controls settings: Malcontent\.ManagerError|Could not get proxy for session null|Object Gjs_status_remoteAccess_ScreenSharingIndicator \([0-9a-fx]+\), has been already disposed'

# log_errors <pattern>: the lines of the shell log matching the pattern, without the noise above.
log_errors() {
    grep -E "$1" "$LOG" | grep -vE "$SHELL_NOISE"
}

EXTENSION_ERROR_PATTERN='JS ERROR|CRITICAL.*\[Loupiote\]|WARNING.*\[Loupiote\]|\[Loupiote\] .*(failed|error)|loupiote@gor3pig\.github\.io.*(CRITICAL|rror|arning)|already disposed'

# start_shell <logfile>: starts a headless shell and stops it when the script exits.
start_shell() {
    LOG=$1
    # A name of our own for the shell's display, and the same name announced to
    # everything the private bus starts (a preferences window, a portal...): without
    # it a graphical program would fall back to the real session's display.
    WAYLAND_NAME="loupiote-test-$$"
    # Private settings only (a file in the test's own folder): the screen time history is turned
    # off there, so the test shell does not report usage to the system's screen time service as
    # the real user's (nor collide with another test shell doing so at the same time).
    if [ "${GSETTINGS_BACKEND:-}" != keyfile ] || [ -z "${XDG_CONFIG_HOME:-}" ]; then
        echo "FAIL: a test shell must run with private settings (GSETTINGS_BACKEND=keyfile, its own XDG_CONFIG_HOME)"
        exit 1
    fi
    gsettings set org.gnome.desktop.screen-time-limits history-enabled false
    # The welcome line of the first openings would move the window in every test: it is counted as seen,
    # but for the test that looks at it (KEEP_WELCOME=1).
    [ "${KEEP_WELCOME:-}" = 1 ] || gsettings set org.gnome.shell.extensions.loupiote welcome-shown 3 2>/dev/null || true
    # A runtime directory of its own too: the shell keeps files there (its display socket, a
    # marker that extensions crashed it), which must not be the real session's nor shared with
    # another test shell running at the same time.
    # Only PipeWire, which the screenshots of capture.sh stream through, is still reached where
    # it runs.
    if [ -z "${PIPEWIRE_RUNTIME_DIR:-}" ] && [ -n "${XDG_RUNTIME_DIR:-}" ]; then
        export PIPEWIRE_RUNTIME_DIR="$XDG_RUNTIME_DIR"
    fi
    # The tests read French labels (the shell's and Loupiote's own): the same language on any machine.
    # (Screenshots may ask for another one with LOUPIOTE_TEST_LANG, e.g. en_US.UTF-8.)
    test_lang=${LOUPIOTE_TEST_LANG:-fr_FR.UTF-8}
    export LANG="$test_lang" LANGUAGE="${test_lang%%.*}:${test_lang%%_*}"
    unset LC_ALL LC_MESSAGES
    PRIVATE_RUNTIME=$(mktemp -d)
    export XDG_RUNTIME_DIR="$PRIVATE_RUNTIME"
    gnome-shell --headless --wayland --no-x11 --wayland-display="$WAYLAND_NAME" --virtual-monitor "${TEST_MONITOR:-1280x720}" ${SHELL_EXTRA_ARGS:-} >"$LOG" 2>&1 &
    SHELL_PID=$!
    gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus \
        --method org.freedesktop.DBus.UpdateActivationEnvironment "{'WAYLAND_DISPLAY': '$WAYLAND_NAME', 'DISPLAY': '', 'XDG_RUNTIME_DIR': '$PRIVATE_RUNTIME', 'LANG': '$LANG', 'LANGUAGE': '$LANGUAGE'}" >/dev/null
    trap cleanup EXIT
}

cleanup() {
    [ -n "${INDEX_PID:-}" ] && kill "$INDEX_PID" 2>/dev/null
    [ -n "${KEYS_PID:-}" ] && kill "$KEYS_PID" 2>/dev/null
    [ -n "${CMD_FIFO:-}" ] && rm -f "$CMD_FIFO" "$ACK_FIFO"
    kill "$SHELL_PID" 2>/dev/null
    wait "$SHELL_PID" 2>/dev/null
    if [ -n "${PRIVATE_RUNTIME:-}" ]; then
        # The document portal of the test session mounts a folder there until its bus closes.
        fusermount3 -u -z "$PRIVATE_RUNTIME/doc" 2>/dev/null || true
        rm -rf "$PRIVATE_RUNTIME" 2>/dev/null || true
    fi
}

# start_index_service: publishes a stand-in file index on the test bus (see index-service.js).
start_index_service() {
    gjs -m "$(dirname "$0")/index-service.js" >"$LOG.index" 2>&1 &
    INDEX_PID=$!
    i=0
    until grep -q 'index ready' "$LOG.index" 2>/dev/null; do
        i=$((i + 1))
        [ "$i" -gt 100 ] && fail "the stand-in file index did not start: $(cat "$LOG.index")"
        sleep 0.1
    done
}

# start_keys: starts the key helper (see keys.js) and defines send/combo/escape/typed/press.
# It holds a remote desktop session, so it must stay alive for the whole test.
start_keys() {
    CMD_FIFO=$(mktemp -u)
    ACK_FIFO=$(mktemp -u)
    mkfifo "$CMD_FIFO" "$ACK_FIFO"
    gjs -m "$(dirname "$0")/keys.js" "$CMD_FIFO" "$ACK_FIFO" &
    KEYS_PID=$!
    read -r ACK <"$ACK_FIFO"
    [ "$ACK" = ready ] || fail "the key helper did not start: $ACK"
}

send() { # send <command line for keys.js>
    printf '%s\n' "$1" >"$CMD_FIFO"
    read -r ACK <"$ACK_FIFO"
    [ "$ACK" = ok ] || fail "key helper: $ACK"
}
combo() { send combo; }
escape() { send escape; }
typed() { send "type $1"; }
pointer() { send "pointer $1 $2"; }
pointer_right() { send "pointer-right $1 $2"; } # x from the right edge, y from the top: no hot corner on the way
move() { send "move $1 $2"; }
click() { send click; }
press() { send "key $1"; }
chord() { send "chord $1"; }

# apps_only: keeps the test on the applications provider, so it never needs the
# file index. Call it before enabling the extension.
apps_only() {
    gsettings set org.gnome.shell.extensions.loupiote providers-enabled "['apps']" || fail "could not restrict the providers"
}

ext_call() {
    method=$1
    shift
    gdbus call --session --dest "$DEST" --object-path "$OBJ" --method "$DEST.$method" "$@" 2>&1
}

ext_state() {
    ext_call GetExtensionInfo "$UUID" | sed -n "s/.*'state': <\([0-9.]*\)>.*/\1/p"
}

# heap_bytes: the JavaScript heap of the shell (objects and what they own) after a forced
# garbage collection, in bytes.
# Resident memory is a poor leak detector: the collector only runs when about 40 MB of
# garbage has built up, so it rises and falls in a sawtooth. What is still alive right after
# a collection is what the code really keeps. Needs the shell started with --unsafe-mode
# (SHELL_EXTRA_ARGS), which is only done by the tests that measure memory.
heap_bytes() {
    _heap_file="${WORK:-/tmp}/heap-$$.json"
    _least=""
    # The collector frees memory in the background, a moment after it ran: a single reading may
    # still count memory on its way out, enough to hide a leak. The least of three readings, a
    # moment apart, is the memory really kept.
    for _try in 1 2 3; do
        gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Eval \
            "imports.system.gc(); imports.system.dumpMemoryInfo('$_heap_file'); 1" >/dev/null 2>&1
        # gcBytes counts the objects themselves, mallocBytes what they own (array contents, string
        # text): both are needed, a leaked array shows mostly in the second. The first occurrence
        # of each is the whole heap; the ones further down belong to a single zone.
        _gc=$(sed -n 's/^ *"gcBytes": \([0-9]*\),.*/\1/p' "$_heap_file" | head -n 1)
        _malloc=$(sed -n 's/^ *"mallocBytes": \([0-9]*\),.*/\1/p' "$_heap_file" | head -n 1)
        rm -f "$_heap_file"
        if [ -n "$_gc" ] && [ -n "$_malloc" ]; then
            _now=$((_gc + _malloc))
            if [ -z "$_least" ] || [ "$_now" -lt "$_least" ]; then _least=$_now; fi
        fi
        sleep 0.5
    done
    [ -n "$_least" ] && echo "$_least"
}

# loupiote_actors: how many actors of the extension (style class "loupiote-...") are still in the
# scene. Needs the shell started with --unsafe-mode.
loupiote_actors() {
    gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Eval \
        "(function count(actor) { return ((actor.style_class || '').includes('loupiote') ? 1 : 0) + actor.get_children().reduce((sum, child) => sum + count(child), 0); })(global.stage)" \
        2>/dev/null | sed -n "s/^(true, '\\([0-9]*\\)')\$/\\1/p"
}

# shell_eval <javascript expression>: its value as text, through the shell's Eval (unsafe mode).
shell_eval() {
    gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Eval "$1" \
        2>/dev/null | sed -n "s/^(true, '\\(.*\\)')\$/\\1/p" | sed 's/^"//; s/"$//'
}

# actor_geometry <style class>: "x y width height" of the first actor whose style class contains
# it, in stage coordinates, or nothing when there is none.
actor_geometry() {
    shell_eval "(function find(a) { if ((a.style_class || '').includes('$1')) { const [x, y] = a.get_transformed_position(); const [w, h] = a.get_transformed_size(); return Math.round(x) + ' ' + Math.round(y) + ' ' + Math.round(w) + ' ' + Math.round(h); } for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)"
}

# corner_look <style class>: what the screen really shows at the top left corner of the first mapped
# actor of that style class, over a test card slipped behind it: white, with a black dot right in
# the corner (as large as fits outside the rounded outline the theme gives the actor) and a black
# bar further in. Prints four reds (0-255): the dot (its pixel nearest to the outline), the bar,
# beside the bar, and a plain place far from both (the middle one of three, should the pointer be
# on one). A blur behind the actor smooths
# the bar away (bar and beside alike) and leaves the plain place as it is; the dot must stay as
# sharp as without blur, the blur ending at the rounded outline. The pixels are read from the
# frame drawn on the monitor. Needs the shell started with --unsafe-mode.
corner_look() {
    # The actor may still be sliding into place: wait until it stays where it is.
    _was=""
    _tries=0
    while [ "$_tries" -lt 20 ]; do
        _is=$(shell_eval "(function f(a) { if ((a.style_class || '').split(' ').includes('$1') && a.mapped) return a.get_transformed_position().join(' '); for (const c of a.get_children()) { const r = f(c); if (r) return r; } return ''; })(global.stage)")
        [ -n "$_is" ] && [ "$_is" = "$_was" ] && break
        _was=$_is
        _tries=$((_tries + 1))
        sleep 0.15
    done
    shell_eval "(function() { let t = null; (function f(a) { if (t) return; if ((a.style_class || '').split(' ').includes('$1') && a.mapped) { t = a; return; } a.get_children().forEach(f); })(global.stage); if (!t) return 'none'; const {Clutter, Cogl} = imports.gi; const [x, y] = t.get_transformed_position().map(Math.round); const plain = Math.round(t.width / 2); const radius = t.get_theme_node().get_border_radius(imports.gi.St.Corner.TOPLEFT); const dot = Math.max(0, Math.floor(radius - 0.5 - (radius + 1) / Math.SQRT2)); let top = t; while (top.get_parent().get_parent() !== global.stage) top = top.get_parent(); const mk = (c, bx, by, w, h) => new Clutter.Actor({background_color: new Cogl.Color({red: c, green: c, blue: c, alpha: 255}), x: bx, y: by, width: w, height: h}); const card = mk(255, x - 40, y - 40, plain + 110, 80); card.add_child(mk(0, 40, 40, dot + 1, dot + 1)); card.add_child(mk(0, 70, 40, 4, 40)); top.get_parent().insert_child_below(card, top); globalThis.loupioteCorner = {card, x, y, plain, dot, seen: ''}; return 'placed'; })()" >/dev/null
    # The card is laid out and drawn with the next frame.
    sleep 0.3
    shell_eval "(function() { const {Cogl, Gio, GdkPixbuf, Shell} = imports.gi; const probe = globalThis.loupioteCorner; const {card, x, y, plain, dot} = probe; const id = global.stage.connect('after-paint', (_stage, view) => { global.stage.disconnect(id); try { const from = view.get_framebuffer(); const [w, h] = card.get_size(); const texture = Cogl.Texture2D.new_with_size(from.get_context(), w, h); from.blit(Cogl.Offscreen.new_with_texture(texture), x - 40, y - 40, 0, 0, w, h); const stream = Gio.MemoryOutputStream.new_resizable(); Shell.Screenshot.composite_to_stream(texture, 0, 0, w, h, 1, null, 0, 0, 1, stream, (_source, result) => { try { Shell.Screenshot.composite_to_stream_finish(result); stream.close(null); const picture = GdkPixbuf.Pixbuf.new_from_stream(Gio.MemoryInputStream.new_from_bytes(stream.steal_as_bytes()), null); const pixels = picture.get_pixels(); const red = (dx, dy) => pixels[(40 + dy) * picture.get_rowstride() + (40 + dx) * picture.get_n_channels()]; probe.seen = [red(dot, dot), red(31, 5), red(25, 5), [red(plain - 40, 3), red(plain, 3), red(plain + 40, 3)].sort((a, b) => a - b)[1]].join(' '); } catch (e) { probe.seen = 'error: ' + e.message; } }); } catch (e) { probe.seen = 'error: ' + e.message; } card.destroy(); }); global.stage.queue_redraw(); return 'asked'; })()" >/dev/null
    sleep 0.6
    shell_eval "globalThis.loupioteCorner.seen"
}

# corner_sharp <"dot bar beside plain">: whether the test card shows as it is, the bar clearly darker than beside it.
corner_sharp() {
    # shellcheck disable=SC2086
    set -- $1
    [ "$#" = 4 ] || return 1
    case "$1$2$3$4" in *[!0-9]*) return 1 ;; esac
    [ $(($3 - $2)) -gt 30 ]
}

# corner_blurred <"dot bar beside plain"> <the same without blur>: whether the bar is smoothed away, the dot
# as sharp as without blur, and the plain place as without blur (the actor is drawn once over the blur).
corner_blurred() {
    # shellcheck disable=SC2086
    set -- $1 $2
    [ "$#" = 8 ] || return 1
    case "$1$2$3$4$5$6$7$8" in *[!0-9]*) return 1 ;; esac
    [ $(($2 - $3)) -lt 12 ] && [ $(($3 - $2)) -lt 12 ] && [ $(($1 - $5)) -lt 4 ] && [ $(($5 - $1)) -lt 4 ] &&
        [ $(($4 - $8)) -lt 8 ] && [ $(($8 - $4)) -lt 8 ]
}

# overlay_alpha: the alpha (0-255) of the background the theme gives the launcher window.
overlay_alpha() {
    shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-overlay')) return String(a.get_theme_node().get_background_color().alpha); for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)"
}

# entry_text_length: the number of characters in the launcher's search field.
entry_text_length() {
    shell_eval "(function find(a) { if ((a.style_class || '').includes('loupiote-entry') && a.get_text) return String(a.get_text().length); for (const c of a.get_children()) { const r = find(c); if (r) return r; } return ''; })(global.stage)"
}

rss_kb() {
    awk '/^VmRSS:/ {print $2}' "/proc/$SHELL_PID/status"
}

fail() {
    echo "FAIL: $1"
    echo "---- extension lines and errors from the shell log ----"
    grep -E 'Loupiote|JS ERROR|CRITICAL' "$LOG" | tail -n 15
    echo "---- last lines of the shell log ----"
    tail -n 6 "$LOG"
    exit 1
}

# wait_ext_state <wanted>: polls for up to 10 s.
wait_ext_state() {
    i=0
    while [ "$i" -lt 100 ]; do
        [ "$(ext_state)" = "$1" ] && return 0
        sleep 0.1
        i=$((i + 1))
    done
    return 1
}

# wait_for_extension: waits until the shell lists $UUID (it answers with a state).
wait_for_extension() {
    i=0
    until [ -n "$(ext_state)" ]; do
        i=$((i + 1))
        [ "$i" -gt 200 ] && fail "the shell never listed $UUID"
        kill -0 "$SHELL_PID" 2>/dev/null || fail "the shell exited during startup"
        sleep 0.1
    done
}

# make_control_extension <data dir> <uuid>: an extension that does nothing, used
# as a baseline because GNOME Shell itself grows a little with every cycle.
make_control_extension() {
    dir="$1/gnome-shell/extensions/$2"
    mkdir -p "$dir"
    printf '{"uuid":"%s","name":"Control","description":"empty","shell-version":["50","51"]}\n' "$2" >"$dir/metadata.json"
    printf 'import {Extension} from "resource:///org/gnome/shell/extensions/extension.js";\nexport default class Control extends Extension { enable() {} disable() {} }\n' >"$dir/extension.js"
}
