// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// A shortcut as GSettings keeps it ("<Control><Alt>space") written as people read it
// ("Ctrl+Alt+Space"), for the menu of the top bar. Pure: the shell has no GTK to do it.

const MODIFIERS = [
    ['control', 'Ctrl'], ['primary', 'Ctrl'], ['ctrl', 'Ctrl'], ['alt', 'Alt'], ['mod1', 'Alt'],
    ['shift', 'Shift'], ['super', 'Super'], ['mod4', 'Super'], ['meta', 'Meta'], ['hyper', 'Hyper'],
];

/**
 * @param {string} accelerator - e.g. "<Control><Alt>space"
 * @param {(text: string) => string} gettext - translates the names of keys ("Space")
 * @returns {string} "" when there is no shortcut or it cannot be read
 */
export function shortcutLabel(accelerator, gettext) {
    if (typeof accelerator !== 'string' || accelerator.length > 100)
        return '';
    const match = accelerator.match(/^((?:<[A-Za-z0-9]+>)*)([A-Za-z0-9_]+)$/);
    if (!match)
        return '';
    const parts = [];
    for (const [, name] of match[1].matchAll(/<([A-Za-z0-9]+)>/g)) {
        const known = MODIFIERS.find(([key]) => key === name.toLowerCase());
        if (!known)
            return '';
        if (!parts.includes(known[1]))
            parts.push(known[1]);
    }
    parts.push(keyName(match[2], gettext));
    return parts.join('+');
}

function keyName(key, gettext) {
    const _ = gettext;
    const named = {space: _('Space'), return: _('Enter'), tab: 'Tab', escape: 'Esc'};
    if (Object.hasOwn(named, key.toLowerCase()))
        return named[key.toLowerCase()];
    if (key.length === 1)
        return key.toUpperCase();
    // F1, Home, Page_Up: as they are, words separated.
    return key.replace(/_/g, ' ');
}
