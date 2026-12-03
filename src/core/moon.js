// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// The phases of the Moon asked in a sentence, worked out here (nothing leaves the machine):
//   "prochaine pleine lune", "next new moon", "dernier quartier"     when it comes
//   "lune le 24/12", "moon phase on 31 October 2027", "lune aujourd'hui"   what the Moon is that day
// The times of the phases follow Jean Meeus, "Astronomical Algorithms" (chapter 49): to within a
// few minutes for the years around now, far beyond what is said ("à l'heure près"). Pure: the time
// now, the place and the language are given.

import {answer, fill, set} from './answers.js';
import {resolveDate} from './calendar.js';
import {formatDay, formatTime} from './datetime.js';
import {hasWord, onlyWords, tokenize} from './phrase.js';

const RAD = Math.PI / 180;
const SYNODIC = 29.530588861;
const DAY_MS = 86400000;
// Dynamical time runs ahead of universal time by about a minute: ignored below the minute.
const DELTA_T_DAYS = 69 / 86400;
const JD_UNIX = 2440587.5;
// Phases, as the fraction of a lunation they come after the new Moon.
export const PHASES = Object.freeze({'next-new': 0, 'next-first-quarter': 0.25, 'next-full': 0.5, 'next-last-quarter': 0.75});

const sin = degrees => Math.sin(degrees * RAD);
const cos = degrees => Math.cos(degrees * RAD);

/**
 * The moment of the phase number <k> (a whole number is a new Moon, then a quarter more each time),
 * in ms since 1970.
 *
 * @param {number} k - lunations since 6 January 2000, plus 0, 0.25, 0.5 or 0.75
 */
export function phaseTime(k) {
    const t = k / 1236.85;
    let jde = 2451550.09766 + SYNODIC * k + 0.00015437 * t ** 2 - 0.00000015 * t ** 3 + 0.00000000073 * t ** 4;
    const e = 1 - 0.002516 * t - 0.0000074 * t ** 2;
    const m = 2.5534 + 29.1053567 * k - 0.0000014 * t ** 2 - 0.00000011 * t ** 3;
    const mm = 201.5643 + 385.81693528 * k + 0.0107582 * t ** 2 + 0.00001238 * t ** 3 - 0.000000058 * t ** 4;
    const f = 160.7108 + 390.67050284 * k - 0.0016118 * t ** 2 - 0.00000227 * t ** 3 + 0.000000011 * t ** 4;
    const omega = 124.7746 - 1.56375588 * k + 0.0020672 * t ** 2 + 0.00000215 * t ** 3;
    const quarter = Math.round((k % 1 + 1) % 1 * 4);
    let correction;
    if (quarter === 0 || quarter === 2) {
        const [a, b, c, d, g, h] = quarter === 0 ? [-0.4072, 0.17241, 0.01608, 0.01039, 0.00739, -0.00514] : [-0.40614, 0.17302, 0.01614, 0.01043, 0.00734, -0.00515];
        const [s2, s3] = quarter === 0 ? [0.00208, 0.00056] : [0.00209, 0.00056];
        correction = a * sin(mm) + b * e * sin(m) + c * sin(2 * mm) + d * sin(2 * f) + g * e * sin(mm - m) + h * e * sin(mm + m) + s2 * e * e * sin(2 * m) -
            0.00111 * sin(mm - 2 * f) - 0.00057 * sin(mm + 2 * f) + s3 * e * sin(2 * mm + m) - 0.00042 * sin(3 * mm) + 0.00042 * e * sin(m + 2 * f) +
            0.00038 * e * sin(m - 2 * f) - 0.00024 * e * sin(2 * mm - m) - 0.00017 * sin(omega);
    } else {
        correction = -0.62801 * sin(mm) + 0.17172 * e * sin(m) - 0.01183 * e * sin(mm + m) + 0.00862 * sin(2 * mm) + 0.00804 * sin(2 * f) +
            0.00454 * e * sin(mm - m) + 0.00204 * e * e * sin(2 * m) - 0.0018 * sin(mm - 2 * f) - 0.0007 * sin(mm + 2 * f) - 0.0004 * sin(3 * mm) -
            0.00034 * e * sin(2 * mm - m) + 0.00032 * e * sin(m + 2 * f) + 0.00032 * e * sin(m - 2 * f) - 0.00028 * e * e * sin(mm + 2 * m) +
            0.00027 * e * sin(2 * mm + m) - 0.00017 * sin(omega);
        const w = 0.00306 - 0.00038 * e * cos(m) + 0.00026 * cos(mm) - 0.00002 * cos(mm - m) + 0.00002 * cos(mm + m) + 0.00002 * cos(2 * f);
        correction += quarter === 1 ? w : -w;
    }
    jde += correction;
    return (jde - DELTA_T_DAYS - JD_UNIX) * DAY_MS;
}

