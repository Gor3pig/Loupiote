// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// What the user can say in a search of files beyond words, read in one place so that the
// sources of files (which ask the index) and the session (which scores their results) read the
// same text the same way:
//   "annual report"          a phrase: the words together, in this order
//   -draft, -"first draft"   an exclusion: not the files whose name has it
//   report last week         a time: files changed in it ("yesterday", "in March", "last 7 days"...)
//
// Pure: no index, no clock (the time now is given when a time is turned into dates). Only a
// time said with a word beside it counts, and a quoted phrase is never read as a time, so that
// a file called "today" or "last week" can still be found.

import {MONTHS, UNITS, dayIn, momentAt} from './datetime.js';
import {fold} from './text.js';

export const MAX_WORDS = 5;
export const MIN_WORD_LENGTH = 2;
const MAX_PHRASES = 2;
const MAX_EXCLUDED = 4;

// "a phrase" (closed or not, as typed so far), -"a phrase", or -word (a letter first, so that
// "-3" stays a number) at the start of a word.
const SYNTAX = /(^|\s)-"([^"]*)("?)|"([^"]*)("?)|(^|\s)-(\p{L}[\p{L}\p{N}]*)/gu;

const wordsOf = text => text.match(/[\p{L}\p{N}]+/gu) ?? [];

// ---- times ----

const NOT_WORD_BEFORE = '(?<![\\p{L}\\p{N}])';
const NOT_WORD_AFTER = '(?![\\p{L}\\p{N}])';
const bounded = source => new RegExp(`${NOT_WORD_BEFORE}(?:${source})${NOT_WORD_AFTER}`, 'u');

const UNIT = '(jours?|days?|semaines?|weeks?|mois|months?|ans?|annees?|years?)';
const MONTH = `(${Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|')})`;

// Each way to say a time, on folded text, with what it means; the first that matches is taken.
const TIMES = [
    [bounded('aujourd\'?hui|aujourd hui|today'), () => ({kind: 'day', offset: 0})],
    [bounded('hier|yesterday'), () => ({kind: 'day', offset: -1})],
    [bounded('cette semaine|this week'), () => ({kind: 'week', offset: 0})],
    [bounded('(?:la )?semaine (?:derniere|passee)|(?:the )?(?:last|previous) week'), () => ({kind: 'week', offset: -1})],
    [bounded('ce mois(?:[- ]ci)?|this month'), () => ({kind: 'month', offset: 0})],
    [bounded('(?:le )?mois (?:dernier|passe)|(?:the )?(?:last|previous) month'), () => ({kind: 'month', offset: -1})],
    [bounded('cette annee|this year'), () => ({kind: 'year', offset: 0})],
    [bounded('(?:l\'|l )?annee (?:derniere|passee)|(?:the )?(?:last|previous) year'), () => ({kind: 'year', offset: -1})],
    [bounded(`(?:les )?(\\d{1,3}) derniers? ${UNIT}`), m => ({kind: 'last', n: Number(m[1]), unit: UNITS[m[2]]})],
    [bounded(`(?:the )?(?:last|past) (\\d{1,3}) ${UNIT}`), m => ({kind: 'last', n: Number(m[1]), unit: UNITS[m[2]]})],
    [bounded(`depuis (\\d{1,3}) ${UNIT}`), m => ({kind: 'last', n: Number(m[1]), unit: UNITS[m[2]]})],
    [bounded(`(?:en|in) ${MONTH}(?: (\\d{4}))?`), m => ({kind: 'month-of', month: MONTHS[m[1]], year: m[2] ? Number(m[2]) : null})],
    [bounded('(?:en|in) (\\d{4})'), m => ({kind: 'year-of', year: Number(m[1])})],
];

const validTime = spec => {
    if (spec.kind === 'last')
        return spec.n >= 1 && spec.unit !== undefined;
    if (spec.kind === 'month-of')
        return spec.year === null || (spec.year >= 1990 && spec.year <= 2100);
    if (spec.kind === 'year-of')
        return spec.year >= 1990 && spec.year <= 2100;
    return true;
};

/**
 * The first time said in a text, and the text without it: {spec, rest}, or null.
 *
 * @param {string} text
 */
function takeTime(text) {
    const folded = fold(text);
    for (const [pattern, build] of TIMES) {
        const match = pattern.exec(folded);
        if (!match)
            continue;
        const spec = build(match);
        if (!validTime(spec))
            continue;
        // Same length as the text, so a position in it is a position in what was typed.
        return {spec, rest: `${text.slice(0, match.index)}${' '.repeat(match[0].length)}${text.slice(match.index + match[0].length)}`, span: [match.index, match.index + match[0].length]};
    }
    return null;
}

/**
 * What a search of files says.
 *
 * @typedef {object} FileSyntax
 * @property {string} rest - the words, as typed, without what is read below
 * @property {Array<{words: string[], closed: boolean}>} phrases - in the order typed; one not closed yet is still being typed
 * @property {string[]} exclude - folded words or phrases (one space between words)
 * @property {object | null} time - what time is said, for dateRange
 * @property {[number, number] | null} timeSpan - where it is said in the text typed, [start, end)
 */

/**
 * Reads a search of files.
 *
 * @param {string} raw
 * @returns {FileSyntax}
 */
export function readFileSyntax(raw) {
    const phrases = [];
    const exclude = [];
    const leave = item => {
        if (exclude.length < MAX_EXCLUDED && !exclude.includes(item))
            exclude.push(item);
    };
    let rest = raw.replace(SYNTAX, (match, lead1, excluded, _closedExcluded, phrase, closed, lead2, word) => {
        if (word !== undefined) {
            leave(fold(word));
            return `${lead2}${' '.repeat(match.length - lead2.length)}`;
        }
        const words = wordsOf(excluded ?? phrase).slice(0, MAX_WORDS);
        if (words.length > 0) {
            if (excluded !== undefined)
                leave(fold(words.join(' ')));
            else if (phrases.length < MAX_PHRASES && words.join('').length >= MIN_WORD_LENGTH)
                phrases.push({words, closed: closed === '"'});
        }
        return `${lead1 ?? ''}${' '.repeat(match.length - (lead1 ?? '').length)}`;
    });
    let time = null;
    let timeSpan = null;
    const taken = takeTime(rest);
    // A time is read only beside something to search for.
    if (taken && (phrases.length > 0 || wordsOf(taken.rest).length > 0)) {
        time = taken.spec;
        rest = taken.rest;
        timeSpan = taken.span;
    }
    return {rest, phrases, exclude, time, timeSpan};
}

/**
 * The text typed with the words of its time between quotes, which makes them words to search for
 * (what leaving the time out means): "photos last week" becomes 'photos "last week"'.
 *
 * @param {string} raw
 */
export function quoteTime(raw) {
    const {timeSpan} = readFileSyntax(raw);
    if (!timeSpan)
        return raw;
    const [start, end] = timeSpan;
    return `${raw.slice(0, start)}"${raw.slice(start, end)}"${raw.slice(end)}`;
}

/**
 * What is typed without the words of its time, or null when it has none ("photos last week" gives
 * "photos"): the search the time narrows down.
 *
 * @param {string} raw
 */
export function withoutTime(raw) {
    const {timeSpan} = readFileSyntax(raw);
    if (!timeSpan)
        return null;
    const [start, end] = timeSpan;
    return `${raw.slice(0, start)} ${raw.slice(end)}`.replace(/\s+/g, ' ').trim();
}

/**
 * The text the results are matched against: the words and the words of the phrases.
 *
 * @param {FileSyntax} syntax
 */
export function matchTextOf(syntax) {
    return [syntax.rest, ...syntax.phrases.map(phrase => phrase.words.join(' '))].join(' ').replace(/\s+/g, ' ').trim();
}

/** Whether a search says more than words: a phrase, an exclusion or a time. */
export function hasSyntax(syntax) {
    return syntax.phrases.length > 0 || syntax.exclude.length > 0 || syntax.time !== null;
}

// A calendar day [year, month, day] put right when the day or the month is out of range.
function normalDay([year, month, day]) {
    const date = new Date(Date.UTC(year, month - 1, day));
    return [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
}

const addDays = ([year, month, day], days) => normalDay([year, month, day + days]);
const addMonths = ([year, month, day], months) => normalDay([year, month + months, day]);

/**
 * The moments a time says, in a time zone, as a half-open range of milliseconds: from midnight of
 * the first day up to, not including, midnight after the last. Weeks begin on Monday.
 *
 * @param {object} time - see FileSyntax
 * @param {number} now - milliseconds
 * @param {string} zone
 * @returns {{from: number, to: number} | null}
 */
export function dateRange(time, now, zone) {
    if (!time)
        return null;
    let today;
    try {
        today = dayIn(zone, now);
    } catch {
        return null;
    }
    const [year, month] = today;
    let first;
    let after;
    switch (time.kind) {
    case 'day':
        first = addDays(today, time.offset);
        after = addDays(first, 1);
        break;
    case 'week': {
        const sinceMonday = (new Date(Date.UTC(...[today[0], today[1] - 1, today[2]])).getUTCDay() + 6) % 7;
        first = addDays(today, -sinceMonday + 7 * time.offset);
        after = addDays(first, 7);
        break;
    }
    case 'month':
        first = [year, month + time.offset, 1];
        after = [year, month + time.offset + 1, 1];
        break;
    case 'year':
        first = [year + time.offset, 1, 1];
        after = [year + time.offset + 1, 1, 1];
        break;
    case 'last':
        first = time.unit === 'day' ? addDays(today, -time.n)
            : time.unit === 'week' ? addDays(today, -7 * time.n)
                : time.unit === 'month' ? addMonths(today, -time.n)
                    : addMonths(today, -12 * time.n);
        after = addDays(today, 1);
        break;
    case 'month-of': {
        // Without a year: the latest such month that has begun.
        const when = time.year ?? (time.month > month ? year - 1 : year);
        first = [when, time.month, 1];
        after = [when, time.month + 1, 1];
        break;
    }
    case 'year-of':
        first = [time.year, 1, 1];
        after = [time.year + 1, 1, 1];
        break;
    default:
        return null;
    }
    // Nothing was changed before 1970, and the index reads no earlier date: "last 999 years" starts there.
    const from = Math.max(0, momentAt(zone, normalDay(first), 0, 0));
    const to = momentAt(zone, normalDay(after), 0, 0);
    return Number.isFinite(from) && Number.isFinite(to) && from < to ? {from, to} : null;
}
