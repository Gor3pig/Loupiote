#!/bin/sh
# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later

# The timers: one is started from the field, it is listed, it survives the extension being turned off
# and on, rings once, one that ended while the extension was off is said once when it comes back, and one
# is cancelled from its menu. What rings is the shell's own notification: the test reads the log line
# that comes with it.
#
#   sh tests/shell/timer.sh
#
# Safety: private D-Bus session, private settings and data directories.
set -eu

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
UUID=$(sed -n 's/.*"uuid": "\(.*\)".*/\1/p' "$ROOT/src/metadata.json")

WORK=$(mktemp -d)
trap 'rm -rf "$WORK" 2>/dev/null || { sleep 1; rm -rf "$WORK"; }' EXIT

glib-compile-schemas "$ROOT/src/schemas"
mkdir -p "$WORK/config/glib-2.0/settings" "$WORK/data/gnome-shell/extensions" "$WORK/data/loupiote" "$WORK/services/dbus-1/services"
ln -s "$ROOT/src" "$WORK/data/gnome-shell/extensions/$UUID"
cat >"$WORK/services/dbus-1/services/org.freedesktop.LocalSearch3.service" <<SERVICE
[D-BUS Service]
Name=org.freedesktop.LocalSearch3
Exec=/usr/bin/false
SERVICE

SHELL_EXTRA_ARGS="--unsafe-mode" XDG_DATA_HOME="$WORK/data" XDG_CONFIG_HOME="$WORK/config" \
    XDG_CACHE_HOME="$WORK/cache" XDG_DATA_DIRS="$WORK/services:${XDG_DATA_DIRS:-/usr/local/share:/usr/share}" \
    GSETTINGS_BACKEND=keyfile GSETTINGS_SCHEMA_DIR="$ROOT/src/schemas" G_MESSAGES_DEBUG=all XDG_SESSION_TYPE=wayland \
    dbus-run-session -- sh "$ROOT/tests/shell/timer-inner.sh" "$WORK" "$WORK/shell.log" "$UUID" \
    >"$WORK/out.txt" 2>&1 || true
[ -z "${KEEP_OUTPUT:-}" ] || cp "$WORK/out.txt" "$KEEP_OUTPUT"
grep -E '^(ok:|FAIL|PASS)' "$WORK/out.txt" || true
grep -q '^PASS$' "$WORK/out.txt" || {
    echo "FAIL: the timer run did not pass"
    echo "---- last lines of the shell log ----"
    grep -vE "DEBUG|^#|^==" "$WORK/shell.log" 2>/dev/null | tail -n 15
    exit 1
}
echo "PASS"
