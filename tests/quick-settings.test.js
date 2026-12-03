// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {QUICK_SETTINGS, quickSettingResults, quickSettingsFor} from '../src/core/quick-settings.js';
import {QuickSettingsBackend} from '../src/providers/quick-settings-backend.js';
import {assert, assertEquals, test} from './harness.js';

const echo = text => text;

test('the quick settings a text may be about: by their name or their words, in French and English', () => {
    assertEquals(quickSettingsFor('sombre', echo), ['dark']);
    assertEquals(quickSettingsFor('dark', echo), ['dark']);
    assertEquals(quickSettingsFor('ne pas', echo), ['dnd']);
    assertEquals(quickSettingsFor('veill', echo), ['night-light']);
    assertEquals(quickSettingsFor('wifi', echo), ['wifi']);
    assertEquals(quickSettingsFor('mode avion', echo), ['airplane']);
    assertEquals(quickSettingsFor('blue', echo), ['bluetooth']);
    assertEquals(quickSettingsFor('', echo), []);
    assertEquals(quickSettingsFor('firefox', echo), []);
    assertEquals(quickSettingsFor(null, echo), []);
});

test('a quick setting is only offered when one of its words begins as typed', () => {
    // "a" begins "airplane" and "avion" only: Wi-Fi ("sans fil"), the dark style ("clair") and the
    // others have an "a" inside a word, which is not enough to ask the system for their state.
    assertEquals(quickSettingsFor('a', echo), ['airplane']);
    assertEquals(quickSettingsFor('fir', echo), [], '"fir" for Firefox begins none of their words');
    assertEquals(quickSettingsFor('fil', echo), ['wifi'], 'the start of the second word of "sans fil"');
    assertEquals(quickSettingsFor('  Mode   Sombre ', echo), ['dark'], 'case, accents and spaces aside');
    assertEquals(quickSettingsFor('nuit', echo), [], 'not a word of any of them');
    assertEquals(quickSettingsFor('ombre', echo), [], 'inside a word');
    assertEquals(quickSettingsFor('éclairage', echo), ['night-light']);
});

test('a quick setting shows its state, and what Enter will do', () => {
    const [dark, dnd] = quickSettingResults([{id: 'dark', on: false}, {id: 'dnd', on: true}], echo);
    assertEquals([dark.id, dark.title, dark.badge, dark.subtitle, dark.activationConfirmation],
        ['quick:dark', 'Dark Style', {text: 'Off', on: false}, 'Quick setting · Enter switches to the dark style', 'Turned on']);
    assertEquals([dnd.badge, dnd.subtitle, dnd.activationConfirmation], [{text: 'On', on: true}, 'Quick setting · Enter turns it off', 'Turned off']);
    assertEquals(dark.data, {kind: 'quick', setting: 'dark', on: false});
    assertEquals(dnd.icon, 'notifications-disabled-symbolic');
    assert(dark.matchFields.some(field => field.text === 'sombre'), 'found by its French word');
});

test('only known quick settings with a state are shown, each once', () => {
    const results = quickSettingResults([{id: 'dark', on: true}, {id: 'dark', on: false}, {id: 'toString', on: true}, {id: 'wifi'}, null, {id: 'bluetooth', on: 'yes'}], echo);
    assertEquals(results.map(result => result.id), ['quick:dark']);
    assertEquals(quickSettingResults(null, echo), []);
    assert(Object.isFrozen(QUICK_SETTINGS) && Object.isFrozen(QUICK_SETTINGS[0]), 'frozen');
});

// Stand-ins for the desktop settings and the services, as the backend reads them.
function fakeSettings(values) {
    return {
        settings_schema: {has_key: key => key in values},
        get_string: key => values[key],
        get_boolean: key => values[key],
        set_string: (key, value) => {
            values[key] = value;
        },
        set_boolean: (key, value) => {
            values[key] = value;
        },
    };
}

function backend({desktop = {}, rfkill = null, nm = null, devices = []} = {}) {
    const set = [];
    const schemas = {
        'org.gnome.desktop.interface': desktop.interface,
        'org.gnome.desktop.notifications': desktop.notifications,
        'org.gnome.settings-daemon.plugins.color': desktop.color,
    };
    const quick = new QuickSettingsBackend({
        settings: schema => (schemas[schema] ? fakeSettings(schemas[schema]) : null),
        properties: async service => {
            const found = service.name.includes('Rfkill') ? rfkill : nm;
            if (!found)
                throw new Error('no such service');
            return found;
        },
        property: async (_service, path, _iface, name) => (name === 'AllDevices' ? devices.map(d => d.path) : devices.find(d => d.path === path)?.type),
        set: async (service, name, value) => {
            set.push([service.name.split('.').pop(), name, value]);
        },
    });
    return {quick, set, schemas};
}

