// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// The help of "?": the things that can be typed, one line each, with an example to try. Pure: the
// provider turns the lines into results, and Enter puts the example in the field.

/** The text that asks for the help. */
export const HELP_KEYWORD = '?';

/**
 * Whether what is typed asks for the help: a question mark alone (spaces around are ignored).
 *
 * @param {string} query
 */
export function asksForHelp(query) {
    return typeof query === 'string' && query.trim() === HELP_KEYWORD;
}

/**
 * The lines of the help, in the order they are shown. Each example is written for the language of
 * the session, and is something Loupiote understands in it.
 *
 * @param {(text: string) => string} gettext
 * @returns {Array<{id: string, example: string, what: string, icon: string}>}
 */
export function syntaxHelp(gettext) {
    const _ = gettext;
    return [
        {id: 'type', example: '/pdf ', what: _('Only one type of file'), icon: 'folder-documents-symbolic'},
        {id: 'time', example: _('report last week'), what: _('Files changed in a period'), icon: 'x-office-calendar-symbolic'},
        {id: 'phrase', example: _('"annual report"'), what: _('Words together, in this order'), icon: 'format-text-bold-symbolic'},
        {id: 'exclude', example: _('report -draft'), what: _('Leave out a word'), icon: 'list-remove-symbolic'},
        {id: 'timer', example: _('timer 10 min'), what: _('Start a timer'), icon: 'alarm-symbolic'},
        {id: 'convert', example: _('10 km in miles'), what: _('Convert a unit'), icon: 'accessories-calculator-symbolic'},
        {id: 'path', example: '~/', what: _('Open a folder by its path'), icon: 'folder-symbolic'},
    ];
}
