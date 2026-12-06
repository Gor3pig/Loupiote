// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// What the bar under the results says about the chosen result: what Enter does, Space when it
// previews, and Ctrl+K when the result has a menu of actions. Pure; the window draws it.

// The sources whose results have more to offer than Enter (their menu of actions).
const WITH_ACTIONS = new Set(['apps', 'files', 'folders', 'paths', 'content', 'calc', 'web']);

/**
 * @param {{providerId: string, result: {completesTo?: string, tabCompletesTo?: string, data?: {folder?: boolean}}} | null} item
 * @param {object} options
 * @param {boolean} options.canPreview - this result can be previewed
 * @param {boolean} [options.spacePreviews] - Space previews it (once it was chosen with the arrows;
 *   before that Space types a space, and Ctrl+Y is the key)
 * @param {(text: string) => string} options.gettext
 * @returns {Array<{label: string, key: string}>} nothing when no result is chosen
 */
export function helpItems(item, {canPreview, spacePreviews = true, gettext}) {
    if (!item?.result)
        return [];
    const _ = gettext;
    // A type of file to choose ("/pdf "): Enter (or Tab) puts it in the field.
    if (typeof item.result.completesTo === 'string')
        return [{label: _('Choose'), key: _('Enter')}];
    // An emoji, in its grid: Enter copies it, the four arrows go through the grid.
    if (typeof item.result.glyph === 'string')
        return [{label: _('Copy'), key: _('Enter')}, {label: _('Choose'), key: '← → ↑ ↓'}];
    // A timer: Enter starts the one offered; a running one has its menu (cancel) and nothing else.
    if (item.providerId === 'timer') {
        if (item.result.data?.action === 'start')
            return [{label: _('Start'), key: _('Enter')}];
        return item.result.data?.action === 'show' ? [{label: _('Actions'), key: _('Ctrl+K')}] : [];
    }
    let open = _('Open');
    if (item.providerId === 'calc')
        open = _('Copy Result');
    else if (item.result.data?.folder === true)
        open = _('Open in Files');
    // A quick setting: Enter turns it the other way.
    else if (item.result.data?.kind === 'quick')
        open = _('Toggle');
    const list = [{label: open, key: _('Enter')}];
    // A path typed: Tab completes the field with it ("~/Doc" -> "~/Documents/").
    if (typeof item.result.tabCompletesTo === 'string')
        list.unshift({label: _('Complete'), key: _('Tab')});
    if (canPreview)
        list.push({label: _('Preview'), key: spacePreviews ? _('Space') : _('Ctrl+Y')});
    if (WITH_ACTIONS.has(item.providerId))
        list.push({label: _('Actions'), key: _('Ctrl+K')});
    return list;
}

/**
 * The bar when results are shown but none is chosen: every one of them asks to be chosen with the arrows
 * first (the system's actions that end the session), so the bar says so. Nothing otherwise.
 *
 * @param {Array<{result?: {explicitSelectionOnly?: boolean}}>} items - what the window lists
 * @param {{gettext: (text: string) => string}} options
 * @returns {Array<{label: string, key: string}>}
 */
export function unchosenItems(items, {gettext}) {
    if (!items.some(item => item.result?.explicitSelectionOnly === true))
        return [];
    return [{label: gettext('Choose'), key: '↓'}];
}
