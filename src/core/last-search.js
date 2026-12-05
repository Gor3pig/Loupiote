// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// The search the user left by closing the window without choosing anything, kept for a moment so
// that opening it again brings it back (an option, off by default). Only in memory: never written
// anywhere, forgotten after a couple of minutes, when the session is locked, and when the option
// is turned off. A search about a person's health (see query-history.js) is never kept, and neither
// is one the history would refuse as not typed by a person.

import {MAX_QUERY_CHARS, isHealthQuery} from './query-history.js';
import {sanitizeLabel} from './text.js';

export const KEEP_MS = 2 * 60 * 1000;

export class LastSearch {
    #entry = null;

    /**
     * Keeps a search, replacing the one kept; what cannot be kept makes the memory empty.
     *
     * @param {{text: string, typeId: string | null}} search - the words in the field and the type of file chosen
     * @param {number} now - milliseconds
     * @returns {boolean} whether it was kept
     */
    remember(search, now) {
        this.#entry = null;
        const {text, typeId = null} = search ?? {};
        if (typeof text !== 'string' || text.length > MAX_QUERY_CHARS || !Number.isFinite(now))
            return false;
        const clean = sanitizeLabel(text);
        if (clean === '' || isHealthQuery(clean))
            return false;
        this.#entry = {text, typeId: typeof typeId === 'string' ? typeId : null, at: now};
        return true;
    }

    /**
     * The search kept, if it is not too old; null otherwise (and then it is forgotten).
     *
     * @param {number} now - milliseconds
     * @returns {{text: string, typeId: string | null} | null}
     */
    recall(now) {
        const entry = this.#entry;
        if (!entry)
            return null;
        if (!Number.isFinite(now) || now < entry.at || now - entry.at >= KEEP_MS) {
            this.#entry = null;
            return null;
        }
        return {text: entry.text, typeId: entry.typeId};
    }

    forget() {
        this.#entry = null;
    }

    get isEmpty() {
        return this.#entry === null;
    }
}
