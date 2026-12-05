// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// The help: "?" alone lists what can be typed. Enter on a line puts its example in the field and
// the window stays. Nothing is searched, nothing is kept.

import {asksForHelp, syntaxHelp} from '../core/syntax-help.js';
import {Provider} from '../core/provider.js';

export class HelpProvider extends Provider {
    #gettext = text => text;

    get id() {
        return 'help';
    }

    get name() {
        return this.#gettext('Help');
    }

    // First of all, never moved up to "top hit", no chip: it shows only for its keyword.
    get priority() {
        return 1;
    }

    get topHitEligible() {
        return false;
    }

    get isCategory() {
        return false;
    }

    get maxResults() {
        return 10;
    }

    async init({gettext}) {
        this.#gettext = gettext ?? (text => text);
    }

    wants(query) {
        return asksForHelp(query);
    }

    async search(query) {
        if (!asksForHelp(query))
            return [];
        return syntaxHelp(this.#gettext).map((line, index) => ({
            id: `help:${line.id}`,
            title: line.example.trimEnd(),
            subtitle: line.what,
            icon: line.icon,
            // In the order of the list.
            providerScore: 1 - index / 100,
            highlight: false,
            completesTo: line.example,
        }));
    }

    async activate() {}
}
