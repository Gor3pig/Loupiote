// SPDX-FileCopyrightText: 2026 Luciole contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// The terminals installed, as their desktop entries describe them, and the ones the system prefers
// (xdg-terminals.list). Used by the shell and by the preferences: only Gio and GLib, nothing of the
// shell.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {chooseTerminal, parseTerminalList, usableTerminals} from '../core/terminal.js';

const LIST = 'xdg-terminals.list';
// A list larger than this is not one.
const MAX_LIST_BYTES = 64 * 1024;

/** The installed applications that are terminals, as {id, name, exec, argDir}. */
export function installedTerminalEntries() {
    const entries = [];
    for (const info of Gio.AppInfo.get_all()) {
        // A desktop entry (GioUnix.DesktopAppInfo, Gio.DesktopAppInfo before GLib 2.86): it reads its keys.
        if (typeof info.get_string !== 'function' || !info.should_show())
            continue;
        const categories = (info.get_categories() ?? '').split(';');
        if (!categories.includes('TerminalEmulator'))
            continue;
        let exec;
        try {
            exec = GLib.shell_parse_argv(info.get_string('Exec') ?? '')[1];
        } catch {
            continue;
        }
        entries.push({id: info.get_id() ?? '', name: info.get_name() ?? '', exec, argDir: info.get_string('X-TerminalArgDir')});
    }
    return entries;
}

/** The terminals that can open in a folder, for the preferences to list. */
export function usableInstalledTerminals() {
    return usableTerminals(installedTerminalEntries(), program => GLib.find_program_in_path(program));
}

// Where the lists of preferred terminals are, the most important first: for the desktop in use
// ("gnome-xdg-terminals.list") then any desktop, in the user's configuration, the system's, then
// the data folders, as the xdg-terminal-exec specification says.
function listFiles() {
    const desktops = (GLib.getenv('XDG_CURRENT_DESKTOP') ?? '').split(':')
        .map(name => name.trim().toLowerCase()).filter(name => /^[a-z0-9_-]+$/.test(name));
    const names = [...desktops.map(desktop => `${desktop}-${LIST}`), LIST];
    const configDirs = [GLib.get_user_config_dir(), ...GLib.get_system_config_dirs()];
    const dataDirs = [GLib.get_user_data_dir(), ...GLib.get_system_data_dirs()].map(dir => GLib.build_filenamev([dir, 'xdg-terminal-exec']));
    return [...configDirs, ...dataDirs].flatMap(dir => names.map(name => Gio.File.new_for_path(GLib.build_filenamev([dir, name]))));
}

function readText(file, cancellable) {
    return new Promise(resolve => {
        file.load_contents_async(cancellable, (source, result) => {
            try {
                const bytes = source.load_contents_finish(result)[1];
                resolve(bytes.length <= MAX_LIST_BYTES ? new TextDecoder().decode(bytes) : '');
            } catch {
                // Missing or unreadable: simply not a list.
                resolve('');
            }
        });
    });
}

/** The terminals the system prefers, in order, read without blocking. */
export async function preferredTerminals(cancellable = null) {
    const texts = await Promise.all(listFiles().map(file => readText(file, cancellable)));
    const ids = [];
    for (const id of texts.flatMap(parseTerminalList)) {
        if (!ids.includes(id))
            ids.push(id);
    }
    return ids;
}

/** The same, read at once: for the preferences, which run in their own process. */
export function preferredTerminalsNow() {
    const ids = [];
    for (const file of listFiles()) {
        let text;
        try {
            const bytes = file.load_contents(null)[1];
            text = bytes.length <= MAX_LIST_BYTES ? new TextDecoder().decode(bytes) : '';
        } catch {
            continue;
        }
        for (const id of parseTerminalList(text)) {
            if (!ids.includes(id))
                ids.push(id);
        }
    }
    return ids;
}

/**
 * The terminals that can open in a folder, listed once (listing them reads every application and
 * searches the PATH, on the shell's main thread) and again only when applications are installed
 * or removed.
 */
export class InstalledTerminals {
    #list;
    #getMonitor;
    #terminals = null;
    #monitor = null;
    #changedId = 0;

    /**
     * @param {object} [options] - for tests
     * @param {() => object[]} [options.list] - lists the usable terminals
     * @param {() => {connect: Function, disconnect: Function}} [options.monitor] - tells when applications change
     */
    constructor({list = usableInstalledTerminals, monitor = () => Gio.AppInfoMonitor.get()} = {}) {
        this.#list = list;
        this.#getMonitor = monitor;
    }

    get() {
        if (this.#terminals === null) {
            this.#terminals = this.#list();
            if (!this.#monitor) {
                this.#monitor = this.#getMonitor();
                this.#changedId = this.#monitor.connect('changed', () => {
                    this.#terminals = null;
                });
            }
        }
        return this.#terminals;
    }

    destroy() {
        if (this.#monitor)
            this.#monitor.disconnect(this.#changedId);
        this.#monitor = null;
        this.#terminals = null;
    }
}

/**
 * The terminal to open a folder in, as chosen in the preferences ("" for automatic): {id, name,
 * argvFor}, or null when no terminal is installed.
 *
 * @param {string} choice
 * @param {Gio.Cancellable | null} [cancellable]
 * @param {() => object[]} [installed] - the usable terminals (see InstalledTerminals)
 */
export async function currentTerminal(choice, cancellable = null, installed = usableInstalledTerminals) {
    return chooseTerminal(installed(), choice, await preferredTerminals(cancellable));
}
