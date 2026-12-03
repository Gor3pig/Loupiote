// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Dates asked in a sentence, worked out here on the calendar:
//   "jours entre le 1/11 et le 15/12"          days between two dates
//   "quel jour le 14/07/2027"                   the day of the week
//   "semaine", "semaine 12"                     ISO week numbers
//   "31/01 + 1 mois", "date dans 100 jours"     a date plus or minus days, weeks, months, years
//   "depuis le 1/09/2020", "âge 12/03/1980"    years, months and days since a date
//   "jours ouvrés entre le 1/12 et le 31/12"   working days (Monday to Friday, public holidays off)
//   "pâques 2027", "fériés 2027"                public holidays in metropolitan France
// A date without its year is the next one to come (today included). Dates are days counted in UTC
// milliseconds at midnight: no time zone, no change of the clocks. Pure.

import {fill, formatDay} from './datetime.js';
import {hasWord, meaningful, ofType, onlyWords, onlyWordsOr} from './phrase.js';

const DAY_MS = 24 * 60 * 60 * 1000;
// How far a date may be from today: some 400 years.
const MAX_DAYS = 146000;

const set = (...words) => new Set(words);
const utc = (y, m, d) => Date.UTC(y, m - 1, d);
const partsOf = ms => {
    const date = new Date(ms);
    return [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
};
const iso = ms => new Date(ms).toISOString().slice(0, 10);
/** 1 (Monday) to 7 (Sunday). */
export const weekday = ms => ((new Date(ms).getUTCDay() + 6) % 7) + 1;

/** Easter Sunday of a year (Gregorian calendar, anonymous algorithm), as a day. */
export function easter(year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return utc(year, month, day);
}

// The eleven public holidays of metropolitan France: [key, day].
const HOLIDAYS = [
    ['new-year', y => utc(y, 1, 1)], ['easter-monday', y => easter(y) + DAY_MS], ['labour', y => utc(y, 5, 1)],
    ['victory', y => utc(y, 5, 8)], ['ascension', y => easter(y) + 39 * DAY_MS], ['whit-monday', y => easter(y) + 50 * DAY_MS],
    ['national', y => utc(y, 7, 14)], ['assumption', y => utc(y, 8, 15)], ['all-saints', y => utc(y, 11, 1)],
    ['armistice', y => utc(y, 11, 11)], ['christmas', y => utc(y, 12, 25)],
];

/** The public holidays of a year in metropolitan France, in order: [{key, day}]. */
export function holidays(year) {
    return HOLIDAYS.map(([key, day]) => ({key, day: day(year)})).sort((a, b) => a.day - b.day);
}

const holidaySet = new Map();
function isHoliday(ms) {
    const [year] = partsOf(ms);
    if (!holidaySet.has(year))
        holidaySet.set(year, new Set(holidays(year).map(holiday => holiday.day)));
    return holidaySet.get(year).has(ms);
}

/** True for Monday to Friday when it is not a public holiday. */
export const isWorkingDay = ms => weekday(ms) <= 5 && !isHoliday(ms);

/** The working days from one day to another, both included. */
export function workingDaysBetween(from, to) {
    let count = 0;
    for (let day = Math.min(from, to); day <= Math.max(from, to); day += DAY_MS)
        count += isWorkingDay(day) ? 1 : 0;
    return count;
}

/** The day <count> working days after a day (that day not counted). */
export function workingDaysAfter(from, count) {
    let day = from;
    for (let left = count; left > 0;) {
        day += DAY_MS;
        if (isWorkingDay(day))
            left--;
    }
    return day;
}

/** The ISO week of a day: [year it belongs to, week]. */
export function isoWeek(ms) {
    // The Thursday of the same week sets its year.
    const thursday = ms + (4 - weekday(ms)) * DAY_MS;
    const [year] = partsOf(thursday);
    return [year, Math.floor((thursday - utc(year, 1, 1)) / DAY_MS / 7) + 1];
}

/** The Monday of an ISO week, or null when the year has no such week. */
export function mondayOfWeek(year, week) {
    const jan4 = utc(year, 1, 4);
    const monday = jan4 - (weekday(jan4) - 1) * DAY_MS + (week - 1) * 7 * DAY_MS;
    return week >= 1 && isoWeek(monday)[1] === week && isoWeek(monday)[0] === year ? monday : null;
}

/** A day plus months, kept within the month reached (31 January + 1 month = end of February). */
export function addMonths(ms, months) {
    const [y, m, d] = partsOf(ms);
    const first = new Date(Date.UTC(y, m - 1 + months, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    return Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last));
}

/** Whole years, months and days from one day to a later one. */
export function elapsed(from, to) {
    const [fy, fm, fd] = partsOf(from);
    const [ty, tm, td] = partsOf(to);
    let months = (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
    // The day of the month counted from (29 February runs on to 1 March in another year).
    let anchor = Date.UTC(fy, fm - 1 + months, fd);
    if (anchor > to) {
        months--;
        anchor = Date.UTC(fy, fm - 1 + months, fd);
    }
    return {years: Math.floor(months / 12), months: months % 12, days: Math.round((to - anchor) / DAY_MS)};
}

/**
 * The day a date token means: its year when it has one, else the first one from <from> on (29
 * February is in the next leap year). Null when it is not a day.
 */
export function resolveDate(token, today, from = today) {
    if (token.offset !== undefined)
        return today + token.offset * DAY_MS;
    if (token.y !== null && token.y !== undefined)
        return utc(token.y, token.m, token.d);
    const [year] = partsOf(from);
    for (let y = year; y <= year + 8; y++) {
        const day = utc(y, token.m, token.d);
        if (day >= from && partsOf(day)[2] === token.d)
            return day;
    }
    return null;
}

// The last one before or on today, for a date in the past without its year ("né le 5 mai").
function resolvePast(token, today) {
    if (token.offset !== undefined || token.y !== null && token.y !== undefined)
        return resolveDate(token, today);
    const [year] = partsOf(today);
    for (let y = year; y >= year - 8; y--) {
        const day = utc(y, token.m, token.d);
        if (day <= today && partsOf(day)[2] === token.d)
            return day;
    }
    return null;
}

const near = (day, today) => day !== null && Math.abs(day - today) <= MAX_DAYS * DAY_MS;
const longDate = (ms, ctx) => formatDay(ms, 'UTC', ctx.locale, true);
// "29 mars".
const dayAndMonth = (ms, ctx) => new Intl.DateTimeFormat(ctx.locale, {timeZone: 'UTC', day: 'numeric', month: 'long'}).format(new Date(ms));
const count = (value, unit, ctx) => new Intl.NumberFormat(ctx.locale, {style: 'unit', unit, unitDisplay: 'long'}).format(value);
const answer = (calc, fields, result, detail, extra = {}) => ({kind: 'date', calc, answer: {calc, ...fields}, result, detail, full: `${detail} = ${result}`, ...extra});

// "6 semaines et 2 jours".
function weeksAndDays(days, ctx) {
    const parts = [];
    if (Math.floor(days / 7) > 0)
        parts.push(count(Math.floor(days / 7), 'week', ctx));
    if (days % 7 > 0 || parts.length === 0)
        parts.push(count(days % 7, 'day', ctx));
    return new Intl.ListFormat(ctx.locale, {type: 'conjunction'}).format(parts);
}

// --- Days between two dates -------------------------------------------------------------------

const BETWEEN_WORDS = set('depuis', 'jusqu\'', 'jusqua', 'vers', 'en', 'nb', 'nombre', 'entre', 'between', 'du', 'from', 'to', 'jusqu\'', 'jours', 'jour', 'days', 'day', 'ecart',
    'difference', 'until', 'duree', 'temps', 'time', 'long', 'semaines', 'weeks', 'avant', 'before', 'reste', 'restant', 'left',
    'till', 'separent', 'between', 'il', 'compris', 'inclus');
const BETWEEN_ASKED = set('depuis', 'vers', 'entre', 'between', 'du', 'from', 'jours', 'days', 'ecart', 'difference', 'semaines', 'weeks');
const UNTIL_ASKED = set('jusqu\'', 'until', 'till', 'avant', 'before');

// Two dates in order: the first of this year (or the first one to come, with a year given to the other), then the second from the first on.
function twoDates([a, b], ctx) {
    let start;
    if ((a.y === null || a.y === undefined) && b.y !== null && b.y !== undefined && b.offset === undefined) {
        const end = utc(b.y, b.m, b.d);
        start = resolveDate({...a, y: b.y}, ctx.today);
        if (start > end)
            start = resolveDate({...a, y: b.y - 1}, ctx.today);
    } else if (typeof a.y !== 'number' && !Number.isFinite(a.offset)) {
        // Two days of a span, no year: this year's first one, even when it has gone by ("du 1/12 au 31/12" on the 2nd).
        start = resolveDate(a, ctx.today, utc(partsOf(ctx.today)[0], 1, 1));
    } else {
        start = resolveDate(a, ctx.today);
    }
    const end = start === null ? null : resolveDate(b, ctx.today, start);
    return near(start, ctx.today) && near(end, ctx.today) ? [start, end] : null;
}

function daysBetween(allTokens, ctx) {
    // (A sign, a slash or an arrow between two dates only joins them.)
    const tokens = allTokens.filter(token => !(token.type === 'op' && ['-', '/', '>'].includes(token.op)));
    const kept = meaningful(tokens);
    // "combien de jours jusqu'au 14 juillet": from today.
    if (kept.length === 1 && kept[0].type === 'date' && hasWord(tokens, UNTIL_ASKED) && hasWord(tokens, set('jours', 'days', 'semaines', 'weeks')))
        kept.unshift({type: 'date', offset: 0});
    if (kept.length !== 2 || ofType(kept, 'date').length !== 2 || !onlyWords(tokens, BETWEEN_WORDS) || !hasWord(tokens, BETWEEN_ASKED))
        return null;
    const dates = twoDates(kept, ctx);
    if (!dates)
        return null;
    const [start, end] = dates;
    const days = Math.round(Math.abs(end - start) / DAY_MS);
    const {_} = ctx;
    const detail = spanText(Math.min(start, end), Math.max(start, end), ctx, _('from the {start} to the {end}')) +
        (days >= 7 ? ` · ${weeksAndDays(days, ctx)}` : '');
    return answer('ecart-dates', {days}, count(days, 'day', ctx), detail);
}

// --- The day of the week, the week of a day ---------------------------------------------------

const WEEKDAY_WORDS = set('did', 'fall', 'quoi', 'un', 'ne', 'nee', 'un', 'born', 'jour', 'semaine', 'tombe', 'day', 'weekday', 'which', 'week', 'on', 'tombait', 'falls', 'fall',
    'nom', 'name', 'sommes-nous', 'sera-t-on');
const WEEKDAY_ASKED = set('jour', 'day', 'weekday');
const askedDayAsWhat = tokens => tokens.some((token, i) => token.w === 'un' && tokens[i + 1]?.w === 'quoi');

function dayOfWeek(tokens, ctx) {
    const kept = meaningful(tokens);
    if (kept.length !== 1 || kept[0].type !== 'date' || !onlyWords(tokens, WEEKDAY_WORDS) || !(hasWord(tokens, WEEKDAY_ASKED) || askedDayAsWhat(tokens)))
        return null;
    return weekdayAnswer(kept[0], ctx);
}

function weekdayAnswer(token, ctx) {
    const day = resolveDate(token, ctx.today);
    if (!near(day, ctx.today))
        return null;
    const {_} = ctx;
    const days = Math.round((day - ctx.today) / DAY_MS);
    let when = _('today');
    if (days > 0)
        when = fill(_('in {days}'), {days: count(days, 'day', ctx)});
    else if (days < 0)
        when = fill(_('{days} ago'), {days: count(-days, 'day', ctx)});
    const detail = `${when} · ${fill(_('week {week}'), {week: isoWeek(day)[1]})}`;
    return answer('jour-semaine', {weekday: weekday(day)}, longDate(day, ctx), detail);
}

const WEEK_WORDS = set('num', 'pour', 'date', 'semaine', 'sem', 'week', 'on', 'quand', 'when', 'which', 'du', 'le', 'sommes-nous', 'sommes', 'nous',
    'actuelle', 'courante', 'cours', 'cette', 'current', 'this', 'we', 'are', 'in', 'lundi', 'monday', 'debut', 'start', 'iso',
    'commence', 'starts', 'begins', 'today');
const WEEK_ASKED = set('semaine', 'sem', 'week');

function weekNumber(tokens, ctx) {
    const kept = meaningful(tokens);
    // The word "semaine" alone is as likely a name to look for: something has to ask ("quelle", "numéro", "week number"...).
    if (!onlyWords(tokens, WEEK_WORDS) || !hasWord(tokens, WEEK_ASKED) || kept.length > 2 || kept.length === 0 && tokens.length < 2)
        return null;
    const {_} = ctx;
    if (kept.length === 0 || kept.length === 1 && kept[0].type === 'date') {
        const day = kept.length === 0 ? ctx.today : resolveDate(kept[0], ctx.today);
        if (!near(day, ctx.today))
            return null;
        const [year, week] = isoWeek(day);
        const monday = day - (weekday(day) - 1) * DAY_MS;
        return answer('numero-semaine', {week}, fill(_('week {week}'), {week}), spanText(monday, monday + 6 * DAY_MS, ctx, ctx._('from the {start} to the {end}')) + (year === partsOf(day)[0] ? '' : ` · ${fill(_('week {week} of {year}'), {week, year})}`));
    }
    // "semaine 12", "week 20 2028": its Monday (this year unless said).
    const [number, year] = kept;
    if (number.type !== 'num' || !Number.isInteger(number.v) || (year && year.type !== 'year'))
        return null;
    const of = year ? year.y : partsOf(ctx.today)[0];
    const monday = mondayOfWeek(of, number.v);
    if (monday === null)
        return null;
    return answer('numero-semaine', {monday: iso(monday)}, spanText(monday, monday + 6 * DAY_MS, ctx, ctx._('from the {start} to the {end}')), fill(_('week {week} of {year}'), {week: number.v, year: of}));
}

// "du lundi 22 au dimanche 28 mars 2027": two days, said by the text (with {start} and {end}). In
// French, days inside one month leave the month to the end ("du lundi 8 au dimanche 14 mars").
function spanText(from, to, ctx, text) {
    const short = ctx.locale.startsWith('fr') && partsOf(from)[1] === partsOf(to)[1] && partsOf(from)[0] === partsOf(to)[0];
    const start = short ? new Intl.DateTimeFormat(ctx.locale, {timeZone: 'UTC', weekday: 'long', day: 'numeric'}).format(new Date(from))
        : formatDay(from, 'UTC', ctx.locale, partsOf(from)[0] !== partsOf(to)[0]);
    return fill(text, {start, end: longDate(to, ctx)});
}

// --- A date plus or minus a while -------------------------------------------------------------

const SHIFT_WORDS = set('mois', 'jour', 'quel', 'du', 'quand', 'when', 'etait', 'was', 'c', 'il', 'y', 'a', 'date', 'dans', 'in', 'sera', 'will', 'be', 'apres', 'after', 'avant', 'before', 'later', 'plus', 'tard',
    'jour', 'day', 'on', 'from', 'now', 'today', 'ago', 'partir', 'compter', 'echeance', 'deadline');

function shifted(tokens, ctx) {
    const kept = meaningful(tokens);
    if (!onlyWords(tokens, SHIFT_WORDS) || kept.length < 1)
        return null;
    let base;
    let rest;
    const words = tokens.filter(token => token.type === 'word').map(token => token.w);
    // "45 jours après le 25/12", "3 semaines avant le 1er mars".
    const last = kept[kept.length - 1];
    const after = words.some(word => ['apres', 'after', 'partir', 'compter', 'from'].includes(word));
    const before = words.some(word => ['avant', 'before'].includes(word));
    // "il y a 3 semaines", "3 weeks ago".
    const ago = words.includes('ago') || tokens.some((token, i) => token.w === 'il' && tokens[i + 1]?.w === 'y' && tokens[i + 2]?.w === 'a' && tokens[i + 3]?.type === 'cal');
    if (kept.length >= 2 && last.type === 'date' && kept.slice(0, -1).every(token => token.type === 'cal') && (after !== before)) {
        base = resolveDate(last, ctx.today);
        rest = kept.slice(0, -1).flatMap(token => [{type: 'op', op: after ? '+' : '-'}, token]);
    } else if (ago && kept.every(token => token.type === 'cal')) {
        base = ctx.today;
        rest = kept.flatMap(token => [{type: 'op', op: '-'}, token]);
    } else if (kept[0].type === 'date') {
        base = resolveDate(kept[0], ctx.today);
        rest = kept.slice(1);
        if (rest.length < 2 || rest[0].type !== 'op')
            return null;
    } else if ((hasWord(tokens, set('dans', 'in')) || hasWord(tokens, set('from')) && hasWord(tokens, set('now'))) && kept.every(token => token.type === 'cal' || token.type === 'op')) {
        base = ctx.today;
        rest = [{type: 'op', op: '+'}, ...kept];
    } else {
        return null;
    }
    // "+ 1 an + 2 mois", "- 3 semaines", "+ 1 an et 2 mois" (the sign holds until the next one).
    let day = base;
    let sign = 0;
    let dangling = false;
    const said = [];
    for (const token of rest) {
        if (token.type === 'op' && ['+', '-'].includes(token.op) && !dangling) {
            sign = token.op === '+' ? 1 : -1;
            dangling = true;
        } else if (token.type === 'cal' && sign !== 0) {
            day = token.unit === 'day' || token.unit === 'week'
                ? day + sign * token.n * (token.unit === 'week' ? 7 : 1) * DAY_MS
                : addMonths(day, sign * token.n * (token.unit === 'year' ? 12 : 1));
            said.push(`${sign > 0 ? '+' : '−'} ${count(token.n, token.unit, ctx)}`);
            dangling = false;
        } else {
            return null;
        }
    }
    if (dangling || said.length === 0 || base === null || !near(day, ctx.today))
        return null;
    const detail = `${base === ctx.today && kept[0].type !== 'date' ? ctx._('today') : longDate(base, ctx)} ${said.join(' ')}`;
    return answer('date-plus-duree', {date: iso(day)}, longDate(day, ctx), detail, {also: [{calc: 'jour-semaine', weekday: weekday(day)}]});
}

// --- Age and time since a date ----------------------------------------------------------------

const SINCE_WORDS = set('fils', 'fille', 'enfant', 'exact', 'exacte', 'il', 'elle', 'a', 'quel', 'quelle', 'pour', 'quelqu\'', 'un', 'tenure', 'quelquun', 'someone', 'suis', 'maries', 'marie', 'mariage', 'married', 'pacse', 'pacses', 'embauche', 'arrive', 'arrivee', 'depuis', 'depuis', 'since', 'age', 'ne', 'nee', 'born', 'on', 'anciennete', 'temps', 'ecoule', 'old', 'long',
    'time', 'if', 'am', 'i', 'mon', 'my', 'seniority', 'le', 'annees', 'years', 'ans', 'mois', 'months', 'jours', 'days', 'embauche',
    'hired', 'debut', 'started', 'naissance', 'birth', 'date', 'passe', 'passed', 'elapsed', 'ai-je', 'have', 'has', 'been',
    'il', 'today', 'aujourd\'', 'hui', 'aurais', 'mariage', 'married', 'personne', 'someone', 'quelqu\'', 'un', 'person', 'you', 'je');
const AGE_ASKED = set('age', 'ne', 'nee', 'born', 'old', 'naissance', 'birth');
const SINCE_ASKED = set('depuis', 'since', 'anciennete', 'ecoule', 'seniority');

function sinceDate(tokens, ctx) {
    const kept = meaningful(tokens);
    if (kept.length !== 1 || kept[0].type !== 'date' || !onlyWordsOr(tokens, SINCE_WORDS, hasWord(tokens, SINCE_ASKED) || hasWord(tokens, AGE_ASKED) ? 2 : 0))
        return null;
    const age = hasWord(tokens, AGE_ASKED);
    if (!age && !hasWord(tokens, SINCE_ASKED))
        return null;
    const from = resolvePast(kept[0], ctx.today);
    if (from === null || from > ctx.today || !near(from, ctx.today))
        return null;
    const {years, months, days} = elapsed(from, ctx.today);
    const parts = [count(years, 'year', ctx), count(months, 'month', ctx), count(days, 'day', ctx)];
    const all = new Intl.ListFormat(ctx.locale, {type: 'conjunction'}).format(
        parts.filter((part, i) => [years, months, days][i] > 0 || (i === 0 && years + months + days === 0)));
    const total = Math.round((ctx.today - from) / DAY_MS);
    const {_} = ctx;
    if (age) {
        const next = Date.UTC(partsOf(from)[0] + years + 1, partsOf(from)[1] - 1, partsOf(from)[2]);
        const until = Math.round((next - ctx.today) / DAY_MS);
        const birthday = months === 0 && days === 0 ? _('birthday today') : fill(_('birthday in {days}'), {days: count(until, 'day', ctx)});
        return answer('anciennete', {years, months, days}, count(years, 'year', ctx), `${all} · ${birthday}`);
    }
    return answer('anciennete', {years, months, days}, all,
        `${fill(_('since {date}'), {date: longDate(from, ctx)})} · ${count(total, 'day', ctx)}`);
}

// --- Working days -----------------------------------------------------------------------------

const WORKING_WORDS = set('j', 'depuis', 'depuis', 'add', 'to', 'from', 'dans', 'ajoute', 'ajouter', 'date', 'vers', 'jours', 'jour', 'ouvres', 'ouvrables', 'ouvre', 'ouvrable', 'travail', 'travailles', 'entre', 'du',
    'working', 'business', 'work', 'days', 'day', 'between', 'from', 'to', 'after', 'apres', 'partir', 'jusqu\'', 'until',
    'date', 'dans', 'in', 'mois', 'month', 'le', 'starting', 'annee', 'year', 'restants', 'remaining', 'travailles', 'worked',
    'compris', 'inclus', 'included', 'semaine', 'week');
const WORKING_ASKED = set('ouvres', 'ouvrables', 'ouvre', 'ouvrable', 'travail', 'travailles', 'working', 'business', 'work');

function workingDays(allTokens, ctx) {
    // ("date + 45 jours ouvrés": the plus says nothing.)
    const tokens = allTokens.some(token => token.type === 'biz') ? allTokens.filter(token => !(token.type === 'op' && token.op === '+')) :
        allTokens.filter(token => !(token.type === 'op' && ['-', '/', '>'].includes(token.op)));
    const kept = meaningful(tokens);
    const business = ofType(kept, 'biz');
    if (!onlyWords(tokens, WORKING_WORDS) || !(business.length === 1 || hasWord(tokens, WORKING_ASKED)))
        return null;
    const {_} = ctx;
    // "10 jours ouvrés après le 3/12", "dans 20 jours ouvrés".
    if (business.length === 1) {
        const dates = ofType(kept, 'date');
        if (kept.length !== 1 + dates.length || dates.length > 1 || business[0].n < 1 || business[0].n > 5000)
            return null;
        if (dates.length === 0 && !hasWord(tokens, set('dans', 'in')))
            return null;
        const from = dates.length ? resolveDate(dates[0], ctx.today) : ctx.today;
        if (!near(from, ctx.today))
            return null;
        const day = workingDaysAfter(from, business[0].n);
        const detail = fill(_('{count} working days after {date}'), {count: business[0].n, date: longDate(from, ctx)});
        return answer('jours-ouvres', {date: iso(day)}, longDate(day, ctx), detail);
    }
    let start;
    let end;
    if (kept.length === 2 && ofType(kept, 'date').length === 2) {
        [start, end] = twoDates(kept, ctx) ?? [null, null];
    } else if (kept.length === 1 && kept[0].type === 'year') {
        [start, end] = [utc(kept[0].y, 1, 1), utc(kept[0].y, 12, 31)];
    } else if (kept.length === 1 && kept[0].type === 'month') {
        const {y, m} = kept[0];
        const [year, month] = partsOf(ctx.today);
        const of = y ?? (m >= month ? year : year + 1);
        [start, end] = [utc(of, m, 1), utc(of, m + 1, 1) - DAY_MS];
    } else if (kept.length === 1 && kept[0].type === 'date' && hasWord(tokens, set('jusqu\'', 'until', 'to'))) {
        [start, end] = [ctx.today, resolveDate(kept[0], ctx.today)];
    } else {
        return null;
    }
    if (!near(start, ctx.today) || !near(end, ctx.today) || end < start)
        return null;
    const days = workingDaysBetween(start, end);
    const off = holidays(partsOf(start)[0]).concat(partsOf(end)[0] === partsOf(start)[0] ? [] : holidays(partsOf(end)[0]))
        .filter(holiday => holiday.day >= start && holiday.day <= end && weekday(holiday.day) <= 5).length;
    const detail = `${spanText(start, end, ctx, _('from the {start} to the {end}, both included'))} · ${
        off === 0 ? _('no public holiday on a weekday') : fill(off === 1 ? _('{count} public holiday off') : _('{count} public holidays off'), {count: off})}`;
    const result = fill(new Intl.PluralRules(ctx.locale).select(days) === 'one' ? _('{count} working day') : _('{count} working days'),
        {count: days});
    return answer('jours-ouvres', {days}, result, detail);
}

// --- Public holidays --------------------------------------------------------------------------

// The holidays by name, folded, words joined by a space.
const HOLIDAY_NAMES = Object.freeze({
    'paques': 'easter', 'easter': 'easter', 'easter sunday': 'easter', 'dimanche de paques': 'easter',
    'lundi de paques': 'easter-monday', 'easter monday': 'easter-monday',
    'ascension': 'ascension', 'jeudi de l\' ascension': 'ascension', 'ascension day': 'ascension',
    'pentecote': 'pentecost', 'pentecost': 'pentecost', 'whitsun': 'pentecost', 'whit sunday': 'pentecost',
    'lundi de pentecote': 'whit-monday', 'whit monday': 'whit-monday', 'pentecost monday': 'whit-monday',
    'noel': 'christmas', 'christmas': 'christmas', 'christmas day': 'christmas',
    'jour de l\' an': 'new-year', 'nouvel an': 'new-year', 'new year': 'new-year', 'new year\' s day': 'new-year', 'new years day': 'new-year',
    'fete du travail': 'labour', 'may day': 'labour',
    'victoire': 'victory', 'fete de la victoire': 'victory', 'victory in europe day': 'victory', 've day': 'victory',
    'fete nationale': 'national', 'bastille day': 'national',
    'assomption': 'assumption', 'assumption': 'assumption', 'assumption day': 'assumption',
    'toussaint': 'all-saints', 'all saints day': 'all-saints', 'all saints\' day': 'all-saints',
    'armistice': 'armistice', 'armistice day': 'armistice',
});
const HOLIDAY_DATE_WORDS = set('date', 'quand', 'when', 'is', 'in', 'day', 'tombe', 'cette', 'annee', 'this', 'year', 'next', 'prochain',
    'prochaine', 'jour', 'quel', 'weekday', 'falls', 'fall', 'on', 'tombera', 'sera', 'est', 'jeudi', 'lundi', 'dimanche', 'thursday',
    'monday', 'sunday', 'what', 'which', 'fete', 'celebre', 'ferie', 'holiday');
const COUNT_WORDS = set('qui', 'tombent', 'un', 'ouvres', 'ouvre', 'ouvrables', 'weekday', 'tombant', 'tombent', 'falling', 'feries', 'ferie', 'jours', 'jour', 'holidays', 'holiday', 'public', 'bank', 'french', 'france', 'en',
    'semaine', 'in', 'week', 'weekdays', 'weekday', 'on', 'liste', 'list', 'cette', 'annee', 'this', 'year', 'tombent', 'fall');
const HOLIDAY_ASKED = set('date', 'quand', 'when', 'jour', 'day', 'quel', 'quelle', 'what', 'tombe', 'falls');
const COUNT_ASKED = set('feries', 'ferie', 'holidays');

function dayOfHoliday(key, year) {
    if (key === 'easter')
        return easter(year);
    if (key === 'pentecost')
        return easter(year) + 49 * DAY_MS;
    return holidays(year).find(holiday => holiday.key === key)?.day ?? null;
}

function holidayName(key, _) {
    return {
        'easter': _('Easter'), 'easter-monday': _('Easter Monday'), 'ascension': _('Ascension Day'), 'pentecost': _('Pentecost'),
        'whit-monday': _('Whit Monday'), 'christmas': _('Christmas'), 'new-year': _('New Year\'s Day'), 'labour': _('Labour Day'),
        'victory': _('Victory in Europe Day'), 'national': _('Bastille Day'), 'assumption': _('Assumption Day'),
        'all-saints': _('All Saints\' Day'), 'armistice': _('Armistice Day'),
    }[key];
}

function publicHolidays(tokens, ctx) {
    const years = ofType(tokens, 'year', 'num');
    const others = meaningful(tokens).filter(token => !years.includes(token));
    if (others.length > 0 || years.length > 1 || (years.length === 1 && years[0].type !== 'year'))
        return null;
    const year = years.length ? years[0].y : null;
    const {_} = ctx;
    // A holiday by its name: the words left, fillers taken off either end.
    const words = tokens.filter(token => token.type === 'word').map(token => token.w);
    const key = findHoliday(words, tokens);
    // "Noël 2026" alone is a name to look for; Easter, Ascension and Pentecost move, so they are asked as they are.
    const MOVABLE = new Set(['easter', 'easter-monday', 'ascension', 'pentecost', 'whit-monday']);
    if (key && (MOVABLE.has(key) || words.length > 1 || hasWord(tokens, HOLIDAY_ASKED))) {
        let day = dayOfHoliday(key, year ?? partsOf(ctx.today)[0]);
        if (year === null && day < ctx.today)
            day = dayOfHoliday(key, partsOf(ctx.today)[0] + 1);
        const other = key === 'easter' ? ` · ${fill(_('Easter Monday on {date}'), {date: dayAndMonth(day + DAY_MS, ctx)})}`
            : key === 'pentecost' ? ` · ${fill(_('Whit Monday on {date}'), {date: dayAndMonth(day + DAY_MS, ctx)})}` : '';
        const also = [{calc: 'jour-semaine', weekday: weekday(day)}];
        if (key === 'pentecost')
            also.push({calc: 'feries', date: iso(day + DAY_MS)});
        return answer('feries', {date: iso(day)}, longDate(day, ctx), holidayName(key, _) + other, {also});
    }
    // "prochain jour férié", "next public holiday".
    if (year === null && hasWord(tokens, set('prochain', 'next')) && onlyWords(tokens, set('prochain', 'next', 'jour', 'ferie', 'feries',
        'public', 'bank', 'holiday', 'holidays', 'french', 'france', 'quand', 'when', 'is', 'date', 'en'))) {
        const [now] = partsOf(ctx.today);
        const next = [...holidays(now), ...holidays(now + 1)].find(holiday => holiday.day >= ctx.today);
        const days = Math.round((next.day - ctx.today) / DAY_MS);
        return answer('feries', {date: iso(next.day)}, longDate(next.day, ctx),
            `${holidayName(next.key, _)} · ${days === 0 ? _('today') : fill(_('in {days}'), {days: count(days, 'day', ctx)})}`,
            {also: [{calc: 'jour-semaine', weekday: weekday(next.day)}]});
    }
    // "fériés" alone is as likely a name to look for: a year or a question makes it a calculation.
    if (!onlyWords(tokens, COUNT_WORDS) || !hasWord(tokens, COUNT_ASKED) || year === null && !hasWord(tokens, set('combien', 'many', 'cette', 'this')) &&
        !tokens.some(token => token.type === 'word' && token.w === 'combien'))
        return null;
    const of = year ?? partsOf(ctx.today)[0];
    const all = holidays(of);
    const onWeekdays = all.filter(holiday => weekday(holiday.day) <= 5).length;
    const result = fill(new Intl.PluralRules(ctx.locale).select(onWeekdays) === 'one'
        ? _('{count} public holiday on a weekday') : _('{count} public holidays on weekdays'), {count: onWeekdays});
    const detail = fill(_('of {total} in {year} · metropolitan France'), {total: all.length, year: of});
    // The next three to come (from today in this year, from the first one in another).
    const next = all.filter(holiday => holiday.day >= ctx.today && weekday(holiday.day) <= 5).slice(0, 3);
    const rows = next.map(holiday => ({result: formatDay(holiday.day, 'UTC', ctx.locale), detail: holidayName(holiday.key, _)}));
    const list = all.map(holiday => `${formatDay(holiday.day, 'UTC', ctx.locale, true)} : ${holidayName(holiday.key, _)}`).join('\n');
    return answer('feries', {count: onWeekdays}, result, detail, {rows, full: `${result} (${detail})\n${list}`});
}

function findHoliday(words, tokens) {
    // "date de pâques", "quand tombe l'ascension en 2028": the name is what is left once the words
    // around it are taken off, from either end.
    for (let start = 0; start < words.length; start++) {
        for (let end = words.length; end > start; end--) {
            const name = words.slice(start, end).join(' ');
            if (!Object.hasOwn(HOLIDAY_NAMES, name))
                continue;
            const around = [...words.slice(0, start), ...words.slice(end)];
            const aroundTokens = around.map(w => ({type: 'word', w}));
            if (onlyWords(aroundTokens, HOLIDAY_DATE_WORDS) && tokens.filter(token => token.type === 'word').length === words.length)
                return HOLIDAY_NAMES[name];
        }
    }
    return null;
}

/**
 * Reads tokens (phrase.js) as one of the calculations on dates, or null.
 *
 * @param {object[]} tokens
 * @param {object} ctx - see natural.js
 */
export function evaluateCalendar(tokens, ctx) {
    return workingDays(tokens, ctx) ?? daysBetween(tokens, ctx) ?? dayOfWeek(tokens, ctx) ?? weekNumber(tokens, ctx) ??
        shifted(tokens, ctx) ?? sinceDate(tokens, ctx) ?? publicHolidays(tokens, ctx);
}

/** A date typed alone, as a day ("25/12" also reads as a division): its day of the week, or null. */
export function bareDate(tokens, ctx) {
    return tokens.length === 1 && tokens[0].type === 'date' && tokens[0].numeric ? weekdayAnswer(tokens[0], ctx) : null;
}
