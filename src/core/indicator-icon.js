// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// The icon of the button in the top bar, one of a short list. Pure: the shell draws it.

/** The icons to choose from: a theme icon by its name, or a file that ships with the extension. */
export const INDICATOR_ICONS = Object.freeze({
    search: Object.freeze({name: 'system-search-symbolic'}),
    loupiote: Object.freeze({file: 'loupiote-symbolic.svg'}),
    bulb: Object.freeze({file: 'top-bar-bulb-symbolic.svg'}),
    sparks: Object.freeze({file: 'top-bar-sparks-symbolic.svg'}),
    eye: Object.freeze({file: 'top-bar-eye-symbolic.svg'}),
    target: Object.freeze({file: 'top-bar-target-symbolic.svg'}),
    bolt: Object.freeze({file: 'top-bar-bolt-symbolic.svg'}),
    compass: Object.freeze({file: 'top-bar-compass-symbolic.svg'}),
    flipped: Object.freeze({file: 'top-bar-flipped-symbolic.svg'}),
    zoom: Object.freeze({name: 'zoom-in-symbolic'}),
});

export const DEFAULT_INDICATOR_ICON = 'search';

/** The id of an icon as it is kept, read safely: an unknown one is the usual magnifier. */
export function indicatorIconId(value) {
    return typeof value === 'string' && Object.hasOwn(INDICATOR_ICONS, value) ? value : DEFAULT_INDICATOR_ICON;
}
