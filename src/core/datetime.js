// SPDX-FileCopyrightText: 2026 Luciole contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Dates and time zones typed in the search field, worked out here with the time zones of the
// system (through Intl), offline:
//   "heure à Tokyo", "time in New York"        the time there now
//   "15h Tokyo", "3pm New York to London"       a time there, here (or in another city)
//   "dans 45 jours", "in 2 weeks", "il y a 3 jours"   the date then
//   "jours jusqu'au 25/12", "days until Dec 25"       how many days until then
// The words are read in French and in English whatever the language of the session; the answer
// is written in the session's. Pure: the time now, the place and the language are given.

import {fold} from './text.js';

// A longer text is not one of these.
const MAX_INPUT = 80;
const DAY_MS = 24 * 60 * 60 * 1000;
// How far a date may be: ten thousand days, some 27 years.
const MAX_DAYS = 10000;

// Cities whose name in French (or a usual name) is not the one of the time zone, folded. The
// others are found by the name of their time zone ("Tokyo", "New York", "Sao Paulo").
const CITY_ALIASES = Object.freeze({
    'londres': ['Europe/London', 'Londres'],
    'moscou': ['Europe/Moscow', 'Moscou'],
    'varsovie': ['Europe/Warsaw', 'Varsovie'],
    'vienne': ['Europe/Vienna', 'Vienne'],
    'lisbonne': ['Europe/Lisbon', 'Lisbonne'],
    'bruxelles': ['Europe/Brussels', 'Bruxelles'],
    'copenhague': ['Europe/Copenhagen', 'Copenhague'],
    'athenes': ['Europe/Athens', 'Athènes'],
    'prague': ['Europe/Prague', 'Prague'],
    'geneve': ['Europe/Zurich', 'Genève'],
    'zurich': ['Europe/Zurich', 'Zurich'],
    'le caire': ['Africa/Cairo', 'Le Caire'],
    'alger': ['Africa/Algiers', 'Alger'],
    'rabat': ['Africa/Casablanca', 'Rabat'],
    'pekin': ['Asia/Shanghai', 'Pékin'],
    'beijing': ['Asia/Shanghai', 'Beijing'],
    'singapour': ['Asia/Singapore', 'Singapour'],
    'seoul': ['Asia/Seoul', 'Séoul'],
    'delhi': ['Asia/Kolkata', 'Delhi'],
    'new delhi': ['Asia/Kolkata', 'New Delhi'],
    'bombay': ['Asia/Kolkata', 'Bombay'],
    'mumbai': ['Asia/Kolkata', 'Mumbai'],
    'jerusalem': ['Asia/Jerusalem', 'Jérusalem'],
    'montreal': ['America/Toronto', 'Montréal'],
    'quebec': ['America/Toronto', 'Québec'],
    'ottawa': ['America/Toronto', 'Ottawa'],
    'washington': ['America/New_York', 'Washington'],
    'boston': ['America/New_York', 'Boston'],
    'miami': ['America/New_York', 'Miami'],
    'san francisco': ['America/Los_Angeles', 'San Francisco'],
    'seattle': ['America/Los_Angeles', 'Seattle'],
    'mexico': ['America/Mexico_City', 'Mexico'],
    'rio': ['America/Sao_Paulo', 'Rio'],
    'rio de janeiro': ['America/Sao_Paulo', 'Rio de Janeiro'],
    'la reunion': ['Indian/Reunion', 'La Réunion'],
    'reunion': ['Indian/Reunion', 'La Réunion'],
    'tahiti': ['Pacific/Tahiti', 'Tahiti'],
    'utc': ['UTC', 'UTC'],
    'gmt': ['UTC', 'GMT'],
});

