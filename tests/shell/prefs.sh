#!/bin/sh
# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later
# The preferences window, opened by the shell as for a user, twice, with the style of the desktop
# changed while it is shown and once it is closed: nothing may be written as an error by the
# preferences process (it outlives its windows), and a closed window is no longer updated.
#
#   sh tests/shell/prefs.sh
#
# Safety: private D-Bus session, private settings, data and cache directories.
set -eu

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
UUID=loupiote@gor3pig.github.io

WORK=$(mktemp -d)
# A process of the test shell may still be writing there for a moment after it exits.
trap 'rm -rf "$WORK" 2>/dev/null || { sleep 1; rm -rf "$WORK"; }' EXIT

glib-compile-schemas "$ROOT/src/schemas"
mkdir -p "$WORK/config/glib-2.0/settings" "$WORK/data/gnome-shell/extensions"
ln -s "$ROOT/src" "$WORK/data/gnome-shell/extensions/$UUID"

# The preferences process is started by the private bus: what it writes ends up here, with the
# output of the test.
XDG_DATA_HOME="$WORK/data" XDG_CONFIG_HOME="$WORK/config" XDG_CACHE_HOME="$WORK/cache" \
    SHELL_EXTRA_ARGS=--unsafe-mode GSETTINGS_BACKEND=keyfile GSETTINGS_SCHEMA_DIR="$ROOT/src/schemas" \
    G_MESSAGES_DEBUG=all XDG_SESSION_TYPE=wayland \
    dbus-run-session -- sh "$ROOT/tests/shell/prefs-inner.sh" "$WORK/shell.log" "$UUID" \
    >"$WORK/out.txt" 2>&1 || true

# Set KEEP_OUTPUT=<file> to keep the whole output for debugging.
[ -z "${KEEP_OUTPUT:-}" ] || cp "$WORK/out.txt" "$KEEP_OUTPUT"

grep -E '^(ok:|FAIL|PASS|----)' "$WORK/out.txt" || true
grep -q '^PASS$' "$WORK/out.txt" || exit 1
# Errors of the preferences process, in each part of the test (lines "MARK <part>" split them).
ERRORS=$(awk '/^MARK /{part = substr($0, 6); next} /org\.gnome\.Shell\.Extensions.*(CRITICAL|JS ERROR|Gjs-WARNING.*(disposed|finalized))/{print part ": " $0}' "$WORK/out.txt")
if [ -n "$ERRORS" ]; then
    echo "FAIL: the preferences process wrote errors:"
    echo "$ERRORS" | cut -c1-220 | head -n 10
    exit 1
fi
echo "ok: no error from the preferences process, open, restyled, closed and restyled again"
