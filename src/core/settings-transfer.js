// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Export and import of the settings, as a small JSON file the user keeps or carries to another
// computer. Only the settings listed here travel, each checked against its own bounds; the history,
// what was learned and the timers never do. An import is all or nothing: a file that is not ours,
// of another version, too big, or with one value out of bounds changes nothing.
//
// Pure: the values come in and go out as plain JavaScript values. Reading and writing the settings
// and the file is the preferences' business.

import {readAliases} from './aliases.js';
import {INDICATOR_ICONS} from './indicator-icon.js';
import {DEFAULT_THEME, THEMES} from './themes.js';

export const FORMAT = 'loupiote-settings';
export const VERSION = 1;
export const MAX_FILE_BYTES = 64 * 1024;

const bool = {type: 'b', check: value => typeof value === 'boolean'};
const choice = values => ({type: 's', check: value => typeof value === 'string' && values.includes(value)});
const integer = (min, max) => ({type: 'i', check: value => Number.isInteger(value) && value >= min && value <= max});
// eslint-disable-next-line no-control-regex -- control characters are what is looked for
const CONTROL = /[\u0000-\u001f\u007f]/;
const strings = (maxItems, maxLength, pattern = null) => ({
    type: 'as',
    check: value => Array.isArray(value) && value.length <= maxItems
        && value.every(item => typeof item === 'string' && item.length <= maxLength && !CONTROL.test(item) && (pattern === null || pattern.test(item))),
});

// What a shortcut looks like once written ("<Control><Alt>space"): modifiers in angle brackets, then a key name.
const ACCELERATOR = /^(?:<[A-Za-z0-9_]{1,20}>)*[A-Za-z0-9_]{1,40}$/;
const PROVIDER_IDS = ['apps', 'files', 'content', 'folders', 'calc', 'system', 'emoji'];

/** The settings that travel, with their kind in the schema and what a value must be. */
export const SPEC = Object.freeze({
    'toggle-shortcut': strings(4, 80, ACCELERATOR),
    'show-indicator': bool,
    'indicator-icon': choice(Object.keys(INDICATOR_ICONS)),
    'timer-sound': bool,
    'path-tip': bool,
    'show-file-date': bool,
    'show-file-size': bool,
    'show-thumbnails': bool,
    'providers-enabled': {type: 'as', check: value => strings(PROVIDER_IDS.length, 16).check(value) && value.every(id => PROVIDER_IDS.includes(id)) && new Set(value).size === value.length},
    backdrop: choice(['none', 'light', 'standard']),
    theme: choice([DEFAULT_THEME, ...THEMES.map(theme => theme.id)]),
    'menu-transparency': bool,
    'panel-opacity': integer(60, 100),
    'background-blur': bool,
    'blur-strength': choice(['light', 'medium', 'strong']),
    terminal: {type: 's', check: value => typeof value === 'string' && value.length <= 80 && /^[A-Za-z0-9._-]*$/.test(value)},
    'open-click': choice(['single', 'double']),
    animations: bool,
    'max-results': integer(3, 30),
    'excluded-folders': strings(100, 512),
    'excluded-types': strings(100, 40),
    aliases: {
        type: 'a(sss)',
        // Every entry must be a good one: nothing is dropped quietly.
        check: value => Array.isArray(value) && readAliases(value).length === value.length,
    },
    'remember-queries': bool,
    'resume-last-search': bool,
    'learn-choices': bool,
});

/** The settings that stay on this computer, and why. */
export const NOT_EXPORTED = Object.freeze({
    'history-generation': 'a counter of the history, which does not travel',
    'debug-timings': 'a switch for developers',
    'welcome-shown': 'how many times the welcome line was shown, specific to this installation',
});

/**
 * The file to write, from the values of the settings.
 *
 * @param {(key: string) => unknown} read - the value of a setting, as plain JavaScript
 * @returns {string}
 */
export function exportSettings(read) {
    const settings = {};
    for (const [key, spec] of Object.entries(SPEC)) {
        let value;
        try {
            value = read(key);
        } catch {
            continue;
        }
        if (spec.check(value))
            settings[key] = value;
    }
    return `${JSON.stringify({format: FORMAT, version: VERSION, settings}, null, 2)}\n`;
}

/**
 * What an import would do, or why it is refused.
 *
 * @param {string} text - the content of the file
 * @returns {{ok: true, values: Record<string, unknown>} | {ok: false, reason: 'size' | 'json' | 'format' | 'version' | 'empty' | 'key' | 'value', key?: string}}
 */
export function parseImport(text) {
    if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_FILE_BYTES)
        return {ok: false, reason: 'size'};
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        return {ok: false, reason: 'json'};
    }
    if (data === null || typeof data !== 'object' || data.format !== FORMAT)
        return {ok: false, reason: 'format'};
    if (data.version !== VERSION)
        return {ok: false, reason: 'version'};
    const settings = data.settings;
    if (settings === null || typeof settings !== 'object' || Array.isArray(settings))
        return {ok: false, reason: 'format'};
    const values = {};
    for (const [key, value] of Object.entries(settings)) {
        if (!Object.hasOwn(SPEC, key))
            return {ok: false, reason: 'key', key};
        if (!SPEC[key].check(value))
            return {ok: false, reason: 'value', key};
        values[key] = value;
    }
    return Object.keys(values).length === 0 ? {ok: false, reason: 'empty'} : {ok: true, values};
}
