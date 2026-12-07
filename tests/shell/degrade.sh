#!/bin/sh
# SPDX-FileCopyrightText: 2026 Loupiote contributors
# SPDX-License-Identifier: GPL-2.0-or-later
# The file provider is enabled but the file index is missing, in two ways: its
# D-Bus service fails to start, then (in a copy of the extension) the library
# that talks to it cannot be loaded. Either way applications must keep working
# and the problem must be reported exactly once.
#
#   sh tests/shell/degrade.sh
#
# Safety: private D-Bus session, private settings, data and cache directories.
# The failing service file only exists in that session's search path, so the
# real file indexer is never started.
set -eu

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
UUID=loupiote@gor3pig.github.io

WORK=
# A process of the test shell may still be writing there for a moment after it exits.
trap 'rm -rf "$WORK" 2>/dev/null || { sleep 1; rm -rf "$WORK"; }' EXIT

glib-compile-schemas "$ROOT/src/schemas"

run_case() { # run_case <service|library>
[ -z "$WORK" ] || rm -rf "$WORK" 2>/dev/null || { sleep 1; rm -rf "$WORK"; }
WORK=$(mktemp -d)
echo "---- case: $1"
mkdir -p "$WORK/config/glib-2.0/settings" "$WORK/data/gnome-shell/extensions" "$WORK/data/applications" \
    "$WORK/services/dbus-1/services"
if [ "$1" = library ]; then
    # A copy where the library of the index cannot be found, as on a system without it.
    cp -r "$ROOT/src" "$WORK/data/gnome-shell/extensions/$UUID"
    grep -rl "gi://Tracker'" "$WORK/data/gnome-shell/extensions/$UUID" | xargs -r sed -i "s#gi://Tracker'#gi://TrackerMissingForTheTest'#g"
    ! grep -rq "gi://Tracker'" "$WORK/data/gnome-shell/extensions/$UUID" || { echo "FAIL: the library of the index could not be hidden"; exit 1; }
    grep -rq TrackerMissingForTheTest "$WORK/data/gnome-shell/extensions/$UUID" || { echo "FAIL: the library of the index is not used any more"; exit 1; }
else
    ln -s "$ROOT/src" "$WORK/data/gnome-shell/extensions/$UUID"
fi

cat >"$WORK/data/applications/loupiote-test-fiche.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Fiche Zèbre
Exec=true
DESKTOP
# Both ways: the service of the index fails to start (the library case must not reach a real one).
cat >"$WORK/services/dbus-1/services/org.freedesktop.LocalSearch3.service" <<SERVICE
[D-BUS Service]
Name=org.freedesktop.LocalSearch3
Exec=/usr/bin/false
SERVICE

XDG_DATA_HOME="$WORK/data" XDG_CONFIG_HOME="$WORK/config" XDG_CACHE_HOME="$WORK/cache" \
    XDG_DATA_DIRS="$WORK/services:${XDG_DATA_DIRS:-/usr/local/share:/usr/share}" \
    GSETTINGS_BACKEND=keyfile GSETTINGS_SCHEMA_DIR="$ROOT/src/schemas" G_MESSAGES_DEBUG=all XDG_SESSION_TYPE=wayland \
    dbus-run-session -- sh "$ROOT/tests/shell/degrade-inner.sh" "$WORK" "$WORK/shell.log" \
    >"$WORK/out.txt" 2>&1 || true

# Set KEEP_OUTPUT=<file> to keep the whole output for debugging.
[ -z "${KEEP_OUTPUT:-}" ] || cp "$WORK/out.txt" "$KEEP_OUTPUT"

grep -E '^(ok:|FAIL|PASS|log lines|----)|\[Loupiote\]|JS ERROR|CRITICAL' "$WORK/out.txt" | grep -vE 'DEBUG.*\[Loupiote\] (perf|results|apps index|opened|closed|enabled|search ready)' || true
grep -q '^PASS$' "$WORK/out.txt" || { echo "FAIL: the case '$1' did not pass"; exit 1; }
}

run_case service
run_case library
echo "PASS"
