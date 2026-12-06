// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// A path typed in the search field ("~/Doc", "/etc/ho"): whether the text is one, the folder to
// look in and the beginning of the name, which entries of that folder it means, and how the field
// is completed. "/pdf" stays a type of file: a path starts with "~/" or has a second "/", or is
// "/" and one word that no type of file begins with ("/usr": the folders of the root). Pure
// functions; the folder is read by the source.

import {parseTypeQuery} from './type-filter.js';

// A longer text is not a path anyone types.
const MAX_PATH = 4096;

/**
 * The folder to look in and the beginning of the name, or null when the text is not a path.
 *
 * @param {string} query - the text of the field
 * @param {string} home - the home folder, for "~"
 * @returns {{dir: string, prefix: string, typedDir: string} | null} dir: the folder, as a full path
 *   ending with "/"; typedDir: the same as typed ("~/Documents/"), for the completion
 */
export function parseTypedPath(query, home) {
    if (typeof query !== 'string' || typeof home !== 'string' || !home.startsWith('/'))
        return null;
    const typed = query.trimStart();
    if (typed.length > MAX_PATH || /[\0\n]/.test(typed))
        return null;
    let full;
    if (typed === '~' || typed.startsWith('~/'))
        // (A home folder given with its own "/" is not doubled: "//" are made one below.)
        full = `${home}/${typed.slice(2)}`;
    else if (typed.startsWith('/') && typed.indexOf('/', 1) > 0)
        full = typed;
    // "/usr": one word after the slash, and not the beginning of a type of file ("/pd", "/doc").
    else if (/^\/[^\s/]+$/.test(typed) && parseTypeQuery(typed) === null)
        full = typed;
    else
        return null;
    const typedDir = typed === '~' ? '~/' : typed.slice(0, typed.lastIndexOf('/') + 1);
    const cut = full.lastIndexOf('/') + 1;
    return {dir: full.slice(0, cut).replace(/\/{2,}/g, '/'), prefix: full.slice(cut), typedDir};
}

/** Whether the text of the field is a path (see parseTypedPath). */
export function isTypedPath(query) {
    return parseTypedPath(query, '/') !== null;
}

/**
 * The entries of the folder that the beginning of the name means, in the order they are shown:
 * those that begin with it exactly as typed first, then folders, then by name. Hidden ones only
 * when the beginning is a dot.
 *
 * @param {Array<{name: string, folder: boolean, hidden?: boolean}>} entries
 * @param {string} prefix
 * @param {number} limit
 */
export function matchEntries(entries, prefix, limit) {
    if (!Array.isArray(entries) || typeof prefix !== 'string')
        return [];
    const wanted = prefix.toLowerCase();
    const showHidden = prefix.startsWith('.');
    const matching = entries.filter(entry =>
        typeof entry?.name === 'string' && entry.name !== '' &&
        (showHidden || !(entry.hidden || entry.name.startsWith('.'))) &&
        entry.name.toLowerCase().startsWith(wanted));
    const rank = entry => [entry.name.startsWith(prefix) ? 0 : 1, entry.folder ? 0 : 1];
    matching.sort((a, b) => {
        const [ra, rb] = [rank(a), rank(b)];
        return ra[0] - rb[0] || ra[1] - rb[1] || a.name.localeCompare(b.name);
    });
    return matching.slice(0, Math.max(0, limit));
}

/** What Tab puts in the field for an entry: the folder as typed, the name, and "/" for a folder. */
export function completionOf(typedDir, entry) {
    return `${typedDir}${entry.name}${entry.folder ? '/' : ''}`;
}

/**
 * The part of a completion shown in grey after the text typed: what Tab would add. Nothing when
 * the completion does not continue the text (any letter case).
 */
export function ghostSuffix(text, completion) {
    if (typeof text !== 'string' || typeof completion !== 'string' || completion.length <= text.length)
        return '';
    return completion.slice(0, text.length).toLowerCase() === text.toLowerCase() ? completion.slice(text.length) : '';
}