const ALL = QUICK_SETTINGS.map(setting => setting.id);

test('the desktop settings are read as GNOME\'s quick settings show them', async () => {
    const t = backend({desktop: {interface: {'color-scheme': 'prefer-dark'}, notifications: {'show-banners': false}, color: {'night-light-enabled': false}}});
    assertEquals(await t.quick.states(ALL), [{id: 'dark', on: true}, {id: 'dnd', on: true}, {id: 'night-light', on: false}]);
    assertEquals(await t.quick.states(['night-light']), [{id: 'night-light', on: false}], 'only those asked');
    const light = backend({desktop: {interface: {'color-scheme': 'default'}}});
    assertEquals(await light.quick.states(ALL), [{id: 'dark', on: false}], 'a schema that is not installed: not offered');
    const preferLight = backend({desktop: {interface: {'color-scheme': 'prefer-light'}}});
    assertEquals(await preferLight.quick.states(['dark']), [{id: 'dark', on: false}], 'only prefer-dark is the dark style');
});

test('the desktop settings are turned as GNOME turns them', async () => {
    const t = backend({desktop: {interface: {'color-scheme': 'prefer-dark'}, notifications: {'show-banners': true}, color: {'night-light-enabled': false}}});
    await t.quick.turn('dark', false);
    await t.quick.turn('dnd', true);
    await t.quick.turn('night-light', true);
    assertEquals(t.schemas['org.gnome.desktop.interface']['color-scheme'], 'default');
    assertEquals(t.schemas['org.gnome.desktop.notifications']['show-banners'], false, 'Do Not Disturb hides the banners');
    assertEquals(t.schemas['org.gnome.settings-daemon.plugins.color']['night-light-enabled'], true);
    await t.quick.turn('dark', true);
    assertEquals(t.schemas['org.gnome.desktop.interface']['color-scheme'], 'prefer-dark');
});

test('Wi-Fi, Bluetooth and airplane mode only when the computer has them', async () => {
    const none = backend({rfkill: {ShouldShowAirplaneMode: false, BluetoothHasAirplaneMode: false}, nm: {WirelessHardwareEnabled: true, WirelessEnabled: true}, devices: [{path: '/d/1', type: 1}]});
    assertEquals(await none.quick.states(['wifi', 'bluetooth', 'airplane']), [], 'a computer like this one: ethernet only');
    const laptop = backend({
        rfkill: {ShouldShowAirplaneMode: true, AirplaneMode: false, BluetoothHasAirplaneMode: true, BluetoothHardwareAirplaneMode: false, BluetoothAirplaneMode: true},
        nm: {WirelessHardwareEnabled: true, WirelessEnabled: true}, devices: [{path: '/d/1', type: 1}, {path: '/d/2', type: 2}],
    });
    assertEquals(await laptop.quick.states(['wifi', 'bluetooth', 'airplane']), [{id: 'wifi', on: true}, {id: 'bluetooth', on: false}, {id: 'airplane', on: false}]);
    const switched = backend({rfkill: {BluetoothHasAirplaneMode: true, BluetoothHardwareAirplaneMode: true}, nm: {WirelessHardwareEnabled: false, WirelessEnabled: false}, devices: [{path: '/d/2', type: 2}]});
    assertEquals(await switched.quick.states(['wifi', 'bluetooth']), [], 'switched off by a hardware switch: nothing to turn');
    const silent = backend();
    assertEquals(await silent.quick.states(['wifi', 'bluetooth', 'airplane']), [], 'services that do not answer');
});

test('Wi-Fi, Bluetooth and airplane mode are turned through their services', async () => {
    const t = backend();
    await t.quick.turn('wifi', false);
    await t.quick.turn('bluetooth', true);
    await t.quick.turn('airplane', true);
    assertEquals(t.set, [['NetworkManager', 'WirelessEnabled', false], ['Rfkill', 'BluetoothAirplaneMode', false], ['Rfkill', 'AirplaneMode', true]]);
    const installed = backend({desktop: {interface: {'color-scheme': 'default'}}});
    let notBoolean = false;
    try {
        await installed.quick.turn('dark', 'yes');
    } catch {
        notBoolean = true;
    }
    assert(notBoolean && installed.schemas['org.gnome.desktop.interface']['color-scheme'] === 'default', 'turned only on or off');
    for (const [id, on] of [['nothing', true]]) {
        let threw = false;
        try {
            await t.quick.turn(id, on);
        } catch {
            threw = true;
        }
        assert(threw, `${id} ${on}`);
    }
    let missing = false;
    try {
        await t.quick.turn('dark', true);
    } catch {
        missing = true;
    }
    assert(missing, 'a setting not installed cannot be turned');
});