// The words around a time and a city, folded.
const TIME_IN = new Set(['heure', 'time']);
const PLACE_WORDS = new Set(['a', 'au', 'en', 'de', 'in', 'at']);
const TARGET_WORDS = new Set(['en', 'vers', 'to', 'in', '->', 'a']);
const UNTIL_WORDS = ['jusqu\'au', 'jusqu\'a', 'jusquau', 'jusqua', 'avant le', 'avant', 'until', 'till', 'to', 'before'];
export const UNITS = Object.freeze({
    jour: 'day', jours: 'day', j: 'day', day: 'day', days: 'day', d: 'day',
    semaine: 'week', semaines: 'week', sem: 'week', week: 'week', weeks: 'week', w: 'week',
    mois: 'month', month: 'month', months: 'month',
    an: 'year', ans: 'year', annee: 'year', annees: 'year', year: 'year', years: 'year',
});
export const MONTHS = Object.freeze({
    janvier: 1, janv: 1, january: 1, jan: 1, fevrier: 2, fevr: 2, fev: 2, february: 2, feb: 2,
    mars: 3, march: 3, mar: 3, avril: 4, avr: 4, april: 4, apr: 4, mai: 5, may: 5,
    juin: 6, june: 6, jun: 6, juillet: 7, juil: 7, july: 7, jul: 7, aout: 8, august: 8, aug: 8,
    septembre: 9, sept: 9, september: 9, sep: 9, octobre: 10, oct: 10, october: 10,
    novembre: 11, nov: 11, november: 11, decembre: 12, dec: 12, december: 12,
});

/**
 * The time zone a city's name means, as [zone, name to show], or null. The time zones known are
 * those of the system (Intl), found by their city ("Asia/Tokyo" is "tokyo").
 *
 * @param {string} name - folded
 * @param {string[]} zones - the time zones known
 */
export function zoneOfCity(name, zones) {
    if (typeof name !== 'string' || name === '')
        return null;
    if (Object.hasOwn(CITY_ALIASES, name))
        return [...CITY_ALIASES[name]];
    for (const zone of zones) {
        const city = zone.slice(zone.lastIndexOf('/') + 1).replaceAll('_', ' ');
        if (fold(city) === name)
            return [zone, city];
    }
    return null;
}

/** The time zones of the system, or [] when Intl cannot list them. */
export function systemZones() {
    try {
        return Intl.supportedValuesOf('timeZone');
    } catch {
        return [];
    }
}

/** Minutes ahead of UTC in a time zone at a moment ("UTC+05:30" is 330), or null. */
export function offsetMinutes(zone, ms) {
    let text;
    try {
        text = new Intl.DateTimeFormat('en-US', {timeZone: zone, timeZoneName: 'longOffset'})
            .formatToParts(new Date(ms)).find(part => part.type === 'timeZoneName')?.value;
    } catch {
        return null;
    }
    return parseOffset(text);
}

/**
 * Minutes ahead of UTC as Intl writes them: "GMT+05:30", or "GMT" alone for UTC itself (as some
 * versions write it; others write "GMT+00:00"). Null for anything else.
 */
export function parseOffset(text) {
    const match = /^(?:GMT|UTC)(?:([+-])(\d{2}):(\d{2}))?$/.exec(text ?? '');
    if (!match)
        return null;
    if (match[1] === undefined)
        return 0;
    return (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3]));
}

/** The calendar day of a moment in a time zone: [year, month, day]. */
export function dayIn(zone, ms) {
    const parts = new Intl.DateTimeFormat('en-US', {timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric'}).formatToParts(new Date(ms));
    const get = type => Number(parts.find(part => part.type === type)?.value);
    return [get('year'), get('month'), get('day')];
}

/**
 * The moment it is <hour>:<minute> on a calendar day in a time zone (the offset read at that moment,
 * twice, so that a change of the clocks that day is taken into account).
 */
export function momentAt(zone, [year, month, day], hour, minute) {
    const wall = Date.UTC(year, month - 1, day, hour, minute);
    let ms = wall - (offsetMinutes(zone, wall) ?? 0) * 60000;
    ms = wall - (offsetMinutes(zone, ms) ?? 0) * 60000;
    return ms;
}

/**
 * A time of day as typed: "15h", "15h30", "15 h 30", "15:30", "3pm", "3:30 pm". [hour, minute] or
 * null.
 *
 * @param {string} text - folded
 */
export function parseTime(text) {
    const compact = text.replace(/\s+/g, '');
    let match = /^(\d{1,2})h(\d{2})?$/.exec(compact) ?? /^(\d{1,2}):(\d{2})$/.exec(compact);
    if (match) {
        const [hour, minute] = [Number(match[1]), Number(match[2] ?? 0)];
        return hour <= 23 && minute <= 59 ? [hour, minute] : null;
    }
    match = /^(\d{1,2})(?::(\d{2}))?(am|pm)$/.exec(compact);
    if (match) {
        const [hour, minute] = [Number(match[1]), Number(match[2] ?? 0)];
        if (hour < 1 || hour > 12 || minute > 59)
            return null;
        return [(hour % 12) + (match[3] === 'pm' ? 12 : 0), minute];
    }
    return null;
}

/**
 * A calendar date as typed: "25/12", "25/12/2027", "25 décembre", "december 25", "dec 25 2027",
 * "2027-01-13". [year or null, month, day], or null. "12/25" is the 25th of December only when the
 * language of the session writes the month first.
 *
 * @param {string} text - folded
 * @param {boolean} monthFirst
 */
export function parseDate(text, monthFirst = false) {
    const words = text.replace(/,/g, ' ').trim().split(/\s+/);
    let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(words.join(''));
    if (match && words.length === 1)
        return validDate(Number(match[1]), Number(match[2]), Number(match[3]));
    match = /^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}))?$/.exec(words.join(''));
    if (match && words.length === 1) {
        const [a, b] = [Number(match[1]), Number(match[2])];
        const year = match[3] ? Number(match[3]) : null;
        // In the order of the language, else the other one when only it makes a date ("25/12").
        return validDate(year, monthFirst ? a : b, monthFirst ? b : a) ?? validDate(year, monthFirst ? b : a, monthFirst ? a : b);
    }
    const day = words.find(word => /^\d{1,2}(er|st|nd|rd|th)?$/.test(word));
    const month = words.find(word => Object.hasOwn(MONTHS, word.replace(/\.$/, '')));
    const year = words.find(word => /^\d{4}$/.test(word));
    if (!day || !month || words.length !== (year ? 3 : 2))
        return null;
    return validDate(year ? Number(year) : null, MONTHS[month.replace(/\.$/, '')], parseInt(day, 10));
}

