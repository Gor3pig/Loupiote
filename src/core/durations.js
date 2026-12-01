// SPDX-FileCopyrightText: 2026 Luciole contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Hours and durations asked in a sentence, worked out here:
//   "combien d'heures entre 13h45 et 18h30"   the time between two times (past midnight if need be)
//   "13h45 + 2h30", "dans 3 h"                 the time then
//   "1h20 + 45 min + 2h"                        a sum of durations
//   "1,75 h", "4h45 en décimal"                decimal hours and hours and minutes
//   "jusqu'à 18h"                               the time left until then
//   "25 % de 8 h", "7h30 x 5", "37h30 / 5"     a part or a multiple of a duration
// The whole sentence must be understood: a word that is not one of these calculations' leaves it
// to the search. Pure: the time now, the place and the language are given.

import {fill, formatTime, momentAt} from './datetime.js';
import {hasWord, meaningful, ofType, onlyWords, onlyWordsOr} from './phrase.js';

const DAY_MINUTES = 24 * 60;

const isDuration = token => ['hm', 'min', 'dec'].includes(token.type);
const minutesOf = token => (token.type === 'hm' ? token.h * 60 + token.m : token.minutes);
// A time of the day: "24h" is not one, "13h45" is.
const isClock = token => token.type === 'hm' && token.h <= 23 && token.m <= 59 && !token.spelled;

const set = (...words) => new Set(words);

/** "4 h 45 min", "8 h", "45 min", "4 h 05 min": a number of minutes, rounded to the minute. */
export function formatDuration(minutes, locale) {
    const whole = Math.round(Math.abs(minutes));
    const [hours, rest] = [Math.floor(whole / 60), whole % 60];
    const sign = minutes < 0 && whole > 0 ? '−' : '';
    if (hours === 0)
        return `${sign}${rest} min`;
    const h = new Intl.NumberFormat(locale).format(hours);
    return rest === 0 ? `${sign}${h} h` : `${sign}${h} h ${String(rest).padStart(2, '0')} min`;
}