// The lunation (a number of the same kind as k) a moment is in, a little before it.
const lunationAt = ms => Math.floor((ms / DAY_MS + JD_UNIX - 2451550.09766) / SYNODIC);

/** The next moment of a phase (0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter) from <ms> on, in ms. */
export function nextPhase(ms, phase) {
    for (let k = lunationAt(ms) - 1; k < lunationAt(ms) + 3; k++) {
        const time = phaseTime(k + phase);
        if (time >= ms)
            return time;
    }
    return NaN;
}

/** The last new Moon before or at a moment, and the following one. */
function lunation(ms) {
    for (let k = lunationAt(ms) + 1; k > lunationAt(ms) - 3; k--) {
        const start = phaseTime(k);
        if (start <= ms)
            return {start, end: phaseTime(k + 1), k};
    }
    return null;
}

/** The share of the lit face of the Moon seen, 0 to 1, at a moment (from the real moments of the new and the full Moon). */
export function illumination(ms) {
    const {start, end, k} = lunation(ms);
    const full = phaseTime(k + 0.5);
    const angle = ms <= full ? Math.PI * (ms - start) / (full - start) : Math.PI + Math.PI * (ms - full) / (end - full);
    return (1 - Math.cos(angle)) / 2;
}

/** The name of the phase on a day: [key, ms of the phase when the day holds one exactly]. */
export function phaseOfDay(dayStart, dayEnd) {
    const events = [];
    const {k} = lunation(dayStart);
    for (let step = 0; step < 8; step++) {
        const time = phaseTime(k + step / 4);
        if (time >= dayStart && time < dayEnd)
            events.push([['new', 'first-quarter', 'full', 'last-quarter'][step % 4], time]);
    }
    if (events.length > 0)
        return events[0];
    // Between two phases: the one that came, as the Moon waxes or wanes, a crescent or gibbous.
    const noon = (dayStart + dayEnd) / 2;
    const {start, end} = lunation(noon);
    const fraction = (noon - start) / (end - start);
    const key = fraction < 0.25 ? 'waxing-crescent' : fraction < 0.5 ? 'waxing-gibbous' : fraction < 0.75 ? 'waning-gibbous' : 'waning-crescent';
    return [key, null];
}

const MOON_WORDS = set('quoi', 'date', 'last', 'next', 'elle', 'comment', 'est', 'how', 'looks', 'look', 'ce', 'soir', 'tonight', 'this', 'evening', 'cette', 'nuit', 'night', 'lune', 'moon', 'prochaine', 'prochain', 'next', 'phase', 'phases', 'quand', 'est', 'c', 'de', 'la', 'le', 'du', 'when', 'is', 'the', 'on',
    'pleine', 'full', 'nouvelle', 'new', 'premier', 'dernier', 'first', 'last', 'quartier', 'quarter', 'a', 'of', 'what', 'quelle', 'sera',
    'will', 'be', 'that', 'day', 'ce', 'jour', 'en', 'in', 'l', 'lunaire', 'lunar', 'cycle', 'croissant', 'gibbeuse', 'crescent', 'gibbous', 'waxing', 'waning');

