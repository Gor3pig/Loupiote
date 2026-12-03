// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Calculations asked in a sentence, in French or in English: hours and durations (durations.js),
// dates and the calendar (calendar.js). The sentence is cut once (phrase.js) and each kind of
// calculation reads it whole or not at all. Pure: the time now, the place and the language are given.

import {bareDate, evaluateCalendar} from './calendar.js';
import {formatDay, momentAt} from './datetime.js';
import {evaluateDurations} from './durations.js';
import {evaluateConversions} from './conversions.js';
import {evaluateMoney} from './money.js';
import {evaluateMoon} from './moon.js';
import {evaluateNumbers} from './numbers.js';
import {evaluateTech} from './tech.js';
import {evaluateTravel} from './travel.js';
import {tokenize} from './phrase.js';
import {evaluateBodyWork, evaluateMarkPercent} from './body-work.js';
import {evaluateComputing} from './computing.js';
import {evaluateDaily} from './daily.js';
import {evaluateKitchenHome, evaluateRecipe} from './kitchen-home.js';
import {readWords} from './phrasing.js';
import {quantify} from './quantity.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// What Intl builds is kept: a sentence is read at every key typed, and most are not calculations.
const monthFirstOf = new Map();
const formatsOf = new Map();

// True when the language writes the month before the day ("12/25/2027").
function monthFirst(locale) {
    if (!monthFirstOf.has(locale)) {
        let first;
        try {
            const parts = new Intl.DateTimeFormat(locale).formatToParts(new Date(Date.UTC(2000, 11, 25)));
            first = parts.findIndex(part => part.type === 'month') < parts.findIndex(part => part.type === 'day');
        } catch {
            first = false;
        }
        monthFirstOf.set(locale, first);
    }
    return monthFirstOf.get(locale);
}

// The day and the time of the day in a time zone, as Intl has them: [year, month, day, hour, minute].
function clockIn(zone, now) {
    if (!formatsOf.has(zone)) {
        formatsOf.set(zone, new Intl.DateTimeFormat('en-US',
            {timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23'}));
    }
    const parts = formatsOf.get(zone).formatToParts(new Date(now));
    const get = type => Number(parts.find(part => part.type === type)?.value);
    return [get('year'), get('month'), get('day'), get('hour') % 24, get('minute')];
}

function context({now, zone, locale, gettext}) {
    const [year, month, day, hour, minute] = clockIn(zone, now);
    const todayParts = [year, month, day];
    const today = Date.UTC(year, month - 1, day);
    const next = new Date(today + DAY_MS);
    return {
        now, zone, locale, _: gettext, today, todayParts,
        tomorrowParts: [next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate()],
        nowMinutes: hour * 60 + minute,
        dateOf: token => {
            if (token.offset !== undefined) {
                const other = new Date(today + token.offset * DAY_MS);
                return [other.getUTCFullYear(), other.getUTCMonth() + 1, other.getUTCDate()];
            }
            return [token.y ?? year, token.m, token.d];
        },
        dayName: ([y, m, d]) => formatDay(Date.UTC(y, m - 1, d), 'UTC', locale),
        // The calendar day of a moment here, and the moments a day starts and ends at here.
        dayOf: ms => {
            const [dy, dm, dd] = clockIn(zone, ms);
            return [dy, dm - 1, dd];
        },
        dayBounds: dayMs => {
            const [dy, dm, dd] = [new Date(dayMs).getUTCFullYear(), new Date(dayMs).getUTCMonth() + 1, new Date(dayMs).getUTCDate()];
            const following = new Date(dayMs + DAY_MS);
            return [momentAt(zone, [dy, dm, dd], 0, 0), momentAt(zone, [following.getUTCFullYear(), following.getUTCMonth() + 1, following.getUTCDate()], 0, 0)];
        },
    };
}

// The sentences of everyday life: the kitchen and the house, the body and the work, computing, daily life.
function evaluateEveryday(text, ctx) {
    const words = readWords(text);
    return words ? evaluateKitchenHome(words, ctx) ?? evaluateBodyWork(words, ctx) ?? evaluateComputing(text, words, ctx) ?? evaluateDaily(text, words, ctx) : null;
}

// The sentences of everyday life come first: each is told by a word of its own ("peinture", "chmod"),
// where the amounts read a loose sentence ("?" and numbers) for a rule of three. Two readings are
// said by the amounts as well, and keep that answer: a recipe for another number of people (a rule
// of three) and a mark in percent (a part of a whole). They are given as one more reading.
function evaluateAmountsOrEveryday(text, ctx) {
    const everyday = evaluateEveryday(text, ctx);
    if (everyday)
        return everyday;
    const amounts = evaluateAmounts(text, ctx);
    if (amounts && !['regle-de-trois', 'part-pourcentage'].includes(amounts.calc))
        return amounts;
    const words = readWords(text);
    const second = words ? (amounts?.calc === 'part-pourcentage' ? evaluateMarkPercent(words, ctx) : evaluateRecipe(words, ctx) ?? evaluateMarkPercent(words, ctx)) : null;
    if (!second)
        return amounts;
    return amounts ? {...amounts, also: [...amounts.also ?? [], second.answer]} : second;
}

// The sentences about amounts: money, trips, transfers, hardware, numbers.
function evaluateAmounts(text, ctx) {
    const tokens = quantify(text);
    // A "?" or a pause says nothing, except to a rule of three (money keeps them).
    const bare = tokens?.filter(token => !(token.type === 'word' && ['inconnue', 'virgule'].includes(token.w)));
    return evaluateNumbers(text, ctx) ?? (tokens ? evaluateConversions(bare, ctx) ?? evaluateTravel(bare, ctx) ?? evaluateTech(bare, ctx) ?? evaluateMoney(tokens, ctx) : null);
}

/**
 * Reads a search text as a calculation on hours or dates.
 *
 * @param {string} text
 * @param {object} options
 * @param {number} options.now - the time now (ms since 1970)
 * @param {string} options.zone - the time zone here
 * @param {string} options.locale - the language to answer in
 * @param {(text: string) => string} [options.gettext]
 * @returns {{kind: string, calc: string, answer: object, result: string, detail: string, full: string,
 *     also?: object[], rows?: object[], text: string} | null}
 */
export function evaluateSentence(text, {now, zone, locale, gettext = t => t}) {
    if (typeof text !== 'string' || !Number.isFinite(now) || typeof zone !== 'string')
        return null;
    try {
        const tokens = tokenize(text.trim(), {monthFirst: monthFirst(locale)});
        if (!tokens)
            return null;
        const ctx = context({now, zone, locale, gettext});
        const found = evaluateDurations(tokens, ctx) ?? evaluateCalendar(tokens, ctx) ?? evaluateMoon(text.trim(), ctx) ?? evaluateAmountsOrEveryday(text.trim(), ctx);
        return found ? {...found, text: text.trim().replace(/\s+/g, ' ')} : null;
    } catch {
        // A date out of range, a time zone Intl does not know: not one of these.
        return null;
    }
}

/** A date typed alone ("25/12"), read as a day: its day of the week, or null. */
export function evaluateBareDate(text, {now, zone, locale, gettext = t => t}) {
    try {
        const tokens = tokenize((text ?? '').trim(), {monthFirst: monthFirst(locale)});
        const found = tokens ? bareDate(tokens, context({now, zone, locale, gettext})) : null;
        return found ? {...found, text: text.trim()} : null;
    } catch {
        return null;
    }
}