/** "16:15" (or "4:15 PM" in a language that counts to 12), from minutes in the day. */
export function formatClock(minutes, locale) {
    const inDay = ((Math.round(minutes) % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
    return formatTime(Date.UTC(2000, 0, 1, Math.floor(inDay / 60), inDay % 60), 'UTC', locale);
}

const hhmm = minutes => {
    const inDay = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
    return `${String(Math.floor(inDay / 60)).padStart(2, '0')}:${String(inDay % 60).padStart(2, '0')}`;
};

const plainNumber = (value, locale) => new Intl.NumberFormat(locale, {maximumFractionDigits: 2}).format(value);
const minutesText = (minutes, locale) => `${new Intl.NumberFormat(locale).format(Math.round(minutes))} min`;

// "le lendemain", "la veille", "dans 2 jours": the day of a time, from today.
function dayAfter(offset, _) {
    if (offset === 0)
        return '';
    if (offset === 1)
        return _('the next day');
    if (offset === -1)
        return _('the day before');
    return fill(offset > 0 ? _('{count} days later') : _('{count} days before'), {count: Math.abs(offset)});
}

const answer = (calc, fields, result, detail, extra = {}) => ({kind: 'time', calc, answer: {calc, ...fields}, result, detail, full: `${detail} = ${result}`, ...extra});

// --- The time between two times ---------------------------------------------------------------

const GAP_WORDS = set('commence', 'fini', 'termine', 'finished', 'started', 'start', 'finish', 'garde', 'nuit', 'service', 'shift', 'journee', 'reunion', 'cours', 'match', 'film', 'jai', 'bosse', 'quoi', 'tout', 'travaille', 'boulot', 'worked', 'boss', 'duration', 'entre', 'between', 'from', 'to', 'jusqu\'', 'heures', 'heure', 'minutes', 'minute', 'temps', 'duree',
    'ecart', 'difference', 'long', 'hours', 'time', 'until', 'till', 'le', 'on', 'travaillees', 'travaille', 'travail', 'worked',
    'work', 'lendemain', 'next', 'day', 'il', 'passe', 'passes', 'total', 'elapsed', 'ecoule', 'ecoulees', 'shift', 'journee');
// The words that join two times: "9h à 17h", "13:45 to 18:30".
const GAP_JOIN = set('vers', 'a', 'au', 'to', 'jusqu\'', 'until', 'till', 'et', 'and');
const GAP_ASKED = set('entre', 'between', 'from', 'heures', 'minutes', 'temps', 'duree', 'ecart', 'difference', 'long', 'hours', 'time');

function gapBetween(tokens, ctx) {
    const kept = meaningful(tokens);
    const times = ofType(kept, 'hm');
    const ops = ofType(kept, 'op');
    const dates = ofType(kept, 'date');
    // (A sum is not a gap: "additionner 2h10 et 3h55".)
    if (hasWord(tokens, set('additionner', 'additionne', 'somme', 'total', 'add', 'sum', 'ajouter', 'ajoute', 'cumul', 'cumuler')))
        return null;
    if (times.length !== 2 || !times.every(isClockOrSaid) || kept.length !== 2 + ops.length + dates.length || dates.length > 1)
        return null;
    if (ops.length > 1 || (ops.length === 1 && (ops[0].op !== '-' || kept[1] !== ops[0] || times.some(token => token.spelled))))
        return null;
    const joined = ops.length === 0 && tokens.slice(tokens.indexOf(times[0]) + 1, tokens.indexOf(times[1])).some(token => token.type === 'word' && GAP_JOIN.has(token.w));
    // (A name of the thing is allowed only when the question is clear: "combien d'heures", "ça fait quoi".)
    const slack = hasWord(tokens, set('combien', 'heures', 'minutes', 'temps', 'duree', 'how', 'long', 'hours', 'quoi', 'ca')) ? 2 : 0;
    if (!onlyWordsOr(tokens, GAP_WORDS, slack) || !(hasWord(tokens, GAP_ASKED) || joined || tokens[0].type === 'word' && ['de', 'du'].includes(tokens[0].w)))
        return null;
    const [from, to] = times.map(token => token.h * 60 + token.m);
    let minutes = ((to - from) % DAY_MINUTES + DAY_MINUTES) % DAY_MINUTES;
    const nextDay = to < from;
    const {locale, _} = ctx;
    let detail = fill(nextDay ? _('from {start} to {end} the next day') : _('from {start} to {end}'),
        {start: formatClock(from, locale), end: formatClock(to, locale)});
    if (dates.length === 1) {
        // On a given day, the time really gone by: a change of the clocks that night counts.
        const day = ctx.dateOf(dates[0]);
        if (!day)
            return null;
        const start = momentAt(ctx.zone, day, Math.floor(from / 60), from % 60);
        const next = new Date(Date.UTC(day[0], day[1] - 1, day[2] + (nextDay ? 1 : 0)));
        const end = momentAt(ctx.zone, [next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate()], Math.floor(to / 60), to % 60);
        const real = Math.round((end - start) / 60000);
        if (real !== minutes)
            detail += ` · ${_('the clocks change that night')}`;
        minutes = real;
        detail += ` · ${ctx.dayName(day)}`;
    }
    detail += ` · ${minutesText(minutes, locale)}`;
    return answer('ecart-heures', {minutes}, formatDuration(minutes, locale), detail);
}

// A time typed as a time of the day ("13h45", "9 am", "midi"), or as hours with a unit ("10 heures").
const isClockOrSaid = token => token.type === 'hm' && token.h <= 24 && token.m <= 59;

// --- Times and durations added up -------------------------------------------------------------

const SUM_WORDS = set('duree', 'totale', 'total', 'durees', 'arrivee', 'arrive', 'arrival', 'arrives', 'pars', 'partir', 'leave', 'leaving', 'roule', 'drive', 'mets', 'total', 'somme', 'add', 'additionne', 'additionner', 'additionnes', 'sum', 'travail', 'work', 'of', 'heures',
    'hours', 'minutes', 'temps', 'duree', 'durees', 'durations', 'pause', 'break', 'dejeuner', 'lunch', 'repas', 'trajet', 'route',
    'vol', 'flight', 'drive', 'depart', 'departure', 'debut', 'start', 'reunion', 'meeting', 'up', 'cumul', 'cumule');
const SUM_ASKED = set('total', 'somme', 'add', 'additionne', 'additionner', 'sum');
const TIME_ASKED = set('heure', 'time');

function addedUp(tokens, ctx) {
    const kept = meaningful(tokens);
    if (kept.length < 2 || !kept.every(token => isDuration(token) || token.type === 'op' && ['+', '-'].includes(token.op)))
        return null;
    // Terms and signs: "a + b - c", or "a b c" after "somme", "total", "add" (all added).
    const terms = [];
    let sign = 1;
    let expectTerm = true;
    for (const token of kept) {
        if (token.type === 'op') {
            if (expectTerm)
                return null;
            sign = token.op === '+' ? 1 : -1;
            expectTerm = true;
        } else {
            if (!expectTerm && !hasWord(tokens, SUM_ASKED))
                return null;
            if (!expectTerm && sign !== 1)
                return null;
            terms.push([sign, token]);
            expectTerm = false;
        }
    }
    if (expectTerm || terms.length < 2 || !onlyWords(tokens, new Set([...SUM_WORDS, ...TIME_ASKED])))
        return null;
    const total = terms.reduce((sum, [s, token]) => sum + s * minutesOf(token), 0);
    const first = terms[0][1];
    const {locale, _} = ctx;
    const saidWith = clockFirst => terms.map(([s, token], i) =>
        `${i === 0 ? '' : s > 0 ? ' + ' : ' − '}${i === 0 && clockFirst ? formatClock(minutesOf(token), locale) : formatDuration(minutesOf(token), locale)}`).join('');
    // Read as a time of the day: the first term is one, the others are durations.
    const asTime = isClock(first) && !hasWord(tokens, SUM_ASKED) ? (() => {
        const minutes = minutesOf(first) + terms.slice(1).reduce((sum, [s, token]) => sum + s * minutesOf(token), 0);
        return {calc: 'heure-plus-duree', time: hhmm(minutes), day_offset: Math.floor(minutes / DAY_MINUTES), minutes};
    })() : null;
    // Read as durations: nothing in it is a time of the day only, and the total is not below zero.
    const asSum = !first.clock && !hasWord(tokens, TIME_ASKED) && total >= 0 ? {calc: 'somme-durees', minutes: total} : null;
    if (!asTime && !asSum)
        return null;
    // Both make sense ("13h45 + 2h30", "3h15 + 2h50"): a time of the day when the first term looks
    // like one (from 7 in the morning, or "13:45"), a sum of durations otherwise.
    const timeFirst = asTime && (!asSum || (terms.length === 2 && (first.colon || first.h >= 7)));
    if (timeFirst) {
        const when = dayAfter(asTime.day_offset, _);
        let detail = saidWith(true) + (when ? ` · ${when}` : '');
        if (asSum && (asTime.minutes < 0 || asTime.minutes >= DAY_MINUTES))
            detail += ` · ${fill(_('as a duration: {duration}'), {duration: formatDuration(total, locale)})}`;
        return answer('heure-plus-duree', {time: asTime.time, day_offset: asTime.day_offset}, formatClock(asTime.minutes, locale), detail,
            {also: asSum ? [asSum] : []});
    }
    let detail = `${saidWith(false)} · ${minutesText(total, locale)}`;
    if (asTime && (asTime.minutes < 0 || asTime.minutes >= DAY_MINUTES))
        detail += ` · ${fill(_('as a time: {time}'), {time: formatClock(asTime.minutes, locale)})}`;
    return answer('somme-durees', {minutes: total}, formatDuration(total, locale), detail,
        {also: asTime ? [{calc: 'heure-plus-duree', time: asTime.time, day_offset: asTime.day_offset}] : []});
}

// --- A while before or after a time ---------------------------------------------------------

const AROUND_WORDS = set('apres', 'after', 'avant', 'before', 'heure', 'time', 'sera', 'il', 'sera-t-il');

function aroundTime(tokens, ctx) {
    const kept = meaningful(tokens);
    if (kept.length !== 2 || !isDuration(kept[0]) || !isClock(kept[1]) || !onlyWords(tokens, AROUND_WORDS))
        return null;
    const between = tokens.slice(tokens.indexOf(kept[0]) + 1, tokens.indexOf(kept[1])).filter(token => token.type === 'word').map(token => token.w);
    const sign = between.some(word => ['apres', 'after'].includes(word)) ? 1 : between.some(word => ['avant', 'before'].includes(word)) ? -1 : 0;
    if (sign === 0)
        return null;
    const minutes = minutesOf(kept[1]) + sign * minutesOf(kept[0]);
    const offset = Math.floor(minutes / DAY_MINUTES);
    const {locale, _} = ctx;
    const when = dayAfter(offset, _);
    const detail = `${formatClock(minutesOf(kept[1]), locale)} ${sign > 0 ? '+' : '−'} ${formatDuration(minutesOf(kept[0]), locale)}${when ? ` · ${when}` : ''}`;
    return answer('heure-plus-duree', {time: hhmm(minutes), day_offset: offset}, formatClock(minutes, locale), detail);
}

// --- A time of departure and a length of trip ---------------------------------------------

const TRIP_CUES = set('pars', 'partir', 'depart', 'leave', 'leaving', 'roule', 'drive', 'driving', 'trajet', 'vol', 'flight', 'route', 'marche', 'walk', 'trip', 'dure', 'lasts');
const ARRIVAL_WORDS = set('heure', 'time', 'arrivee', 'arrive', 'arrival', 'arrives', 'sera', 'il', 'quelle', 'si', 'je', 'et', 'and', 'what', 'will', 'be', 'it', 'a', 'at', 'for', 'then',
    'mets', 'prend', 'prends', 'took', 'take', 'takes', 'dure', 'pour', 'of', 'long', 'pars', 'roule', 'drive', 'leave', 'start', 'commence', 'depart', 'trajet');

function departure(tokens, ctx) {
    const kept = meaningful(tokens);
    if (kept.length !== 2 || !isClock(kept[0]) || !isDuration(kept[1]) || kept[1].type === 'dec' || !hasWord(tokens, TRIP_CUES) || !onlyWords(tokens, ARRIVAL_WORDS))
        return null;
    const minutes = minutesOf(kept[0]) + minutesOf(kept[1]);
    const offset = Math.floor(minutes / DAY_MINUTES);
    const {locale, _} = ctx;
    const when = dayAfter(offset, _);
    return answer('heure-plus-duree', {time: hhmm(minutes), day_offset: offset}, formatClock(minutes, locale),
        `${formatClock(minutesOf(kept[0]), locale)} + ${formatDuration(minutesOf(kept[1]), locale)}${when ? ` · ${when}` : ''}`);
}

// --- The time in a while ----------------------------------------------------------------------

const IN_WORDS = set('dans', 'in', 'heure', 'time', 'sera-t-il', 'il', 'sera', 'from', 'now', 'today', 'partir', 'maintenant');

function timeIn(tokens, ctx) {
    const kept = meaningful(tokens);
    const at = tokens.findIndex(token => token.type === 'word' && ['dans', 'in'].includes(token.w));
    // "3 hours from now", "dans 2 h à partir de maintenant".
    const fromNow = hasWord(tokens, set('from', 'partir')) && hasWord(tokens, set('now', 'maintenant'));
    if (at < 0 && !fromNow || kept.length < 1 || !kept.every(isDuration) || !onlyWords(tokens, IN_WORDS))
        return null;
    // The durations come after "dans": "dans 1 h 30", "in 2 hours".
    if (!fromNow && tokens.findIndex(isDuration) < at)
        return null;
    const added = kept.reduce((sum, token) => sum + minutesOf(token), 0);
    if (added <= 0 || added > 100 * DAY_MINUTES)
        return null;
    const minutes = ctx.nowMinutes + added;
    const offset = Math.floor(minutes / DAY_MINUTES);
    const {locale, _} = ctx;
    const when = dayAfter(offset, _);
    const detail = fill(_('in {duration} (it is {time})'), {duration: formatDuration(added, locale), time: formatClock(ctx.nowMinutes, locale)}) +
        (when ? ` · ${when}` : '');
    return answer('heure-plus-duree', {time: hhmm(minutes), day_offset: offset}, formatClock(minutes, locale), detail);
}

// --- The time left until a time ---------------------------------------------------------------

const LEFT_WORDS = set('plus', 'que', 'encore', 'countdown', 'to', 'quoi', 'il', 'me', 'reste', 'avant', 'compte', 'rebours', 'countdown', 'encore', 'still', 'left', 'remaining', 'remains', 'jusqu\'', 'jusqua', 'avant', 'until', 'till', 'before', 'reste', 'restant', 'left', 'temps', 'minutes',
    'heures', 'long', 'dans', 'time', 'hours');
const LEFT_ASKED = set('countdown', 'quoi', 'rebours', 'jusqu\'', 'jusqua', 'avant', 'until', 'till', 'before', 'reste', 'restant', 'left');

function timeLeft(allTokens, ctx) {
    // ("plus que" is not a plus.)
    const tokens = allTokens.filter(token => !(token.type === 'op' && token.op === '+'));
    const kept = meaningful(tokens);
    if (kept.length !== 1 || !isClockOrSaid(kept[0]) || kept[0].h > 23 || !onlyWords(tokens, LEFT_WORDS))
        return null;
    const asked = hasWord(tokens, LEFT_ASKED) || hasWord(tokens, set('dans')) && hasWord(tokens, set('temps'));
    if (!asked)
        return null;
    const target = kept[0].h * 60 + kept[0].m;
    const tomorrow = target < ctx.nowMinutes;
    // In time really gone by: tonight's change of the clocks counts.
    const day = tomorrow ? ctx.tomorrowParts : ctx.todayParts;
    const minutes = Math.max(0, Math.round((momentAt(ctx.zone, day, kept[0].h, kept[0].m) - ctx.now) / 60000));
    const {locale, _} = ctx;
    const detail = fill(tomorrow ? _('until {time}, tomorrow') : _('until {time}, today'), {time: formatClock(target, locale)});
    return answer('temps-restant', {minutes}, formatDuration(minutes, locale), `${detail} · ${minutesText(minutes, locale)}`);
}

// --- Decimal hours ----------------------------------------------------------------------------

const DECIMAL_WORDS = set('=', 'hh', 'mm', 'hm', 'convertis', 'transforme', 'passe', 'convertit', 'mets', 'vers', 'heures', 'heure', 'minutes', 'h', 'min', 'hours', 'hour', 'in', 'as', 'c\'', 'decimal', 'decimale',
    'decimales', 'decimaux', 'centiemes', 'centieme', 'decimals', 'convertir', 'convert', 'conversion', 'to', 'into', 'mn', 'hh',
    'mm', 'format', 'sexagesimal', 'sexagesimales');
const DECIMAL_ASKED = set('decimal', 'decimale', 'decimales', 'decimaux', 'centiemes', 'centieme', 'decimals');

function decimalHours(tokens, ctx) {
    // (A "=" and the "?" after it say nothing: "1h10 = ? h".)
    const equals = hasWord(tokens, set('='));
    const kept = meaningful(tokens.filter(token => !(token.type === 'op' && token.op === '=')));
    if (kept.length !== 1 || !onlyWords(tokens, DECIMAL_WORDS))
        return null;
    const {locale} = ctx;
    const [token] = kept;
    if (token.type === 'dec' && (!hasWord(tokens, DECIMAL_ASKED) || hasWord(tokens, set('hh', 'mm', 'hm')))) {
        const minutes = Math.round(token.minutes);
        return answer('heures-decimales', {minutes}, formatDuration(minutes, locale), `${plainNumber(token.hours, locale)} h · ${minutesText(minutes, locale)}`);
    }
    if (token.type === 'hm' && (hasWord(tokens, DECIMAL_ASKED) || equals && hasWord(tokens, set('h')))) {
        const minutes = minutesOf(token);
        return answer('heures-decimales', {minutes}, `${plainNumber(minutes / 60, locale)} h`, `${formatDuration(minutes, locale)} · ${minutesText(minutes, locale)}`);
    }
    return null;
}

// --- A part or a multiple of a duration -------------------------------------------------------

const SHARE_WORDS = set('duree', 'durations', 'divise', 'divisez', 'divide', 'multiplier', 'multiplie', 'multiply', 'by', 'temps', 'quel', 'font', 'quelle', 'combien', 'fait', 'vaut', 'ca', 'par', 'by', 'of', 'moitie', 'half', 'tiers', 'third', 'quart', 'quarter', 'deux', 'trois', 'two',
    'three', 'tiers', 'thirds', 'quarts', 'quarters', 'pourcent', 'percent', 'pour', 'cent');
// "la moitié de 3 h", "two thirds of 9 h": the part said in words.
const FRACTIONS = [[['trois', 'quarts'], 0.75], [['three', 'quarters'], 0.75], [['deux', 'tiers'], 2 / 3], [['two', 'thirds'], 2 / 3],
    [['moitie'], 0.5], [['half'], 0.5], [['tiers'], 1 / 3], [['third'], 1 / 3], [['quart'], 0.25], [['quarter'], 0.25]];

function partOf(allTokens, ctx) {
    // The verb first: "divise 5h par 4", "multiplier 0h50 par 6".
    const verb = ['divise', 'divisez', 'divide', 'multiplier', 'multiplie', 'multiply'].find(word => hasWord(allTokens, set(word)));
    const sign = verb && ['divise', 'divisez', 'divide'].includes(verb) ? '/' : 'x';
    const tokens = verb && meaningful(allTokens).length === 2 && isDuration(meaningful(allTokens)[0]) && meaningful(allTokens)[1].type === 'num'
        ? [meaningful(allTokens)[0], {type: 'op', op: sign}, meaningful(allTokens)[1]] : allTokens;
    const kept = meaningful(tokens);
    if (kept.length < 1 || kept.length > 3 || !onlyWords(tokens, SHARE_WORDS))
        return null;
    const {locale} = ctx;
    let minutes;
    let said;
    const words = tokens.filter(token => token.type === 'word').map(token => token.w);
    const fraction = kept.length === 1 && isDuration(kept[0]) ? FRACTIONS.find(([name]) => name.every(word => words.includes(word))) : null;
    if (kept.length === 2 && kept[0].type === 'num' && hasWord(tokens, set('pourcent', 'percent')) && isDuration(kept[1]))
        kept[0] = {type: 'pct', v: kept[0].v};
    if (fraction && fraction[0].length + 2 >= words.length) {
        minutes = minutesOf(kept[0]) * fraction[1];
        said = `${plainNumber(fraction[1], locale)} × ${formatDuration(minutesOf(kept[0]), locale)}`;
    } else if (kept.length === 2 && kept[0].type === 'pct' && isDuration(kept[1])) {
        minutes = minutesOf(kept[1]) * kept[0].v / 100;
        said = `${plainNumber(kept[0].v, locale)} % × ${formatDuration(minutesOf(kept[1]), locale)}`;
    } else if (kept.length === 3 && kept[1].type === 'op' && ['x', '/'].includes(kept[1].op)) {
        const [a, op, b] = kept;
        if (isDuration(a) && b.type === 'num' && b.v > 0) {
            minutes = op.op === 'x' ? minutesOf(a) * b.v : minutesOf(a) / b.v;
            said = `${formatDuration(minutesOf(a), locale)} ${op.op === 'x' ? '×' : '÷'} ${plainNumber(b.v, locale)}`;
        } else if (op.op === 'x' && a.type === 'num' && isDuration(b)) {
            minutes = minutesOf(b) * a.v;
            said = `${plainNumber(a.v, locale)} × ${formatDuration(minutesOf(b), locale)}`;
        }
    }
    if (minutes === undefined || !Number.isFinite(minutes) || minutes > 1e7)
        return null;
    return answer('pourcentage-durees', {minutes}, formatDuration(minutes, locale), `${said} · ${minutesText(minutes, locale)}`);
}

/**
 * Reads tokens (phrase.js) as one of the calculations on hours and durations, or null.
 *
 * @param {object[]} tokens
 * @param {object} ctx - see natural.js
 */
export function evaluateDurations(tokens, ctx) {
    return gapBetween(tokens, ctx) ?? timeLeft(tokens, ctx) ?? timeIn(tokens, ctx) ?? departure(tokens, ctx) ?? aroundTime(tokens, ctx) ?? decimalHours(tokens, ctx) ??
        partOf(tokens, ctx) ?? addedUp(tokens, ctx);
}
