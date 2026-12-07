// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// How many answers are kept, and for how long: enough for the words typed again within a few
// minutes, letter by letter (each letter is a search of its own).
const KEPT = 60;
const FRESH_MS = 5 * 60 * 1000;

/**
 * The last answers of the slow sources (the file index), by what was asked, kept in memory
 * only: a word typed again shows them at once, while the source is asked again anyway and its
 * new answer takes their place. Forgotten when the session locks, when a setting changes, and
 * after FRESH_MS.
 */
export class RecentAnswers {
    #answers = new Map();
    #now;

    /** @param {{now: () => number}} options - the time in milliseconds */
    constructor({now}) {
        this.#now = now;
    }

    /** The answer kept for this key, or null when there is none still fresh. */
    get(key) {
        const kept = this.#answers.get(key);
        if (!kept)
            return null;
        if (this.#now() - kept.at > FRESH_MS) {
            this.#answers.delete(key);
            return null;
        }
        return kept.results;
    }

    set(key, results) {
        // The newest last: the oldest goes first once there are too many.
        this.#answers.delete(key);
        this.#answers.set(key, {results, at: this.#now()});
        if (this.#answers.size > KEPT)
            this.#answers.delete(this.#answers.keys().next().value);
    }

    clear() {
        this.#answers.clear();
    }

    get size() {
        return this.#answers.size;
    }
}
