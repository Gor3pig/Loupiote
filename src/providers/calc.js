// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {evaluateQuery} from '../core/calc.js';
import {evaluateDateQuery, systemZones} from '../core/datetime.js';
import {evaluateNetwork} from '../core/ipcalc.js';
import {evaluateBareDate, evaluateSentence} from '../core/natural.js';
import {Provider} from '../core/provider.js';

/** The decimal mark of the session's language, "." when it cannot be told. */
export function sessionDecimalMark() {
    try {
        return new Intl.NumberFormat().formatToParts(1.5).find(part => part.type === 'decimal')?.value ?? '.';
    } catch {
        return '.';
    }
}

// What groups the digits of a number (space, no-break spaces): not part of its value.
const UNGROUP = /[\s\u00a0\u202f]/gu;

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
        // A sentence on hours or dates ("combien d'heures entre 13h45 et 18h30"): after what the
        // calculator already reads, which keeps its answer and its place.
        const sentence = this.#sentence(query, evaluateSentence);
        const rows = outcome ? [this.#row(outcome, 0)] : [];
        // The same answer said twice ("1024" and "1 024" for 2^10, or a power with decimals shown at two
        // precisions): one row, with the calculator's number, grouped when it is the same number.
        const sameNumber = sentence && outcome && sentence.result.replace(UNGROUP, '') === outcome.result.replace(UNGROUP, '');
        if (sentence && outcome && (sameNumber || (outcome.kind === 'calc' && sentence.calc === 'puissance'))) {
            Object.assign(rows[0].data, {answer: sentence.answer, also: sentence.also ?? []});
            if (sameNumber)
                rows[0].title = sentence.result;
        } else if (sentence)
            rows.push(this.#row(sentence, rows.length), ...(sentence.rows ?? []).map((row, i) => this.#row({...sentence, ...row, full: row.result, answer: null}, rows.length + 1 + i)));
        else if (outcome?.kind === 'calc') {
            // "25/12" is a division, and a date when there is one. The date comes first when the first number
            // can only be a day (above 12: "25/12"); else the division does ("1/4", "10/3" are fractions as much as dates).
            const day = this.#sentence(query, evaluateBareDate);
            if (day) {
                const first = Number(/^\s*(\d{1,2})\s*\//.exec(query)?.[1] ?? 0);
                if (first > 12)
                    rows.splice(0, rows.length, this.#row(day, 0), this.#row(outcome, 1));
                else
                    rows.push(this.#row(day, 1));
            }
        }
        return rows.slice(0, this.maxResults);
    }

    #row(outcome, index) {
        const _ = this.#gettext;
        return {
            id: `${outcome.text}#${index}`,
            title: outcome.result,
            // What Enter does is said in the bar under the results; a date says what was asked.
            subtitle: outcome.detail ?? outcome.text,
            icon: ICONS[outcome.kind] ?? ICONS.calc,
            // The typed text matches itself: the result always scores as a full match.
            matchFields: [outcome.text],
            // In the order they are listed.
            providerScore: 1 - index / 100,
            // The calculation understood, for the tests that measure what is understood.
            data: {copy: outcome.result, full: outcome.full, ...outcome.answer ? {answer: outcome.answer, also: outcome.also ?? []} : {}},
            // Enter copies, so the window says so for a moment instead of closing at once.
            activationConfirmation: _('Result copied'),
        };
    }

    // A sentence read in the language and the time zone of the session.
    #sentence(query, read) {
        const {zone, locale} = this.#clock();
        return read(query, {now: this.#now(), zone, locale, gettext: this.#gettext ?? (text => text)});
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
