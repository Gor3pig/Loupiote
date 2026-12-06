// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {TIER} from './matching.js';
import {fold, sanitizeLabel} from './text.js';

export const SCORING = {
    /** Below this text score a result is dropped. */
    MIN_TEXT: 0.15,
    /** Most a result can gain from frecency. */
    FRECENCY_MAX: 0.25,
    /** Frecency only counts for results that already match well enough. */
    FRECENCY_MIN_TEXT: 0.3,
    /** Most a result learned from the user's choices can gain, and never as far as the next kind of match. */
    LEARNED_MAX: 0.06,
};

// Where one kind of match ends and a better one begins (the tiers of matching.js, and the score a top
// hit asks for): a learned result is lifted among its equals, never past one of these.
const CATEGORY_FLOORS = [0.5, 0.55, 0.75, 0.8, 0.92, 1];

/**
 * What the user's choices add to a result whose text scores `text` and which already has `bonus` from its
 * frecency: LEARNED_MAX at most, and never enough to reach the next kind of match (so that it never passes a
 * result that matches better, which scores at least the floor of that kind).
 */
export function learnedBonus(text, bonus = 0) {
    const ceiling = CATEGORY_FLOORS.find(floor => floor > text);
    return ceiling === undefined ? 0 : Math.max(0, Math.min(SCORING.LEARNED_MAX, ceiling - text - bonus - 1e-6));
}

function normalizeFields(result) {
    const fields = result.matchFields?.length ? result.matchFields : [result.title];
    return fields.map(field => typeof field === 'string' ? {text: field, weight: 1} : {weight: 1, ...field});
}

/**
 * @typedef {object} Scored
 * @property {number} text - how well the text matches, 0..1
 * @property {number} bonus - what frecency added
 * @property {number} final - text + bonus
 * @property {Array<[number, number]>} ranges - parts of the title to highlight
 * @property {string | null} via - the keyword the result was found by, when that is all it matched (a field marked `kind: 'keyword'`), else null
 */

/**
 * Scores one result against the query.
 *
 * The best-matching of the result's `matchFields` counts (the title, shown to the
 * user, and keywords and the like, weighted).
 * A result that comes with its own `providerScore` (a file found by full-text
 * search) mixes it with the name match. Frecency lifts good matches only: a
 * result used a lot but barely matching never beats a good match.
 *
 * @param {string | null} [learnedKey] - the result the user's choices put first for this search, when the
 *   option is on: it gains a little among results that match equally well (see learnedBonus)
 * @returns {Scored | null} null when the result does not match enough
 */
export function scoreResult(result, matcher, frecency, now, learnedKey = null) {
    if (matcher.isEmpty)
        return null;

    let best = null;
    normalizeFields(result).forEach(field => {
        const found = matcher.matchFolded(field.folded ?? fold(field.text));
        if (!found)
            return;
        // A keyword counts when what was typed starts one of its words: letters found here and there in
        // it ("fire" in "time zone") would show a keyword that has nothing to do with the search.
        if (field.kind === 'keyword' && found.score < TIER.WORD_PREFIX)
            return;
        const score = found.score * field.weight;
        if (!best || score > best.score)
            best = {score, ranges: found.ranges, text: field.text, kind: field.kind};
    });

    let text;
    if (typeof result.providerScore === 'number') {
        const provided = Math.min(1, Math.max(0, result.providerScore));
        text = 0.5 * provided + 0.5 * (best ? best.score : 0);
    } else if (best) {
        text = best.score;
    } else {
        return null;
    }
    if (text < SCORING.MIN_TEXT)
        return null;

    let bonus = 0;
    if (text >= SCORING.FRECENCY_MIN_TEXT && frecency && result.frecencyKey)
        bonus = SCORING.FRECENCY_MAX * frecency.score(result.frecencyKey, now);
    // A result learned from the user's choices, never one that does something drastic.
    if (learnedKey !== null && text >= SCORING.FRECENCY_MIN_TEXT && result.frecencyKey === learnedKey && result.explicitSelectionOnly !== true)
        bonus += learnedBonus(text, bonus);

    return {
        text,
        bonus,
        final: text + bonus,
        // Ranges are positions in the field that matched: they only make sense for
        // the title, so they are kept only when that field IS the title.
        ranges: best && best.text === result.title ? best.ranges : [],
        // A result found by a keyword nothing on the row shows would look unrelated to what was typed.
        via: best && best.kind === 'keyword' && best.text !== result.title ? best.text : null,
    };
}

/** Score of a result shown for an empty query: only frecency ranks it. */
export function scoreForEmptyQuery(result, frecency, now) {
    const f = frecency && result.frecencyKey ? frecency.score(result.frecencyKey, now) : 0;
    return {text: 0, bonus: f, final: f, ranges: [], via: null};
}

// A text without case, accents, spaces or punctuation: "Wi-Fi" and "wifi" are the same.
const bare = text => fold(text).replace(/[^\p{L}\p{N}]/gu, '');

/**
 * The result as it is shown when it was found by one of its keywords: the keyword leads its subtitle
 * ("Keyword: world clock · Clocks"), so that it is clear why it is there. The keyword comes from a
 * file of an application: it is made safe to show first.
 *
 * @param {object} result
 * @param {string} keyword
 * @param {(text: string) => string} gettext
 */
export function withKeyword(result, keyword, gettext) {
    const word = sanitizeLabel(keyword).toLowerCase();
    if (word === '' || bare(word) === bare(result.title ?? ''))
        return result;
    const found = gettext('Keyword: {word}').replace('{word}', () => word);
    return {...result, subtitle: result.subtitle ? `${found} · ${result.subtitle}` : found};
}
