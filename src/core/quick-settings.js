// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// The quick settings of GNOME that the search reaches: the dark style, Do Not Disturb, the night
// light, and, when the computer has them, Wi-Fi, Bluetooth and airplane mode. Each one shows
// whether it is on; Enter turns it the other way. Pure: the states are read and set by the source.

import {fold, wordStarts} from './text.js';

export const QUICK_PREFIX = 'quick:';

// In the order they are listed, with the icon of GNOME's own quick setting, and the other words
// that find them (French and English, folded), besides their name.
export const QUICK_SETTINGS = Object.freeze([
    Object.freeze({id: 'dark', icon: 'weather-clear-night-symbolic', words: Object.freeze(['sombre', 'clair', 'mode sombre', 'theme sombre', 'dark', 'light', 'dark mode', 'dark style'])}),
    Object.freeze({id: 'dnd', icon: 'notifications-disabled-symbolic', words: Object.freeze(['ne pas deranger', 'notifications', 'silence', 'do not disturb', 'dnd'])}),
    Object.freeze({id: 'night-light', icon: 'night-light-symbolic', words: Object.freeze(['veilleuse', 'lumiere nocturne', 'eclairage nocturne', 'night light'])}),
    Object.freeze({id: 'wifi', icon: 'network-wireless-symbolic', words: Object.freeze(['wifi', 'wi-fi', 'sans fil', 'wireless', 'wlan'])}),
    Object.freeze({id: 'bluetooth', icon: 'bluetooth-active-symbolic', words: Object.freeze(['bluetooth'])}),
    Object.freeze({id: 'airplane', icon: 'airplane-mode-symbolic', words: Object.freeze(['mode avion', 'avion', 'airplane mode', 'flight mode', 'airplane'])}),
]);

const IDS = new Set(QUICK_SETTINGS.map(setting => setting.id));

/** The names of the quick settings, translated. */
export function quickSettingNames(gettext) {
    const _ = gettext;
    return {
        'dark': _('Dark Style'),
        'dnd': _('Do Not Disturb'),
        'night-light': _('Night Light'),
        'wifi': _('Wi-Fi'),
        'bluetooth': _('Bluetooth'),
        'airplane': _('Airplane Mode'),
    };
}

/**
 * The quick settings a text may be after: their name or one of their words begins as typed. Only
 * those are read, so that a search that is not about them costs nothing.
 *
 * @param {string} query
 * @param {(text: string) => string} gettext
 * @returns {string[]} their ids
 */
export function quickSettingsFor(query, gettext) {
    if (typeof query !== 'string')
        return [];
    // At the start of a word only: "a" is not after Wi-Fi because "sans fil" has an "a" in it.
    const typed = fold(query).trim().replace(/\s+/g, ' ');
    if (typed === '')
        return [];
    const begins = text => {
        const folded = fold(text);
        return wordStarts(folded).some(start => folded.startsWith(typed, start));
    };
    const names = quickSettingNames(gettext);
    return QUICK_SETTINGS
        .filter(setting => [names[setting.id], ...setting.words].some(begins))
        .map(setting => setting.id);
}

/**
 * Results for the quick settings available here, with their state.
 *
 * @param {Array<{id: string, on: boolean}>} states - those the computer has, as they are now
 * @param {(text: string) => string} gettext
 */
export function quickSettingResults(states, gettext) {
    if (!Array.isArray(states))
        return [];
    const _ = gettext;
    const names = quickSettingNames(gettext);
    const results = [];
    for (const state of states) {
        if (!IDS.has(state?.id) || typeof state.on !== 'boolean' || results.some(result => result.data.setting === state.id))
            continue;
        const setting = QUICK_SETTINGS.find(candidate => candidate.id === state.id);
        let enter;
        if (state.id === 'dark')
            enter = state.on ? _('Enter switches to the light style') : _('Enter switches to the dark style');
        else
            enter = state.on ? _('Enter turns it off') : _('Enter turns it on');
        results.push({
            id: `${QUICK_PREFIX}${state.id}`,
            title: names[state.id],
            subtitle: `${_('Quick setting')} · ${enter}`,
            icon: setting.icon,
            badge: {text: state.on ? _('On') : _('Off'), on: state.on},
            // The name counts fully, the other words a little less.
            matchFields: [names[state.id], ...setting.words.map(text => ({text, weight: 0.7}))],
            // Turned: the window says so for a moment, or stays open if it could not be done.
            activationConfirmation: state.on ? _('Turned off') : _('Turned on'),
            data: {kind: 'quick', setting: state.id, on: state.on},
        });
    }
    return results;
}
