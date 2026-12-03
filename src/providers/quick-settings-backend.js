// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Reads and turns the quick settings of GNOME, where GNOME's own quick settings do: the settings
// of the desktop (dark style, Do Not Disturb, night light), the radio switches of GNOME's settings
// daemon (airplane mode, Bluetooth) and NetworkManager (Wi-Fi). Only what the computer has is
// offered, and nothing is read until a search asks for it.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

// A service that does not answer within this long is taken as absent.
const CALL_TIMEOUT_MS = 300;

const RFKILL = {bus: 'session', name: 'org.gnome.SettingsDaemon.Rfkill', path: '/org/gnome/SettingsDaemon/Rfkill', iface: 'org.gnome.SettingsDaemon.Rfkill'};
const NM = {bus: 'system', name: 'org.freedesktop.NetworkManager', path: '/org/freedesktop/NetworkManager', iface: 'org.freedesktop.NetworkManager'};
const NM_DEVICE = 'org.freedesktop.NetworkManager.Device';
const NM_DEVICE_TYPE_WIFI = 2;

// A desktop setting, as {schema, key}: absent when the schema is not installed.
const SETTINGS = Object.freeze({
    'dark': {schema: 'org.gnome.desktop.interface', key: 'color-scheme'},
    'dnd': {schema: 'org.gnome.desktop.notifications', key: 'show-banners'},
    'night-light': {schema: 'org.gnome.settings-daemon.plugins.color', key: 'night-light-enabled'},
});

function settingsFor(schema) {
    const source = Gio.SettingsSchemaSource.get_default();
    return source?.lookup(schema, true) ? new Gio.Settings({schema_id: schema}) : null;
}

function call(service, path, iface, method, args, replyType, cancellable) {
    const bus = service.bus === 'system' ? Gio.DBus.system : Gio.DBus.session;
    return new Promise((resolve, reject) => {
        bus.call(service.name, path, iface, method, args, replyType ? new GLib.VariantType(replyType) : null,
            Gio.DBusCallFlags.NO_AUTO_START, CALL_TIMEOUT_MS, cancellable, (connection, result) => {
                try {
                    resolve(connection.call_finish(result));
                } catch (error) {
                    reject(error);
                }
            });
    });
}

async function getProperty(service, path, iface, name, cancellable) {
    const reply = await call(service, path, 'org.freedesktop.DBus.Properties', 'Get', new GLib.Variant('(ss)', [iface, name]), '(v)', cancellable);
    return reply.recursiveUnpack()[0];
}

async function getProperties(service, cancellable) {
    const reply = await call(service, service.path, 'org.freedesktop.DBus.Properties', 'GetAll', new GLib.Variant('(s)', [service.iface]), '(a{sv})', cancellable);
    return reply.recursiveUnpack()[0];
}

function setProperty(service, name, value) {
    return call(service, service.path, 'org.freedesktop.DBus.Properties', 'Set',
        new GLib.Variant('(ssv)', [service.iface, name, new GLib.Variant('b', value)]), null, null);
}

/**
 * The quick settings of this computer. states() reads those asked for; turn() sets one.
 * The services are injected in tests (call, settings).
 */
export class QuickSettingsBackend {
    #settings = new Map();
    #settingsFor;
    #getProperties;
    #getProperty;
    #setProperty;

    constructor({settings = settingsFor, properties = getProperties, property = getProperty, set = setProperty} = {}) {
        this.#settingsFor = settings;
        this.#getProperties = properties;
        this.#getProperty = property;
        this.#setProperty = set;
    }

    #desktop(id) {
        const {schema, key} = SETTINGS[id];
        if (!this.#settings.has(schema))
            this.#settings.set(schema, this.#settingsFor(schema));
        const settings = this.#settings.get(schema);
        return settings && settings.settings_schema.has_key(key) ? {settings, key} : null;
    }

    // The desktop settings: on as GNOME's quick settings show them.
    #desktopState(id) {
        const found = this.#desktop(id);
        if (!found)
            return null;
        const {settings, key} = found;
        if (id === 'dark')
            return settings.get_string(key) === 'prefer-dark';
        if (id === 'dnd')
            return !settings.get_boolean(key);
        return settings.get_boolean(key);
    }

    async #rfkill(cancellable) {
        try {
            return await this.#getProperties(RFKILL, cancellable);
        } catch {
            return null;
        }
    }

    // Wi-Fi: on when NetworkManager has it on, and only when the computer has a Wi-Fi device.
    async #wifi(cancellable) {
        try {
            const manager = await this.#getProperties(NM, cancellable);
            if (manager.WirelessHardwareEnabled !== true)
                return null;
            const devices = await this.#getProperty(NM, NM.path, NM.iface, 'AllDevices', cancellable);
            for (const device of Array.isArray(devices) ? devices.slice(0, 32) : []) {
                if (await this.#getProperty(NM, device, NM_DEVICE, 'DeviceType', cancellable) === NM_DEVICE_TYPE_WIFI)
                    return manager.WirelessEnabled === true;
            }
            return null;
        } catch {
            return null;
        }
    }

    /**
     * The state of the quick settings asked for that this computer has: [{id, on}], in the order
     * asked. A service that does not answer leaves its settings out.
     *
     * @param {string[]} ids
     * @param {Gio.Cancellable} [cancellable]
     */
    async states(ids, cancellable = null) {
        const wanted = new Set(ids);
        const states = new Map();
        for (const id of ['dark', 'dnd', 'night-light']) {
            if (!wanted.has(id))
                continue;
            const on = this.#desktopState(id);
            if (on !== null)
                states.set(id, on);
        }
        if (wanted.has('airplane') || wanted.has('bluetooth')) {
            const rfkill = await this.#rfkill(cancellable);
            if (rfkill?.ShouldShowAirplaneMode === true && wanted.has('airplane'))
                states.set('airplane', rfkill.AirplaneMode === true);
            if (rfkill?.BluetoothHasAirplaneMode === true && rfkill.BluetoothHardwareAirplaneMode !== true && wanted.has('bluetooth'))
                states.set('bluetooth', rfkill.BluetoothAirplaneMode !== true);
        }
        if (wanted.has('wifi')) {
            const on = await this.#wifi(cancellable);
            if (on !== null)
                states.set('wifi', on);
        }
        return ids.filter(id => states.has(id)).map(id => ({id, on: states.get(id)}));
    }

    /** Turns a quick setting on or off. It throws when it cannot be done. */
    async turn(id, on) {
        if (typeof on !== 'boolean')
            throw new Error('a quick setting is turned on or off');
        if (Object.hasOwn(SETTINGS, id)) {
            const found = this.#desktop(id);
            if (!found)
                throw new Error(`the setting ${id} is not available`);
            const {settings, key} = found;
            if (id === 'dark')
                settings.set_string(key, on ? 'prefer-dark' : 'default');
            else
                settings.set_boolean(key, id === 'dnd' ? !on : on);
        } else if (id === 'airplane') {
            await this.#setProperty(RFKILL, 'AirplaneMode', on);
        } else if (id === 'bluetooth') {
            await this.#setProperty(RFKILL, 'BluetoothAirplaneMode', !on);
        } else if (id === 'wifi') {
            await this.#setProperty(NM, 'WirelessEnabled', on);
        } else {
            throw new Error(`unknown quick setting ${id}`);
        }
    }

    destroy() {
        this.#settings.clear();
    }
}