function validDate(year, month, day) {
    if (month < 1 || month > 12 || day < 1)
        return null;
    // The days of that month, in a leap year when the year is not said (29 February is a date).
    const days = new Date(Date.UTC(year ?? 2024, month, 0)).getUTCDate();
    return day <= days ? [year, month, day] : null;
}

/** Fills "{name}" in a text with values. */
export function fill(text, values) {
    return text.replace(/\{(\w+)\}/g, (whole, name) => (Object.hasOwn(values, name) ? values[name] : whole));
}

// "8 h" or "5,5 h": a number of hours in the session's language.
function hours(minutes, locale) {
    return `${new Intl.NumberFormat(locale, {maximumFractionDigits: 2}).format(Math.abs(minutes) / 60)} h`;
}

/**
 * Reads a search text as a date or a time zone question.
 *
 * @param {string} text
 * @param {object} context
 * @param {number} context.now - the time now (ms since 1970)
 * @param {string} context.zone - the time zone here ("Europe/Paris")
 * @param {string} context.locale - the language to answer in ("fr-FR")
 * @param {string[]} [context.zones] - the time zones known (systemZones())
 * @param {(text: string) => string} [context.gettext]
 * @returns {{kind: 'time' | 'date', text: string, result: string, detail: string, full: string} | null}
 */
export function evaluateDateQuery(text, {now, zone, locale, zones = systemZones(), gettext = t => t}) {
    if (typeof text !== 'string' || !Number.isFinite(now) || typeof zone !== 'string')
        return null;
    const shown = text.trim().replace(/\s+/gu, ' ');
    if (shown === '' || shown.length > MAX_INPUT)
        return null;
    // (The typographic apostrophe is the usual one: "jusqu’au".)
    const query = fold(shown).replaceAll('\u2019', '\'').replace(/\s*->\s*/g, ' -> ');
    const ctx = {now, zone, locale, zones, _: gettext, shown};
    try {
        return timeIn(query, ctx) ?? timeConversion(query, ctx) ?? looseConversion(query, ctx) ?? relativeDate(query, ctx) ?? daysUntil(query, ctx);
    } catch {
        // A time zone Intl does not know after all, a date out of range: not one of these.
        return null;
    }
}

/** "07:00" in a language that counts to 24, "7:00 AM" in one that counts to 12. */
export function formatTime(ms, zone, locale) {
    const twelve = ['h11', 'h12'].includes(new Intl.DateTimeFormat(locale, {hour: 'numeric'}).resolvedOptions().hourCycle);
    return new Intl.DateTimeFormat(locale, {timeZone: zone, hour: twelve ? 'numeric' : '2-digit', minute: '2-digit'}).format(new Date(ms));
}

