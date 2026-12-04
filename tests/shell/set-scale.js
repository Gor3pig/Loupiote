// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Gives the test shell's only monitor a scale, through Mutter's DisplayConfig (as the Displays
// settings do). Fractional scales need no setting from GNOME 51 on.
//
//   gjs -m tests/shell/set-scale.js <scale>

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

// It changes the display configuration of whichever session it reaches: only the test shell's.
if (GLib.getenv('LOUPIOTE_TEST_SHELL') !== '1') {
    printerr('set-scale: refused outside the test shell (capture-inner.sh sets LOUPIOTE_TEST_SHELL=1)');
    imports.system.exit(2);
}

const scale = Number(ARGV[0]);
if (!(scale > 0)) {
    printerr('usage: set-scale.js <scale>');
    imports.system.exit(2);
}

const NAME = 'org.gnome.Mutter.DisplayConfig';
const PATH = '/org/gnome/Mutter/DisplayConfig';
const bus = Gio.bus_get_sync(Gio.BusType.SESSION, null);
const state = bus.call_sync(NAME, PATH, NAME, 'GetCurrentState', null,
    new GLib.VariantType('(ua((ssss)a(siiddada{sv})a{sv})a(iiduba(ssss)a{sv})a{sv})'), Gio.DBusCallFlags.NONE, -1, null);
const [serial, monitors] = state.recursiveUnpack();
const [[connector], modes] = monitors[0];
const mode = modes.find(m => m[6]['is-current']);
if (!mode) {
    printerr('set-scale: no current mode');
    imports.system.exit(1);
}
const modeId = mode[0];
const logical = [[0, 0, scale, 0, true, [[connector, modeId, {}]]]];
try {
    bus.call_sync(NAME, PATH, NAME, 'ApplyMonitorsConfig',
        new GLib.Variant('(uua(iiduba(ssa{sv}))a{sv})', [serial, 1, logical, {}]), null, Gio.DBusCallFlags.NONE, -1, null);
} catch (error) {
    printerr(`set-scale: ${error.message}`);
    imports.system.exit(1);
}
print(`${connector} ${modeId} scale ${scale}`);