const KIND_WORDS = [
    ['next-first-quarter', [['premier', 'quartier'], ['first', 'quarter']]],
    ['next-last-quarter', [['dernier', 'quartier'], ['last', 'quarter']]],
    ['next-full', [['pleine'], ['full']]],
    ['next-new', [['nouvelle'], ['new']]],
];

/**
 * Reads a sentence as a question on the Moon, or null.
 *
 * @param {string} text
 * @param {object} ctx - {now, zone, locale, _, today (ms), todayParts}
 */
export function evaluateMoon(text, ctx) {
    const tokens = tokenize(text, {monthFirst: false});
    if (!tokens || !hasWord(tokens, set('lune', 'moon', 'quartier', 'quarter', 'lunaire', 'lunar')) || !onlyWords(tokens.filter(token => token.type === 'word'), MOON_WORDS))
        return null;
    const words = tokens.filter(token => token.type === 'word').map(token => token.w);
    const dates = tokens.filter(token => token.type === 'date');
    const others = tokens.filter(token => token.type !== 'word' && token.type !== 'date');
    if (dates.length > 1 || others.length > 0)
        return null;
    const {now, zone, locale, _} = ctx;
    const adjacent = (first, second) => words.some((word, i) => word === first && words[i + 1] === second);
    const kind = KIND_WORDS.find(([, forms]) => forms.some(form => form.length === 2 ? adjacent(form[0], form[1]) : words.includes(form[0])))?.[0];
    // "pleine lune" alone is a name to look for: it has to be asked ("prochaine", "quand", "next"...), but a quarter of the Moon is clear enough.
    const asked = words.some(word => ['prochaine', 'prochain', 'next', 'quand', 'when'].includes(word)) || kind?.includes('quarter');
    if (kind && dates.length === 0 && !words.includes('phase')) {
        if (!asked)
            return null;
        const when = nextPhase(now, PHASES[kind]);
        if (!Number.isFinite(when))
            return null;
        const day = new Date(when);
        const days = Math.round((Date.UTC(...ctx.dayOf(day.getTime())) - ctx.today) / DAY_MS);
        const name = {'next-new': _('New moon'), 'next-first-quarter': _('First quarter'), 'next-full': _('Full moon'), 'next-last-quarter': _('Last quarter')}[kind];
        const detail = days === 0 ? _('today') : fill(_('in {days}'), {days: new Intl.NumberFormat(locale, {style: 'unit', unit: 'day', unitDisplay: 'long'}).format(days)});
        return answer('lune', {kind}, `${formatDay(when, zone, locale, true)} ${formatTime(when, zone, locale)}`, `${name} · ${detail}`);
    }
    // A day: "lune le 24/12", "lune aujourd'hui" (or a phase asked with no date).
    if (kind || !(dates.length === 1 || words.includes('phase')))
        return null;
    const token = dates[0] ?? {type: 'date', offset: 0};
    const day = resolveDate(token, ctx.today);
    if (day === null || Math.abs(day - ctx.today) > 146000 * DAY_MS)
        return null;
    // The day as it is where the person is: from midnight to midnight there.
    const [start, end] = ctx.dayBounds(day);
    const [key, exact] = phaseOfDay(start, end);
    const names = {new: _('New moon'), 'first-quarter': _('First quarter'), full: _('Full moon'), 'last-quarter': _('Last quarter'), 'waxing-crescent': _('Waxing crescent'),
        'waxing-gibbous': _('Waxing gibbous'), 'waning-gibbous': _('Waning gibbous'), 'waning-crescent': _('Waning crescent')};
    const lit = Math.round(illumination(exact ?? (start + end) / 2) * 100);
    const iso = new Date(day).toISOString().slice(0, 10);
    const result = exact ? `${names[key]} · ${formatTime(exact, zone, locale)}` : `${names[key]} · ${lit} %`;
    return answer('lune', {kind: 'phase-on', on: iso}, result, `${formatDay(day, 'UTC', locale, true)} · ${fill(_('{lit} % lit'), {lit})}`);
}