/** "mardi 9 mars" (and the year when asked), in a language. */
export function formatDay(ms, zone, locale, withYear = false) {
    return new Intl.DateTimeFormat(locale, {timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', ...withYear ? {year: 'numeric'} : {}}).format(new Date(ms));
}

function here(zone) {
    return zone.slice(zone.lastIndexOf('/') + 1).replaceAll('_', ' ');
}

// How the time there compares with the time here.
function gap(minutes, locale, _) {
    if (minutes === 0)
        return _('same time as here');
    return fill(minutes > 0 ? _('{hours} ahead of here') : _('{hours} behind here'), {hours: hours(minutes, locale)});
}

// "heure à Tokyo", "heure Tokyo", "time in Tokyo", "Tokyo time".
function timeIn(query, ctx) {
    const words = query.split(' ');
    let city;
    if (TIME_IN.has(words[0]))
        city = words.slice(PLACE_WORDS.has(words[1]) ? 2 : 1);
    else if (TIME_IN.has(words[words.length - 1]))
        city = words.slice(0, -1);
    else
        return null;
    const found = zoneOfCity(city.join(' '), ctx.zones);
    if (!found)
        return null;
    const [zone, name] = found;
    const {now, locale, _} = ctx;
    const time = formatTime(now, zone, locale);
    const diff = (offsetMinutes(zone, now) ?? 0) - (offsetMinutes(ctx.zone, now) ?? 0);
    const result = fill(_('{time} in {city}'), {time, city: name});
    const differentDay = dayIn(zone, now).join() !== dayIn(ctx.zone, now).join();
    const [th, tmin] = new Intl.DateTimeFormat('en-GB', {timeZone: zone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit'}).format(now).split(':');
    const [ty, tm, td] = dayIn(zone, now);
    const [hy, hm, hd] = dayIn(ctx.zone, now);
    const answer = {calc: 'fuseau-horaire', time: `${th}:${tmin}`, day_offset: Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(hy, hm - 1, hd)) / 86400000)};
    return {
        kind: 'time',
        text: ctx.shown,
        answer,
        result,
        detail: `${gap(diff, locale, _)} (${formatTime(now, ctx.zone, locale)})${differentDay ? ` · ${formatDay(now, zone, locale)}` : ''}`,
        full: `${result} (${formatDay(now, zone, locale)})`,
    };
}

// "15h Tokyo", "15h à Tokyo", "3pm in New York", "15h Tokyo en New York".
function timeConversion(query, ctx) {
    const words = query.split(' ');
    for (let cut = 1; cut <= Math.min(3, words.length - 1); cut++) {
        const time = parseTime(words.slice(0, cut).join(' '));
        if (!time)
            continue;
        let rest = words.slice(cut);
        if (PLACE_WORDS.has(rest[0]) && rest.length > 1)
            rest = rest.slice(1);
        // "<city> en <city>": every word that may separate them is tried, the whole rest first.
        const splits = [[rest, null]];
        rest.forEach((word, i) => {
            if (TARGET_WORDS.has(word) && i > 0 && i < rest.length - 1)
                splits.push([rest.slice(0, i), rest.slice(i + 1)]);
        });
        for (const [from, to] of splits) {
            const source = zoneOfCity(from.join(' '), ctx.zones);
            const target = to ? zoneOfCity(to.join(' '), ctx.zones) : [ctx.zone, here(ctx.zone)];
            if (source && target)
                return convertTime(time, source, target, to === null, ctx);
        }
    }
    return null;
}

const LOOSE_FILLER = new Set(['il', 'est', 'elle', 'quelle', 'quel', 'heure', 'heures', 'what', 'time', 'is', 'it', 'when', 'quand', 'in', 'a', 'au', 'en', 'to', 'vers', 'si', 'if', 'local',
    'the', 'then', 'ca', 'fait', 'at', 'et', 'and', 'cest', 'c\'', 'que', 'lorsque', 'lorsqu\'', 'will', 'be', 'sera', 'aura', 'there', 'la', 'alors', 'its', 'whats', 'what\'s', 'est-il', 'est-ce', 'de', 'du', 'des', 'd\'', 'maintenant', 'now', 'actuelle', 'actuel', 'current', 'currently', 'actuellement', 'right', 'convertir', 'convert', 'conversion',
    'decalage', 'clock', 'horloge', 'sur', 'ici', 'chez', 'moi', 'me', 'my', 'il\'', 'where', 'ou', 'which', 'quelle', 'time\'s', 'do', 'does', 'say', 'indique', 'affiche', 'marque', 'sont', 'are', 'tell']);
const NAMED_TIMES = Object.freeze({midi: [12, 0], noon: [12, 0], minuit: [0, 0], midnight: [0, 0]});
const LOOSE_WHEN = new Set(['quand', 'when', 'si', 'if', 'lorsque', 'lorsqu\'']);

// The cities of a few words as {source, target}-ordered pair, cut where both halves are a city.
function twoCities(list, zones) {
    for (let cut = 1; cut < list.length; cut++) {
        const first = zoneOfCity(list.slice(0, cut).join(' '), zones);
        const second = zoneOfCity(list.slice(cut).join(' '), zones);
        if (first && second)
            return [first, second];
    }
    return null;
}

// A sentence around a time and two cities, in any order: "il est 9h à Paris quelle heure à Tokyo",
// "heure à Londres quand il est 18h30 à Paris", "paris 23:00 to Sao Paulo". Every word must be a city
// or one of the little words that tie them: nothing else is read.
function looseConversion(query, ctx) {
    const spoken = query.replace(/[?,!]/g, ' ').split(' ').filter(word => word !== '');
    if (spoken.length > 14)
        return null;
    // "9 h 30", "3 pm", "midi": one word each.
    const words = [];
    for (let i = 0; i < spoken.length; i++) {
        let word = spoken[i];
        if (/^\d{1,2}$/.test(word) && ['h', 'am', 'pm'].includes(spoken[i + 1])) {
            word += spoken[++i];
            if (word.endsWith('h') && /^\d{2}$/.test(spoken[i + 1] ?? ''))
                word += spoken[++i];
        }
        words.push(word);
    }
    const clock = word => parseTime(word) ?? NAMED_TIMES[word] ?? null;
    const at = words.map((word, i) => (clock(word) ? i : -1)).filter(i => i >= 0);
    if (at.length === 0) {
        // No time said: what time it is over there now ("quelle heure est-il à Tokyo maintenant").
        const kept = words.filter(word => !LOOSE_FILLER.has(word));
        return words.some(word => TIME_IN.has(word)) && kept.length > 0 && zoneOfCity(kept.join(' '), ctx.zones) ? timeIn(`heure ${kept.join(' ')}`, ctx) : null;
    }
    if (at.length !== 1)
        return null;
    const time = clock(words[at[0]]);
    const side = list => {
        // The little words are dropped; a "when" after the cities says that side is the target.
        const kept = [];
        let marker = false;
        for (const word of list) {
            if (LOOSE_WHEN.has(word) && kept.length > 0)
                marker = true;
            if (!LOOSE_FILLER.has(word))
                kept.push(word);
        }
        return {kept, marker};
    };
    const left = side(words.slice(0, at[0]));
    const right = side(words.slice(at[0] + 1));
    let source;
    let target;
    if (left.kept.length && right.kept.length) {
        const a = zoneOfCity(left.kept.join(' '), ctx.zones);
        const b = zoneOfCity(right.kept.join(' '), ctx.zones);
        if (!a || !b)
            return null;
        [source, target] = left.marker ? [b, a] : [a, b];
    } else {
        const pair = twoCities(left.kept.length ? left.kept : right.kept, ctx.zones);
        if (!pair)
            return null;
        [source, target] = pair;
    }
    if (source[0] === target[0])
        return null;
    return convertTime(time, source, target, false, ctx);
}

function convertTime([hour, minute], [sourceZone, sourceName], [targetZone, targetName], toHere, ctx) {
    const {now, locale, _} = ctx;
    const ms = momentAt(sourceZone, dayIn(sourceZone, now), hour, minute);
    const time = formatTime(ms, targetZone, locale);
    // The day is said when it is not today where the answer is ("07:00 here" tomorrow morning).
    const sameDay = dayIn(targetZone, ms).join() === dayIn(targetZone, now).join();
    const day = sameDay ? '' : `, ${formatDay(ms, targetZone, locale)}`;
    const result = fill(toHere ? _('{time} here ({city})') : _('{time} in {city}'), {time, city: targetName}) + day;
    const diff = (offsetMinutes(targetZone, ms) ?? 0) - (offsetMinutes(sourceZone, ms) ?? 0);
    const apart = diff === 0 ? _('same time') : fill(_('{hours} apart'), {hours: hours(diff, locale)});
    const source = fill(_('{time} in {city}'), {time: formatTime(ms, sourceZone, locale), city: sourceName});
    // What the corpus checks: the time over there as HH:MM and the day it falls on, from the day of the source.
    const [ty, tm, td] = dayIn(targetZone, ms);
    const [sy, sm, sd] = dayIn(sourceZone, ms);
    const [th, tmin] = new Intl.DateTimeFormat('en-GB', {timeZone: targetZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit'}).format(ms).split(':');
    const answer = {calc: 'fuseau-horaire', time: `${th}:${tmin}`, day_offset: Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(sy, sm - 1, sd)) / 86400000)};
    return {
        kind: 'time',
        text: ctx.shown,
        answer,
        result,
        detail: `${source}, ${formatDay(ms, sourceZone, locale)} · ${apart}`,
        full: `${source} = ${result}`,
    };
}

// "dans 45 jours", "in 2 weeks", "il y a 3 jours", "3 days ago".
function relativeDate(query, ctx) {
    let match = /^(?:dans|in) (\d{1,5}) ?([a-z]+)$/.exec(query);
    let sign = 1;
    if (!match) {
        match = /^(?:il y a) (\d{1,5}) ?([a-z]+)$/.exec(query) ?? /^(\d{1,5}) ?([a-z]+) ago$/.exec(query);
        sign = -1;
    }
    if (!match || !Object.hasOwn(UNITS, match[2]))
        return null;
    const count = Number(match[1]);
    const unit = UNITS[match[2]];
    const {now, zone, locale} = ctx;
    const [year, month, day] = dayIn(zone, now);
    // On the calendar here: a month later is the same day of the next month (or its last day).
    const start = Date.UTC(year, month - 1, day);
    let target;
    if (unit === 'day' || unit === 'week') {
        target = start + sign * count * (unit === 'week' ? 7 : 1) * DAY_MS;
    } else {
        const months = sign * count * (unit === 'year' ? 12 : 1);
        const first = new Date(Date.UTC(year, month - 1 + months, 1));
        const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
        target = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, last));
    }
    if (Math.abs(target - start) > MAX_DAYS * DAY_MS)
        return null;
    const result = formatDay(target, 'UTC', locale, true);
    const said = new Intl.RelativeTimeFormat(locale, {numeric: 'always'}).format(sign * count, unit);
    return {kind: 'date', text: ctx.shown, result, detail: said, full: `${said} = ${result}`};
}

