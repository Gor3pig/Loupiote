// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// The pure side of the files provider: what the user typed becomes a safe
// full-text query, and what the index returns becomes results. Nothing here
// touches the index, so it is all tested without it.

import {fileInfoParts} from '../core/file-info.js';
import {fold} from '../core/text.js';

const MAX_WORDS = 5;
const MIN_WORD_LENGTH = 2;

/**
 * Turns what the user typed into a full-text query: every word becomes a
 * prefix ("annual rep" gives "annual* rep*"). Only letters and digits survive,
 * so query operators, quotes and wildcards typed by the user are never passed
 * on. The result is handed to the index as a bound value, never inserted in
 * the SPARQL text.
 *
 * @param {string} raw
 * @returns {string | null} null when there is nothing worth searching for
 */
export function buildFtsTerms(raw) {
    const words = (raw.match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, MAX_WORDS);
    if (words.length === 0 || Math.max(...words.map(word => word.length)) < MIN_WORD_LENGTH)
        return null;
    return words.map(word => `${word}*`).join(' ');
}

const MAX_PHRASES = 2;
const MAX_EXCLUDED = 4;

// "a phrase" (closed or not, as typed so far), -"a phrase", or -word at the start of a word.
const SYNTAX = /(^|\s)-"([^"]*)("?)|"([^"]*)("?)|(^|\s)-([\p{L}\p{N}]+)/gu;

const wordsOf = text => text.match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * What the user typed, read for the two forms that go further than words: a phrase between quotes
 * ("annual report": the words together, in this order) and an exclusion (-draft or -"first draft":
 * not the files whose name has this). What is left is read as before, by buildFtsTerms.
 *
 * Only letters and digits ever reach the index, as with buildFtsTerms. The index takes a phrase
 * after the words but not before them ("a b" word* is a syntax error there), so the phrases come
 * last; and it knows no exclusion, so `exclude` is applied by the caller to the rows it gets.
 * A phrase still being typed (no closing quote yet) matches its last word as a prefix.
 *
 * @param {string} raw
 * @returns {{terms: string | null, exclude: string[]}} terms: null when there is nothing worth searching
 *   for (a search of exclusions alone is none); exclude: folded words or phrases, one space between words
 */
export function parseFileSearch(raw) {
    const phrases = [];
    const exclude = [];
    const rest = raw.replace(SYNTAX, (_match, lead1, excluded, _closed1, phrase, closed, lead2, word) => {
        if (word !== undefined) {
            const kept = fold(word);
            if (exclude.length < MAX_EXCLUDED && !exclude.includes(kept))
                exclude.push(kept);
            return lead2;
        }
        const quoted = excluded ?? phrase;
        const words = wordsOf(quoted).slice(0, MAX_WORDS);
        if (words.length === 0)
            return lead1 ?? ' ';
        if (excluded !== undefined) {
            const kept = fold(words.join(' '));
            if (exclude.length < MAX_EXCLUDED && !exclude.includes(kept))
                exclude.push(kept);
        } else if (phrases.length < MAX_PHRASES && words.join('').length >= MIN_WORD_LENGTH) {
            const last = words.length - 1;
            const text = words.map((piece, index) => index === last && closed === '' ? `${piece}*` : piece).join(' ');
            phrases.push(`"${text}"`);
        }
        return lead1 ?? ' ';
    });
    const plain = buildFtsTerms(rest);
    const parts = [...(plain ? [plain] : []), ...phrases];
    return {terms: parts.length ? parts.join(' ') : null, exclude};
}

/**
 * Whether a name, or a passage, has one of the excluded words or phrases (see parseFileSearch):
 * the words are looked for in it however it is written (case, accents, punctuation).
 */
export function hasExcluded(text, exclude) {
    if (!exclude || exclude.length === 0 || typeof text !== 'string')
        return false;
    const flat = ` ${wordsOf(fold(text)).join(' ')} `;
    return exclude.some(item => flat.includes(item.includes(' ') ? ` ${item} ` : item));
}

// What the index puts around the words found in a passage of a document (see CONTENT_QUERY in
// files.js): two control characters no document text keeps.
export const SNIPPET_START = '\u0002';
export const SNIPPET_END = '\u0003';
// A passage longer than this is cut: it is shown on one line under the name.
const MAX_SNIPPET = 110;

/**
 * A passage of a document as the index gives it, the words found between markers: its text on one
 * line (spaces and line breaks made one space, control characters left out), and where the words
 * found are in it, as [start, end] ranges.
 *
 * @param {string | null} raw
 * @returns {{text: string, ranges: Array<[number, number]>} | null}
 */
export function parseSnippet(raw) {
    if (typeof raw !== 'string')
        return null;
    let text = '';
    const ranges = [];
    let start = null;
    let space = false;
    for (const char of raw) {
        if (char === SNIPPET_START) {
            // (A space still to come before the word is not part of it.)
            start = text.length + (space ? 1 : 0);
        } else if (char === SNIPPET_END) {
            if (start !== null && text.length > start)
                ranges.push([start, text.length]);
            start = null;
        } else if (/[\u0080-\u0084\u0086-\u009f\u00ad]/u.test(char)) {
            // Left out with nothing in their place, as the labels shown leave them out (see
            // sanitizeLabel): a soft hyphen is in the middle of a word ("fac-ture"), and the ranges
            // found must stay on the words once the passage is shown.
        // eslint-disable-next-line no-control-regex -- control characters are what is left out
        } else if (/\s/u.test(char) || /[\u0000-\u001f\u007f\u0085\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(char)) {
            space = text.length > 0;
        } else {
            if (space)
                text += ' ';
            space = false;
            text += char;
        }
        if (text.length >= MAX_SNIPPET)
            break;
    }
    if (text === '')
        return null;
    const cut = text.length >= MAX_SNIPPET;
    const kept = ranges.map(([from, to]) => [from, Math.min(to, text.length)]).filter(([from, to]) => to > from);
    return {text: cut ? `${text}…` : text, ranges: kept};
}

/**
 * Whether an address is a plain local file or folder: "file:///" and a path, nothing else. A
 * host ("file://server/share"), another scheme, or an address with a query or fragment is not,
 * so nothing but a path on this machine is ever handed to the system to open.
 */
export function isLocalFileUri(uri) {
    // eslint-disable-next-line no-control-regex -- control characters are what is looked for
    return typeof uri === 'string' && /^file:\/\/\/[^?#]*$/.test(uri) && !/[\u0000-\u001f\u007f]/.test(uri);
}

/** "file:///home/me/Documents/a%20b.odt" -> "/home/me/Documents/a b.odt". */
export function pathOfUrl(url) {
    try {
        return decodeURIComponent(url.replace(/^file:\/\//, ''));
    } catch {
        return url.replace(/^file:\/\//, '');
    }
}

/** The folder of a file, with the home directory shown as "~". */
export function displayFolder(url, home) {
    const path = pathOfUrl(url);
    const folder = path.slice(0, Math.max(0, path.lastIndexOf('/'))) || '/';
    if (home && (folder === home || folder.startsWith(`${home}/`)))
        return `~${folder.slice(home.length)}`;
    return folder;
}

/** URL of the folder that contains a file. */
export function parentUrl(url) {
    return url.slice(0, Math.max('file://'.length, url.lastIndexOf('/')));
}

/**
 * Folders and files left out of the results.
 *
 * A rule with a "/" is a path (a leading "~" is the home directory) and covers
 * everything below it; a rule without one is a name that excludes any folder
 * or file called so, wherever it is. Hidden files and folders (names starting
 * with a dot) are always left out.
 *
 * @param {string} url
 * @param {string[]} rules
 * @param {string} home
 */
export function isExcluded(url, rules, home) {
    const path = pathOfUrl(url);
    const segments = path.split('/').filter(segment => segment !== '');
    if (segments.some(segment => segment.startsWith('.')))
        return true;
    for (const rule of rules) {
        if (!rule)
            continue;
        if (rule.includes('/')) {
            const prefix = (rule.startsWith('~') ? home + rule.slice(1) : rule).replace(/\/+$/, '');
            if (path === prefix || path.startsWith(`${prefix}/`))
                return true;
        } else if (segments.includes(rule)) {
            return true;
        }
    }
    return false;
}

/** File types left out, written as extensions: ".tmp", "*.o" or "log". */
export function isExcludedType(name, types) {
    const lower = name.toLowerCase();
    return types.some(type => {
        const extension = type.toLowerCase().replace(/^\*?\.?/, '');
        return extension !== '' && lower.endsWith(`.${extension}`);
    });
}

/**
 * @typedef {object} FileRow
 * @property {string} url
 * @property {string} name
 * @property {string} [modified] - ISO date
 * @property {number | null} [size] - bytes, when the index knows them
 * @property {number} rank - full-text relevance, any positive number
 */

/**
 * Builds results from index rows. The relevance is rescaled to 0..1 against the
 * best row, so it can be mixed with the name match.
 *
 * @param {FileRow[]} rows
 * @param {object} options
 * @param {string} options.home
 * @param {string[]} [options.excludedFolders]
 * @param {string[]} [options.excludedTypes]
 * @param {string[]} [options.exclude] - words or phrases the user left out (-word), see parseFileSearch
 * @param {(name: string) => unknown} [options.iconFor]
 * @param {string} [options.source] - the source's id, for what it remembers of a result
 * @param {{now: number, zone: string, locale: string, gettext: (text: string) => string} | null} [options.info] - when set, the date and
 *   size are said after the folder
 * @returns {import('../core/provider.js').Result[]}
 */
export function rowsToResults(rows, {home, excludedFolders = [], excludedTypes = [], exclude = [], iconFor = () => undefined, source = 'files', answers = null, info = null}) {
    const kept = rows.filter(row =>
        row.url && row.name &&
        !isExcluded(row.url, excludedFolders, home) &&
        !isExcludedType(row.name, excludedTypes) &&
        !hasExcluded(row.name, exclude) &&
        !hasExcluded(parseSnippet(row.snippet)?.text, exclude));
    const best = Math.max(0, ...kept.map(row => row.rank));
    const seen = new Set();
    const results = [];
    for (const row of kept) {
        if (seen.has(row.url))
            continue;
        seen.add(row.url);
        const folder = row.folder === true;
        // Found in its content: the passage is shown under the name, the words found marked.
        const passage = row.snippet === undefined ? null : parseSnippet(row.snippet);
        // A file: its folder, when it changed, its size. Its passage, when found by its content, speaks for itself.
        const column = !passage && info ? fileInfoParts({modified: row.modified, size: row.size, folder}, info) : [];
        const extra = column.length ? column.join(' · ') : null;
        results.push({
            id: row.url,
            title: row.name,
            subtitle: passage ? passage.text : extra ? `${displayFolder(row.url, home)} · ${extra}` : displayFolder(row.url, home),
            // The menu of the file says where it is, without the date and the size of the line.
            ...extra ? {menuSubtitle: displayFolder(row.url, home), subtitleTail: extra, subtitleColumn: column} : {},
            // A folder alone on the line (no date, no size): it may be shortened too, and told whole in the tip.
            ...!passage && !extra && info ? {subtitlePath: displayFolder(row.url, home)} : {},
            ...passage ? {subtitleRanges: passage.ranges} : {},
            // The text typed answers itself: what the content gave is not in the name.
            ...typeof answers === 'string' ? {matchFields: [answers]} : {},
            icon: folder ? FOLDER_ICON : iconFor(row.name),
            providerScore: best > 0 ? row.rank / best : 1,
            frecencyKey: `${source === 'content' ? 'files' : source}:${row.url}`,
            dedupeKey: row.url,
            data: {url: row.url, parentUrl: parentUrl(row.url), folder},
            // A local file can be shown in GNOME's previewer; a folder is opened instead.
            previewable: !folder && isLocalFileUri(row.url),
        });
    }
    return results;
}

// The theme's icon for a folder, as Files shows it.
export const FOLDER_ICON = 'folder';

/** The last part of a path or an address, decoded: "file:///a/b%20c.odt" -> "b c.odt". */
export function baseName(url) {
    const path = pathOfUrl(url).replace(/\/+$/, '');
    return path.slice(path.lastIndexOf('/') + 1);
}

/**
 * The actions offered for a file or a folder, besides "Open" (which every result has). Only a local
 * one has any: nothing else can be copied as a path or handed to an application. A folder is not
 * previewed (it is opened), and is shown in the folder that holds it.
 *
 * Copying the file itself (Ctrl+C) puts it on the clipboard for Files to paste; a terminal is offered
 * only when one is installed.
 *
 * @param {string} url
 * @param {(text: string) => string} gettext
 * @param {{folder?: boolean, terminal?: string | null, properties?: boolean}} [options] - terminal: the name of the terminal to
 *   offer, or null for none; properties: whether a file manager can show the properties window
 */
export function fileActionList(url, gettext, {folder = false, terminal = null, properties = false} = {}) {
    if (!isLocalFileUri(url))
        return [];
    const _ = gettext;
    const hasTerminal = typeof terminal === 'string' && terminal !== '';
    // Three families, as in Files: open it, find where it is, copy it.
    const openWith = {id: 'open-with', label: _('Open With…'), group: 'open'};
    const copyPath = {id: 'copy-path', label: _('Copy Path'), copy: pathOfUrl(url), confirmation: _('Path copied'), group: 'copy'};
    const copyName = {id: 'copy-name', label: _('Copy Name'), copy: baseName(url), confirmation: _('Name copied'), group: 'copy'};
    // Alt+Enter, as in Files.
    const showProperties = properties ? [{id: 'properties', label: _('Properties'), hint: _('Alt+Enter'), group: 'place'}] : [];
    if (folder) {
        return [
            openWith,
            {id: 'open-folder', label: _('Show in Parent Folder'), hint: _('Ctrl+Enter'), group: 'place'},
            ...showProperties,
            ...hasTerminal ? [{id: 'terminal', label: _('Open in %s').replace('%s', () => terminal), group: 'place'}] : [],
            {id: 'copy-file', label: _('Copy Folder'), hint: _('Ctrl+C'), confirmation: _('Folder copied'), group: 'copy'},
            copyPath, copyName,
        ];
    }
    return [
        openWith,
        // Ctrl+Y always previews; Space only once a result was chosen with the arrows.
        {id: 'preview', label: _('Preview'), hint: _('Ctrl+Y'), group: 'open'},
        {id: 'open-folder', label: _('Show in Folder'), hint: _('Ctrl+Enter'), group: 'place'},
        ...showProperties,
        ...hasTerminal ? [{id: 'terminal', label: _('Open Its Folder in %s').replace('%s', () => terminal), group: 'place'}] : [],
        {id: 'copy-file', label: _('Copy File'), hint: _('Ctrl+C'), confirmation: _('File copied'), group: 'copy'},
        copyPath, copyName,
    ];
}
