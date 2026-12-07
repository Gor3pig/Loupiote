// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * The contract every result source follows. The core only knows this interface:
 * a calculator, a web search or a bridge to GNOME search providers is added as
 * one more class, without touching the core, the ranking or the window.
 *
 * @typedef {object} Result
 * @property {string} id - unique within the provider
 * @property {string} title - shown to the user, and the first thing matched
 * @property {string} [subtitle]
 * @property {string} [menuSubtitle] - what the menu of actions says under the title, when it is not the subtitle
 * @property {unknown} [icon] - a Gio.Icon or an icon name
 * @property {Array<string | {text: string, weight?: number, folded?: string}>} [matchFields]
 *   extra texts to match (keywords...); the title is used when absent
 * @property {number} [providerScore] - 0..1, when the provider already ranks its results
 * @property {string} [frecencyKey] - stable key to remember how often it is used
 * @property {string} [dedupeKey] - same value across providers means the same thing
 * @property {unknown} [data] - opaque, handed back to activate()
 * @property {string} [badge] - a short word shown at the end of the row ("Running")
 * @property {string} [glyph] - a character shown big instead of an icon (the emoji, shown in a grid)
 * @property {boolean} [highlight] - false: no letter of the title is marked as matching
 * @property {Array<[number, number]>} [subtitleRanges] - the parts of the subtitle to mark (a passage found)
 * @property {string} [subtitleTail] - the end of the subtitle that is never shortened ("yesterday · 184 kB")
 * @property {string[]} [subtitleColumn] - the same, in parts aligned in a column
 * @property {string} [subtitlePath] - a folder alone on the line, shortened when long and told whole in a tip
 * @property {string} [thumbnailUrl] - a file whose thumbnail may replace the icon (when the option is on)
 * @property {boolean} [previewable] - a local file GNOME's previewer can show (Space)
 * @property {boolean} [noOpenAction] - nothing to open: the menu holds only the source's own actions
 * @property {string} [completesTo] - Enter puts this text in the field instead of running the result
 * @property {string} [tabCompletesTo] - Tab puts this text in the field (its end is shown greyed)
 * @property {boolean} [closeBeforeActivate] - the window closes before the result runs
 * @property {boolean} [explicitSelectionOnly] - never chosen by itself as the first result
 *
 * @typedef {object} SearchOptions
 * @property {import('gi://Gio').Cancellable} cancellable - cancelled when the query changes
 * @property {number} limit - how many results are useful
 * @property {(results: Result[]) => void} emit - hand over results early, in batches
 */

/**
 * Besides the members below, a source may have, and the core asks for them only when they are there
 * (each may answer at once or with a promise):
 * - actions(result): Array<{id, label, hint?, group?, copy?, confirmation?}> - the menu of a result
 *   (right click, Menu key). "open" is the main action, kept first (left out with noOpenAction); an
 *   action with a copy text is copied by the core itself; the others reach activateAction(). A group
 *   is a short lowercase name ("open", "place", "copy", "app") that keeps related actions together.
 * - previewUri(result): string | null - the local file ("file:///...") GNOME's previewer shows for the
 *   result, checked by the source; anything else is ignored.
 * A source extends this class: the core reads its members without checking them one by one.
 */
export class Provider {
    /** Stable identifier: used in settings and in frecency keys. */
    get id() {
        throw new Error('Provider.id must be overridden');
    }

    /** Translated name of the section. */
    get name() {
        return this.id;
    }

    /**
     * Whether the source is offered as a category to restrict the search to (its chip). A source
     * that only follows another one (the paths typed, with the files) says no.
     */
    get isCategory() {
        return true;
    }
    /**
     * Whether the source reads what a search of files can say beyond words ("a phrase", -word, a
     * time: see file-syntax.js) and is given, to score its results, the words alone. Only the
     * sources of files say yes: the others are given the text as typed, whatever is in it.
     */
    get searchSyntax() {
        return false;
    }

    /** Lower comes first when sections are ordered. */
    get priority() {
        return 100;
    }

    /**
     * How much this provider's scores count against the others (1 = fully). A
     * provider whose matches are less likely to be what the user wants, such as
     * files next to applications, uses a value below 1.
     */
    get scoreWeight() {
        return 1;
    }

    /**
     * Whether a result of this provider can be promoted to "top hit". A source that wants its own
     * section kept (the calculator) says no.
     */
    get topHitEligible() {
        return true;
    }

    /**
     * Whether a text is one this source may answer. A source that says no is not run for it at all
     * (no wait, no late empty answer): the content of files for a text of fewer than three letters.
     */
    wants(_query) {
        return true;
    }

    /**
     * Whether a text is this source's alone: when a source claims it, it is the only one searched
     * (a path typed, "~/Doc", for the paths; ":coeur" for the emoji). Most sources claim nothing.
     */
    claimsQuery(_text) {
        return false;
    }
    /**
     * Whether the last answers of this source are kept a few minutes (see RecentAnswers), to be
     * shown at once when the same text is typed again: for a slow source (the file index).
     */
    get remembersAnswers() {
        return false;
    }

    /** Wait this long (ms) after the last keystroke before searching; 0 for cheap sources. */
    get debounceMs() {
        return 0;
    }

    /** The provider is given up on after this long (ms). It never breaks the others. */
    get timeoutMs() {
        return 500;
    }

    /** How many results are shown at most. */
    get maxResults() {
        return 8;
    }

    /** Called once when the provider is started. Open connections and build indexes here. */
    async init(_context) {}

    /** Release everything. Must be safe to call twice. */
    destroy() {}

    /**
     * Searches asynchronously. It must never block the main loop, and must stop
     * early when options.cancellable is cancelled.
     *
     * @param {string} _query
     * @param {SearchOptions} _options
     * @returns {Promise<Result[]>}
     */
    async search(_query, _options) {
        return [];
    }

    /** Results to show when the query is empty (recent or frequent items). */
    async emptyQueryResults(_options) {
        return [];
    }

    /** Runs the result (opens the application, the file...). */
    async activate(_result, _options) {}

    /** Other things that can be done with a result, e.g. "open the parent folder". */
    secondaryActions(_result) {
        return [];
    }

    async activateAction(_result, _action) {}
}

const REQUIRED_STRINGS = ['id'];
const REQUIRED_FUNCTIONS = ['search', 'activate'];

/** Throws a readable error when something does not honour the contract. */
export function validateProvider(provider) {
    if (!provider || typeof provider !== 'object')
        throw new TypeError('a provider must be an object');
    for (const name of REQUIRED_STRINGS) {
        if (typeof provider[name] !== 'string' || provider[name] === '')
            throw new TypeError(`provider.${name} must be a non-empty string`);
    }
    for (const name of REQUIRED_FUNCTIONS) {
        if (typeof provider[name] !== 'function')
            throw new TypeError(`provider "${provider.id}" must implement ${name}()`);
    }
    for (const name of ['priority', 'scoreWeight', 'debounceMs', 'timeoutMs', 'maxResults']) {
        if (!Number.isFinite(provider[name]))
            throw new TypeError(`provider "${provider.id}": ${name} must be a number`);
    }
}