// "jours jusqu'au 25/12", "days until Dec 25", "days to 2027-01-13".
function daysUntil(query, ctx) {
    const match = /^(?:jours|nombre de jours|days|how many days) (.+)$/.exec(query);
    if (!match)
        return null;
    let rest = match[1];
    const word = UNTIL_WORDS.find(candidate => rest.startsWith(`${candidate} `));
    if (!word)
        return null;
    rest = rest.slice(word.length).trim().replace(/^(le|the) /, '');
    const {now, zone, locale, _} = ctx;
    const monthFirst = new Intl.DateTimeFormat(locale).formatToParts(new Date(Date.UTC(2000, 11, 25)))
        .findIndex(part => part.type === 'month') < new Intl.DateTimeFormat(locale).formatToParts(new Date(Date.UTC(2000, 11, 25))).findIndex(part => part.type === 'day');
    const date = parseDate(rest, monthFirst);
    if (!date)
        return null;
    const [year, month, day] = dayIn(zone, now);
    const today = Date.UTC(year, month - 1, day);
    // A date without its year is the next one to come that exists: 29 February is in the next
    // leap year (Date.UTC would roll it over to 1 March in another).
    let target = Date.UTC(date[0] ?? year, date[1] - 1, date[2]);
    for (let next = year; date[0] === null && next <= year + 8; next++) {
        target = Date.UTC(next, date[1] - 1, date[2]);
        if (target >= today && new Date(target).getUTCDate() === date[2])
            break;
    }
    const days = Math.round((target - today) / DAY_MS);
    if (days < 0 || days > MAX_DAYS)
        return null;
    const result = new Intl.NumberFormat(locale, {style: 'unit', unit: 'day', unitDisplay: 'long'}).format(days);
    const detail = fill(_('until {date}'), {date: formatDay(target, 'UTC', locale, true)});
    return {kind: 'date', text: ctx.shown, result, detail, full: `${result} ${detail}`};
}
