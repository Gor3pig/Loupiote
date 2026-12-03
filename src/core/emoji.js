// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Emoji and symbols found by their name after ":" (":coeur", ":arrow", ":euro"), in French and in
// English whatever the language of the session; the name shown is the session's. The table comes
// from the Unicode CLDR annotations (src/data/emoji.json, see tests/tools/make-emoji.js). Pure.

import {fold} from './text.js';

export const EMOJI_PREFIX = 'emoji:';
// A longer search after ":" is not a name.
const MAX_TERM = 40;
// The columns of the grid the emoji are shown in.
export const GRID_COLUMNS = 6;

// What ":" alone shows: the emoji most often reached for, until the user's own come first.
// How much nearer a favourite counts: enough to pass a name that only begins as typed.
const FAVOURITE_BONUS = 0.15;
// ... and only one that answers well already (a word of it is the one typed), not from afar
// ("heart" in the winking face's "heartbreaker").
const FAVOURITE_MIN = 0.8;
const FAVOURITES = Object.freeze(['😀', '😂', '😊', '😉', '😍', '🤔', '👍', '👏', '🙏', '🎉', '❤️', '🔥', '✅', '⭐', '😢', '😅', '🙂', '👀']);

/**
 * What a text asks of the emoji: the name after ":" (possibly empty), or null when it is not
 * about them. When the emoji were chosen as the only source, any text is a name.
 *
 * @param {string} query
 * @param {boolean} [chosen] - the search is restricted to the emoji
 * @returns {string | null}
 */
export function emojiTerm(query, chosen = false) {
    if (typeof query !== 'string')
        return null;
    const text = query.trim();
    if (text.startsWith(':'))
        return text.slice(1).trim().slice(0, MAX_TERM);
    return chosen ? text.slice(0, MAX_TERM) : null;
}

/** Whether a text is a search for emoji (it starts with ":"). */
export function isEmojiQuery(query) {
    return typeof query === 'string' && query.trimStart().startsWith(':');
}

/**
 * The table as read from its file, kept only where it is sound: [character, French name, English
 * name, French words, English words], the words joined by "|". Folded once, for the search.
 *
 * @param {unknown} rows
 */
export function emojiTable(rows) {
    if (!Array.isArray(rows))
        return [];
    const table = [];
    for (const row of rows) {
        if (!Array.isArray(row) || row.length !== 5 || row.some(cell => typeof cell !== 'string') || row[0] === '' || row[1] === '' || row[2] === '')
            continue;
        const [char, fr, en, frWords, enWords] = row;
        table.push({
            char,
            names: {fr, en},
            folded: {
                names: [fold(fr), fold(en)],
                words: [...frWords.split('|'), ...enWords.split('|')].filter(word => word !== '').map(fold),
            },
        });
    }
    return table;
}

// How well a name or a word answers the term: the whole of it, its beginning, the beginning of one
// of its words. 0 when not at all.
function closeness(text, term) {
    if (text === term)
        return 1;
    if (text.startsWith(term))
        return 0.9;
    return text.split(/[\s:,’'-]+/).some(word => word.startsWith(term)) ? 0.75 : 0;
}

/**
 * The emoji a name means, the closest first (the table's order among equals).
 *
 * @param {ReturnType<typeof emojiTable>} table
 * @param {string} term - what follows ":"
 * @param {number} limit
 * @returns {Array<{entry: object, score: number}>}
 */
export function findEmoji(table, term, limit) {
    if (!Array.isArray(table) || typeof term !== 'string')
        return [];
    const wanted = fold(term.trim());
    if (wanted === '') {
        const favourites = FAVOURITES.map(char => table.find(entry => entry.char === char)).filter(Boolean);
        return favourites.slice(0, limit).map(entry => ({entry, score: 0.5}));
    }
    const found = [];
    for (const entry of table) {
        // A name counts fully, a word a little less.
        const score = Math.max(
            ...entry.folded.names.map(name => closeness(name, wanted)),
            ...entry.folded.words.map(word => closeness(word, wanted) * 0.8));
        // The ones most often reached for come first among close ones: the red heart before the
        // blue one, and before the heart suit whose English name begins with "heart".
        if (score > 0)
            found.push({entry, score: score + (score >= FAVOURITE_MIN && FAVOURITES.includes(entry.char) ? FAVOURITE_BONUS : 0)});
    }
    // Array.prototype.sort is stable: equals keep the table's order.
    found.sort((a, b) => b.score - a.score);
    return found.slice(0, Math.max(0, limit));
}

/**
 * Results for the emoji found: the character shown big, its name in the session's language.
 *
 * @param {ReturnType<typeof findEmoji>} found
 * @param {string} query - the whole text typed, which the results answer as a whole
 * @param {'fr' | 'en'} language
 * @param {(text: string) => string} gettext
 */
export function emojiResults(found, query, language, gettext) {
    const _ = gettext;
    return found.map(({entry, score}) => ({
        id: `${EMOJI_PREFIX}${entry.char}`,
        title: language === 'fr' ? entry.names.fr : entry.names.en,
        glyph: entry.char,
        // The text typed answers itself: every emoji found scores as a full match, then by how
        // well its name fits.
        matchFields: [query],
        providerScore: score,
        frecencyKey: `${EMOJI_PREFIX}${entry.char}`,
        activationConfirmation: _('Copied'),
        data: {copy: entry.char},
    }));
}

/**
 * Where the arrows go in a grid of results (the emoji): left and right along it, up and down by a
 * row; past its first or last row, to what comes before or after it. Null when the chosen result is
 * not in a grid (the arrows then go through the list as usual).
 *
 * @param {Array<{key: string, providerId: string, result: {glyph?: string}}>} items - in their order on screen
 * @param {string | null} key - the chosen one
 * @param {'left' | 'right' | 'up' | 'down'} direction
 * @param {number} [columns]
 * @returns {string | null}
 */
export function gridMove(items, key, direction, columns = GRID_COLUMNS) {
    if (!Array.isArray(items))
        return null;
    const index = items.findIndex(item => item.key === key);
    const inGrid = (item, of) => typeof item?.result?.glyph === 'string' && item.providerId === of.providerId;
    if (index < 0 || typeof items[index].result?.glyph !== 'string')
        return null;
    const here = items[index];
    let start = index;
    while (start > 0 && inGrid(items[start - 1], here))
        start--;
    let end = index;
    while (end < items.length - 1 && inGrid(items[end + 1], here))
        end++;
    const position = index - start;
    if (direction === 'left')
        return items[Math.max(start, index - 1)].key;
    if (direction === 'right')
        return items[Math.min(end, index + 1)].key;
    if (direction === 'up') {
        if (position >= columns)
            return items[index - columns].key;
        return items[start > 0 ? start - 1 : index].key;
    }
    if (direction === 'down') {
        if (index + columns <= end)
            return items[index + columns].key;
        // In the last row: past the grid. Above it, with nothing right below: the last one.
        const lastRow = Math.floor((end - start) / columns);
        if (Math.floor(position / columns) < lastRow)
            return items[end].key;
        return items[end < items.length - 1 ? end + 1 : index].key;
    }
    return null;
}
