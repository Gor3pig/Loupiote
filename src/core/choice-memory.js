// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// What the user chose for a search they repeat (optional, off by default).
//
// A search (folded, at most 32 characters) remembers which results were chosen and how often. A result
// chosen twice for the same search is "learned": it is then put first among the results that match
// equally well (see scoring.js). Nothing here adds or hides a result. The class is pure data: the file
// is read and written by the caller, with serialize() and ChoiceMemory.from().

import {fold} from './text.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** The longest search that is kept: a longer one is a sentence, not a habit. */
export const MAX_QUERY_LENGTH = 32;
/** How many searches are kept: the least recently used go first. */
export const MAX_QUERIES = 200;
/** A search not repeated for this long is forgotten. */
export const FORGET_AFTER_DAYS = 90;
/** How many times a result must be chosen for a search before it is learned. */
export const LEARN_AFTER = 2;
/** How many different results a search remembers. */
const MAX_KEYS_PER_QUERY = 5;

/** The form a search is kept in: folded, one space between words; null when it is empty or too long. */
export function choiceQuery(query) {
    if (typeof query !== 'string')
        return null;
    const folded = fold(query).trim().replace(/\s+/g, ' ');
    return folded !== '' && folded.length <= MAX_QUERY_LENGTH ? folded : null;
}

export class ChoiceMemory {
    /** @type {Map<string, {last: number, keys: Map<string, number>}>} */
    #entries = new Map();
    #dirty = false;

    /** Rebuilds from the output of serialize(); ignores anything malformed. */
    static from(data) {
        const memory = new ChoiceMemory();
        const entries = data && typeof data === 'object' ? data.entries : null;
        if (!entries || typeof entries !== 'object')
            return memory;
        for (const [query, entry] of Object.entries(entries)) {
            if (choiceQuery(query) !== query || !entry || typeof entry !== 'object' || !Number.isFinite(entry.last) || !entry.keys || typeof entry.keys !== 'object')
                continue;
            const keys = new Map(Object.entries(entry.keys)
                .filter(([key, count]) => typeof key === 'string' && key !== '' && Number.isInteger(count) && count > 0)
                .sort((a, b) => b[1] - a[1]).slice(0, MAX_KEYS_PER_QUERY));
            if (keys.size > 0)
                memory.#entries.set(query, {last: entry.last, keys});
        }
        return memory;
    }

    get size() {
        return this.#entries.size;
    }

    /** True when something changed since the last markSaved(). */
    get dirty() {
        return this.#dirty;
    }

    markSaved() {
        this.#dirty = false;
    }

    /** Records that a result was chosen for a search, at the given time (ms since the epoch). */
    record(query, key, now) {
        const folded = choiceQuery(query);
        if (folded === null || typeof key !== 'string' || key === '')
            return;
        const entry = this.#entries.get(folded) ?? {last: now, keys: new Map()};
        entry.keys.set(key, (entry.keys.get(key) ?? 0) + 1);
        entry.last = now;
        // Few results are kept per search: the least chosen go.
        if (entry.keys.size > MAX_KEYS_PER_QUERY) {
            const [weakest] = [...entry.keys].filter(([other]) => other !== key).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))[0];
            entry.keys.delete(weakest);
        }
        this.#entries.set(folded, entry);
        this.#dirty = true;
        this.#prune(now);
    }

    /**
     * The result learned for a search: the one chosen most, if it was chosen at least LEARN_AFTER times
     * (on a tie, the one asked for first); null when none is, or the search was not repeated for long.
     */
    learned(query, now) {
        const folded = choiceQuery(query);
        const entry = folded === null ? null : this.#entries.get(folded);
        if (!entry || now - entry.last > FORGET_AFTER_DAYS * DAY_MS)
            return null;
        let best = null;
        for (const [key, count] of entry.keys) {
            if (count >= LEARN_AFTER && (best === null || count > best.count))
                best = {key, count};
        }
        return best?.key ?? null;
    }

    clear() {
        if (this.#entries.size > 0)
            this.#dirty = true;
        this.#entries.clear();
    }

    serialize() {
        return {
            version: 1,
            entries: Object.fromEntries([...this.#entries].map(([query, entry]) => [query, {last: entry.last, keys: Object.fromEntries(entry.keys)}])),
        };
    }

    // Keeps the file small: forgets what was not repeated for long, then the least recently used searches beyond the cap.
    #prune(now) {
        const limit = now - FORGET_AFTER_DAYS * DAY_MS;
        for (const [query, entry] of this.#entries) {
            if (entry.last < limit)
                this.#entries.delete(query);
        }
        if (this.#entries.size <= MAX_QUERIES)
            return;
        const byLastUse = [...this.#entries].sort((a, b) => a[1].last - b[1].last);
        for (const [query] of byLastUse.slice(0, this.#entries.size - MAX_QUERIES))
            this.#entries.delete(query);
    }
}
