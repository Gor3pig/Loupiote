// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Emoji and symbols after ":" (":coeur"): found in the table that comes with Loupiote, read once, at
// the first search for them, without blocking. Enter copies the character.

import Gio from 'gi://Gio';

import {emojiResults, emojiTable, emojiTerm, findEmoji, isEmojiQuery} from '../core/emoji.js';
import {Provider} from '../core/provider.js';

// The table is not much larger than this; a file far larger is not it.
const MAX_TABLE_BYTES = 2 * 1024 * 1024;

/** The table that comes with Loupiote (data/emoji.json), read without blocking. */
export function readEmojiTable(cancellable = null) {
    const file = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().get_child('data').get_child('emoji.json');
    return new Promise((resolve, reject) => {
        file.load_contents_async(cancellable, (source, result) => {
            try {
                const bytes = source.load_contents_finish(result)[1];
                if (bytes.length > MAX_TABLE_BYTES)
                    throw new Error('the table of emoji is far too large');
                resolve(JSON.parse(new TextDecoder().decode(bytes)));
            } catch (error) {
                reject(error);
            }
        });
    });
}

/** "fr" when the session is in French, else "en": the language the names are shown in. */
function sessionLanguage() {
    const locale = new Intl.DateTimeFormat().resolvedOptions().locale ?? 'en';
    return locale.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export class EmojiProvider extends Provider {
    #copyText;
    #read;
    #language;
    #gettext = text => text;
    #log = null;
    #table = null;
    #loading = null;
    #lifetime = new Gio.Cancellable();

    /**
     * @param {object} options
     * @param {(text: string) => void} options.copyText - puts a text on the clipboard
     * @param {(cancellable: Gio.Cancellable) => Promise<unknown>} [options.readTable] - for tests
     * @param {'fr' | 'en'} [options.language] - the language of the names shown (default: the session's)
     */
    constructor({copyText, readTable = readEmojiTable, language = sessionLanguage()}) {
        super();
        this.#copyText = copyText;
        this.#read = readTable;
        this.#language = language === 'fr' ? 'fr' : 'en';
    }

    get id() {
        return 'emoji';
    }

    claimsQuery(text) {
        return isEmojiQuery(text);
    }

    get name() {
        const _ = this.#gettext;
        return _('Emoji');
    }

    // First when asked for (":"), and never the top hit: they keep their grid.
    get priority() {
        return 2;
    }

    get topHitEligible() {
        return false;
    }

    // Three rows of the grid.
    get maxResults() {
        return 18;
    }

    // The first search reads the table: a moment longer, once.
    get timeoutMs() {
        return 1000;
    }

    async init({gettext, log}) {
        this.#gettext = gettext ?? (text => text);
        this.#log = log ?? null;
    }

    destroy() {
        this.#lifetime.cancel();
        this.#table = null;
    }

    // The table, read once; a failure is said once and leaves the emoji out.
    #tableOf() {
        this.#loading ??= this.#read(this.#lifetime).then(rows => {
            this.#table = emojiTable(rows);
            this.#log?.debug(`emoji table read: ${this.#table.length} characters`);
            return this.#table;
        }, error => {
            // Turned off while it was being read: nothing went wrong.
            if (!error?.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                this.#log?.warn(`the table of emoji could not be read: ${error.message}`);
            this.#table = [];
            return this.#table;
        });
        return this.#loading;
    }

    async search(query, {limit, chosen = false}) {
        const term = emojiTerm(query, chosen);
        if (term === null)
            return [];
        const table = this.#table ?? await this.#tableOf();
        return emojiResults(findEmoji(table, term, limit), query, this.#language, this.#gettext);
    }

    async activate(result) {
        if (typeof result.data?.copy !== 'string' || result.data.copy === '')
            throw new Error('nothing to copy');
        this.#copyText(result.data.copy);
    }
}
