// SPDX-FileCopyrightText: 2026 Luciole contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {evaluateQuery} from '../core/calc.js';
import {evaluateDateQuery, systemZones} from '../core/datetime.js';
import {evaluateNetwork} from '../core/ipcalc.js';
import {Provider} from '../core/provider.js';

/** The decimal mark of the session's language, "." when it cannot be told. */
export function sessionDecimalMark() {
    try {
        return new Intl.NumberFormat().formatToParts(1.5).find(part => part.type === 'decimal')?.value ?? '.';
    } catch {
        return '.';
    }
}

const ICONS = Object.freeze({
    calc: 'accessories-calculator-symbolic',
    convert: 'accessories-calculator-symbolic',
    time: 'preferences-system-time-symbolic',
    date: 'x-office-calendar-symbolic',
});

/** The time zone and the language of the session, as Intl knows them. */
function sessionClock() {
    const options = new Intl.DateTimeFormat().resolvedOptions();
    return {zone: options.timeZone ?? 'UTC', locale: options.locale ?? 'en-US'};
}

/**
 * Calculations, unit conversions, dates and time zones typed in the search field, worked out here,
 * offline. The result is shown first; Enter copies it. Nothing is evaluated: see core/calc.js and
 * core/datetime.js.
 */
export class CalcProvider extends Provider {
    #copyText;
    #decimal;
    #gettext = null;
    #log = null;
    #now;
    #clock;
    #zones = null;

    /**
     * @param {object} options
     * @param {(text: string) => void} options.copyText - puts a text on the clipboard
     * @param {string} [options.decimal] - the decimal mark to show results with (default: the session's)
     * @param {() => number} [options.now] - the time now, for tests
     * @param {() => {zone: string, locale: string}} [options.clock] - the time zone and language, for tests
     */
    constructor({copyText, decimal = sessionDecimalMark(), now = () => Date.now(), clock = sessionClock}) {
        super();
        this.#copyText = copyText;
        this.#decimal = decimal === ',' ? ',' : '.';
        this.#now = now;
        this.#clock = clock;
    }

    get id() {
        return 'calc';
    }

    get name() {
        const _ = this.#gettext ?? (text => text);
        return _('Calculator');
    }

    // Before applications and files, and never moved up to "top hit": it keeps its own section.
    get priority() {
        return 5;
    }

    get topHitEligible() {
        return false;
    }

    // One answer; a network has a few (its range, mask, network and broadcast addresses).
    get maxResults() {
        return 4;
    }

    get timeoutMs() {
        return 100;
    }

    // The symbols of computing units, as the language of the session writes them.
    #symbols() {
        const _ = this.#gettext ?? (text => text);
        return {
            // Translators: the symbols of bytes and their multiples (French: o, Ko, Mo...).
            B: _('B'), kB: _('kB'), MB: _('MB'), GB: _('GB'), TB: _('TB'),
            KiB: _('KiB'), MiB: _('MiB'), GiB: _('GiB'), TiB: _('TiB'),
        };
    }

    async init({gettext, log}) {
        this.#gettext = gettext;
        this.#log = log ?? null;
    }

    async search(query) {
        const _ = this.#gettext;
        const network = evaluateNetwork(query, {locale: this.#clock().locale, gettext: this.#gettext ?? (text => text)});
        if (network) {
            return network.rows.map((row, index) => ({
                id: `network:${row.id}`,
                title: row.value,
                subtitle: row.label,
                icon: 'network-wired-symbolic',
                // The value is the answer, not the text typed found again: not marked.
                highlight: false,
                matchFields: [network.text],
                // In the order they are listed.
                providerScore: 1 - index / 100,
                data: {copy: row.value, full: `${network.text} · ${row.label} : ${row.value}`},
                activationConfirmation: _('Result copied'),
            }));
        }
        const outcome = evaluateQuery(query, {decimal: this.#decimal, symbol: shownAs => this.#symbols()[shownAs] ?? shownAs}) ??
            this.#dateOrTime(query);
        if (!outcome)
            return [];
        return [{
            id: outcome.text,
            title: outcome.result,
            // What Enter does is said in the bar under the results; a date says what was asked.
            subtitle: outcome.detail ?? outcome.text,
            icon: ICONS[outcome.kind] ?? ICONS.calc,
            // The typed text matches itself: the result always scores as a full match.
            matchFields: [outcome.text],
            providerScore: 1,
            data: {copy: outcome.result, full: outcome.full},
            // Enter copies, so the window says so for a moment instead of closing at once.
            activationConfirmation: _('Result copied'),
        }];
    }

    // A date or a time zone question, in the language and the time zone of the session.
    #dateOrTime(query) {
        // The time zones known, read once: the list does not change while the session runs.
        this.#zones ??= systemZones();
        const {zone, locale} = this.#clock();
        return evaluateDateQuery(query, {now: this.#now(), zone, locale, zones: this.#zones, gettext: this.#gettext ?? (text => text)});
    }

    async activate(result) {
        this.#copyText(result.data.copy);
        this.#log?.debug('copied the answer');
    }

    /** The menu: copying the result (what Enter does) or the whole calculation. */
    async actions(result) {
        const _ = this.#gettext;
        return [
            {id: 'open', label: _('Copy Result'), hint: _('Enter')},
            {id: 'copy-full', label: _('Copy Full Calculation'), copy: result.data.full, confirmation: _('Calculation copied')},
        ];
    }
}
