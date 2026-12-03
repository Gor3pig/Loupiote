// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Computing, asked in a sentence and worked out here:
//   "sla 99,9 % par an", "downtime de 4 h par an"          the downtime an availability allows, or the availability of a downtime
//   "chmod 755", "chmod rwxr-x---"                         file permissions, in octal and in letters
//   "timestamp 1700000000", "timestamp du 1er janvier 2030" a Unix time and its date, and back
//   "255 en hexadécimal", "0xff en décimal"                a whole number in base 2, 8, 10 or 16
//   "cron */5 * * * *", "cron tous les jours à 22h"        a cron expression in words and its next run, or the expression of a schedule
//   "code ascii de A", "ascii 97"                          the code of a character and the character of a code
// The whole sentence must be understood: a word that is not one of these calculations' leaves it to
// the search. Pure: the time now, the place and the language are given.

import {formatSeconds} from './answers.js';
import {momentAt} from './datetime.js';
import {tokenize} from './phrase.js';
import {FILLER, covers, fill, hasAny, isNum, num, readWords, reply, set, withCommon} from './phrasing.js';
import {plainNumber} from './quantity.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// --- Availability ---------------------------------------------------------------------------------

const PERIOD_SECONDS = Object.freeze({day: 86400, month: 30 * 86400, year: 365 * 86400});
const PERIOD_WORDS = Object.freeze({
    jour: 'day', jours: 'day', day: 'day', daily: 'day', quotidien: 'day', quotidienne: 'day', journalier: 'day', par_jour: 'day',
    mois: 'month', month: 'month', monthly: 'month', mensuel: 'month', mensuelle: 'month',
    an: 'year', ans: 'year', annee: 'year', year: 'year', yearly: 'year', annual: 'year', annually: 'year', annuel: 'year', annuelle: 'year',
});
const SLA_WORDS = set('sla', 'uptime', 'disponibilite', 'availability', 'downtime', 'indisponibilite', 'arret', 'arrets', 'dispo', 'temps', 'd\'', 'de', 'du', 'des', 'tolere',
    'toleree', 'maximum', 'max', 'allowed', 'permis', 'autorise', 'par', 'per', 'a', 'par', 'chaque', 'every', 'each', 'sur', 'over', 'on', 'quelle', 'quel', 'what', 'is', 'the', 'of', 'for',
    'pour', 'un', 'une', 'taux', 'rate', 'percent', 'pourcent', '%', 'service', 'cest', 'ca', 'veut', 'dire', 'means', 'mean', 'equivaut', 'equals', 'gives', 'donne', 'combien', 'how', 'much',
    'panne', 'outage', 'hors', 'ligne', 'offline', 'down', 'maximal', 'garanti', 'guaranteed', 'en', 'in', 'une', 'moyen', 'indispo', 'secondes', 'seconds', 'minutes', 'seconde', 'second', 'tolerated', 'percentage', 'eu', 'l\'', 'acceptable', 'accepte', 'max', 'budget', 'error');
const DURATION_UNITS = Object.freeze({
    s: 1, sec: 1, secs: 1, seconde: 1, secondes: 1, second: 1, seconds: 1,
    min: 60, mins: 60, minute: 60, minutes: 60, mn: 60,
    h: 3600, heure: 3600, heures: 3600, hour: 3600, hours: 3600, hr: 3600,
    j: 86400, jour: 86400, jours: 86400, day: 86400, days: 86400,
});

function availability(words, ctx) {
    if (!hasAny(words, set('sla', 'uptime', 'disponibilite', 'availability', 'downtime', 'indisponibilite', 'dispo', 'indispo')) && !(hasAny(words, set('arret', 'arrets', 'panne', 'outage')) && words.some(word => word === '%' || word === 'percent' || word === 'pourcent')))
        return null;
    const used = new Set();
    let percent = null;
    let seconds = null;
    for (let at = 0; at < words.length; at++) {
        if (!isNum(words[at]) || used.has(at))
            continue;
        const unit = words[at + 1] ?? '';
        if ((unit === '%' || unit === 'percent' || unit === 'pourcent') && percent === null) {
            percent = num(words[at]);
            used.add(at).add(at + 1);
        } else if (Object.hasOwn(DURATION_UNITS, unit) && seconds === null) {
            seconds = num(words[at]) * DURATION_UNITS[unit];
            used.add(at).add(at + 1);
        } else if (percent === null && num(words[at]) >= 90 && num(words[at]) < 100) {
            // "sla 99.999": a percentage written without its sign.
            percent = num(words[at]);
            used.add(at);
        } else {
            return null;
        }
    }
    // The period asked: "par an", "per month", "annuel".
    const periods = words.map((word, at) => ({kind: PERIOD_WORDS[word] ?? null, at})).filter(({kind, at}) => kind && !used.has(at));
    const kinds = new Set(periods.map(({kind}) => kind));
    if ((percent === null) === (seconds === null) || (kinds.size > 1 && percent === null) || (kinds.size === 0 && percent === null))
        return null;
    for (const {at} of periods)
        used.add(at);
    if (!covers(words, used, new Set([...SLA_WORDS, ...FILLER])))
        return null;
    const [kind] = kinds;
    const {locale, _} = ctx;
    if (kinds.size > 1) {
        // Several periods asked: one figure for each.
        if (!(percent >= 0 && percent <= 100))
            return null;
        const names = {day: _('per day'), month: _('per month'), year: _('per year')};
        const order = ['year', 'month', 'day'].filter(each => kinds.has(each));
        const fields = Object.fromEntries(order.map(each => [`seconds_per_${each}`, PERIOD_SECONDS[each] * (1 - percent / 100)]));
        return reply('sla', fields, order.map(each => `${formatSeconds(PERIOD_SECONDS[each] * (1 - percent / 100), locale)} ${names[each]}`).join(' \u00b7 '), `${plainNumber(percent, locale, 4)} %`);
    }
    if (kind === undefined) {
        // No period said: the three.
        if (!(percent >= 0 && percent <= 100))
            return null;
        const [day, month, year] = [86400, 30 * 86400, 365 * 86400].map(total => total * (1 - percent / 100));
        return reply('sla', {seconds_per_day: day, seconds_per_month: month, seconds_per_year: year}, `${formatSeconds(year, locale)} ${_('per year')}`,
            `${formatSeconds(month, locale)} ${_('per month')} \u00b7 ${formatSeconds(day, locale)} ${_('per day')} \u00b7 ${plainNumber(percent, locale, 4)} %`);
    }
    const label = {day: _('per day'), month: _('per month'), year: _('per year')}[kind];
    if (percent !== null) {
        if (!(percent >= 0 && percent <= 100))
            return null;
        const down = PERIOD_SECONDS[kind] * (1 - percent / 100);
        return reply('sla', {[`seconds_per_${kind}`]: down}, formatSeconds(down, locale), `${plainNumber(percent, locale, 4)} % ${label}`);
    }
    if (!(seconds > 0) || seconds > PERIOD_SECONDS[kind])
        return null;
    const rate = 100 * (1 - seconds / PERIOD_SECONDS[kind]);
    return reply('sla', {percent: rate}, `${plainNumber(rate, locale, 5)} %`, `${formatSeconds(seconds, locale)} ${label}`);
}

// --- File permissions -----------------------------------------------------------------------------

const PERMISSION_WORDS = set('quels', 'quel', 'quelle', 'donne', 'donnent', 'gives', 'give', 'correspond', 'corresponds', 'traduire', 'translate', 'ecrit', 'written', 'equivalent', 'rights', 'mode', 'files', 'combien', 'les', 'which', 'as', 'des', 'chmod', 'permission', 'permissions', 'perms', 'perm', 'droits', 'droit', 'acces', 'access', 'what', 'does', 'mean', 'means', 'signifie', 'que', 'veut',
    'dire', 'quoi', 'est', 'cest', 'c\'', 'fichier', 'file', 'sur', 'on', 'un', 'une', 'a', 'the', 'of', 'de', 'des', 'unix', 'linux', 'les', 'le', 'la', 'octal', 'symbolique', 'symbolic',
    'en', 'in', 'to', 'vers', 'convertir', 'convert', 'equivalent', 'equivaut', 'is', 'how', 'combien');
const OCTAL = /^(?:0[0-7]{3}|[0-7]{3})$/;
const LETTERS = /^[-d]?([r-][w-][x-]){3}$/i;

function modeOf(octal) {
    const digits = octal.slice(-3);
    return [...digits].map(digit => `${Number(digit) & 4 ? 'r' : '-'}${Number(digit) & 2 ? 'w' : '-'}${Number(digit) & 1 ? 'x' : '-'}`).join('');
}

function permissions(text, ctx) {
    const parts = text.trim().split(/\s+/);
    if (parts.length > 10)
        return null;
    const given = parts.filter(part => OCTAL.test(part) || LETTERS.test(part));
    if (given.length !== 1)
        return null;
    // A word that says it is about file rights; nine letters "rwxr-xr-x" say so themselves.
    const named = parts.some(part => /^(chmod|permissions?|perms?|droits?|rights)$/i.test(part.normalize('NFD').replace(/[\u0300-\u036f]/g, '')));
    if (!named && !(LETTERS.test(given[0]) && given[0].replace(/^d/i, '').length === 9))
        return null;
    const rest = readWords(parts.filter(part => part !== given[0]).join(' '));
    if (!rest || !covers(rest, new Set(), withCommon(PERMISSION_WORDS)) && !covers(rest, new Set(), new Set([...PERMISSION_WORDS, ...FILLER, 'lettres', 'letters', 'version', 'numerique', 'numeric', 'chiffres', 'number', 'notation', 'signification', 'quoi', 'lisible', 'clair', 'meaning', 'explication', 'explain', 'form', 'forme', 'format', 'digits', 'octal', 'symbolic'])))
        return null;
    const octal = OCTAL.test(given[0]) ? given[0].slice(-3) : [...given[0].toLowerCase().slice(-9).match(/.../g)].map(triple => (triple[0] === 'r' ? 4 : 0) + (triple[1] === 'w' ? 2 : 0) + (triple[2] === 'x' ? 1 : 0)).join('');
    const symbolic = modeOf(octal);
    const {_} = ctx;
    const names = [_('owner'), _('group'), _('others')];
    const triples = symbolic.match(/.../g);
    const wording = names.map((name, i) => `${name} ${triples[i]}`).join(' \u00b7 ');
    return OCTAL.test(given[0])
        ? reply('chmod', {octal, symbolic}, symbolic, `chmod ${octal} · ${wording}`)
        : reply('chmod', {octal, symbolic}, octal, `${symbolic} · ${wording}`);
}

// --- Unix time ------------------------------------------------------------------------------------

const UNIX_WORDS = set('humain', 'lisible', 'human', 'readable', 'datetime', 'timestamp', 'epoch', 'unix', 'horodatage', 'time', 'temps', 'date', 'de', 'd\'', 'du', 'la', 'le', 'the', 'of', 'for', 'pour', 'en', 'in', 'to', 'vers', 'a', 'at',
    'secondes', 'seconds', 'milliseconds', 'millisecondes', 'since', 'depuis', 'quelle', 'what', 'is', 'convertir', 'convert', 'conversion', 'utc', 'gmt', 'ms', 's', 'un', 'une', 'l\'', 'posix');

const isoOf = ms => new Date(ms).toISOString().slice(0, 19);

function unixTime(text, words, ctx) {
    const bare = words.filter(isNum).length === 1 && /^\d{10}(\d{3})?$/.test(words.find(isNum)) && hasAny(words, set('date', 'humain', 'lisible', 'human', 'readable', 'datetime'));
    if (!hasAny(words, set('timestamp', 'epoch', 'unix', 'horodatage')) && !bare)
        return null;
    const {locale, zone} = ctx;
    const numbers = words.map((word, at) => ({word, at})).filter(({word}) => /^\d+$/.test(word));
    if (numbers.length === 1 && !/[/:]/.test(words.join(' ')) && numbers[0].word.length <= 13 && numbers[0].word.length !== 4) {
        const used = new Set([numbers[0].at]);
        if (!covers(words, used, withCommon(UNIX_WORDS)))
            return null;
        const value = Number(numbers[0].word);
        const ms = numbers[0].word.length >= 12 ? value : value * 1000;
        if (!Number.isSafeInteger(value) || Math.abs(ms) > 8.64e15 || numbers[0].word.length > 13)
            return null;
        const format = timeZone => new Intl.DateTimeFormat(locale, {timeZone, dateStyle: 'medium', timeStyle: 'medium'}).format(ms);
        return reply('unix-time', {iso_utc: isoOf(ms)}, `${format('UTC')} UTC`, `${format(zone)} (${zone}) · ${plainNumber(ms / 1000, locale, 3)} s`);
    }
    // A date (and a time) to its Unix time: in UTC, unless the time zone here is asked for.
    // "14:30:15": the seconds are set apart (the reader of times knows hours and minutes).
    const withSeconds = /\b(\d{1,2}:\d{2}):(\d{2})\b/.exec(text);
    const extra = withSeconds ? Number(withSeconds[2]) : 0;
    const tokens = tokenize(withSeconds ? text.replace(withSeconds[0], withSeconds[1]) : text, {monthFirst: false});
    const dates = tokens?.filter(token => token.type === 'date' && token.y !== undefined) ?? [];
    if (dates.length !== 1)
        return null;
    const times = tokens.filter(token => token.type === 'hm');
    if (times.length > 1)
        return null;
    const rest = tokens.filter(token => token.type === 'word').map(token => token.w);
    const here = rest.some(word => ['paris', 'local', 'locale', 'locale'].includes(word));
    const allowed = new Set([...withCommon(UNIX_WORDS), 'paris', 'local', 'locale', 'heure', 'heures', 'h', 'midi', 'minuit', 'noon', 'midnight', 'zone', 'fuseau']);
    if (!rest.every(word => allowed.has(word)))
        return null;
    const [{y, m, d}] = dates;
    const hour = times[0]?.h ?? 0;
    const minute = times[0]?.m ?? 0;
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate()))
        return null;
    // The wall time in the zone here, or in UTC: the moment it names (clocks changes included).
    const ms = here ? momentAt(zone, [y, m, d], hour, minute) : Date.UTC(y, m - 1, d, hour, minute);
    const seconds = ms / 1000 + extra;
    const wall = here ? new Intl.DateTimeFormat('sv-SE', {timeZone: zone, dateStyle: 'short', timeStyle: 'medium'}).format(ms + extra * 1000) : isoOf(ms + extra * 1000).replace('T', ' ');
    return reply('unix-time', {timestamp: seconds}, new Intl.NumberFormat('en-US', {useGrouping: false}).format(seconds), `${wall} ${here ? zone : 'UTC'}`);
}

// --- Bases ----------------------------------------------------------------------------------------

const BASE_NAMES = Object.freeze({
    hexadecimal: 16, hexadecimale: 16, hexa: 16, hex: 16, hexadecimaux: 16,
    binaire: 2, binary: 2, bin: 2, binaires: 2,
    octal: 8, oct: 8, octale: 8,
    decimal: 10, dec: 10, decimale: 10,
});
const BASE_WORDS = set('en', 'in', 'to', 'vers', 'as', 'into', 'convertir', 'convert', 'conversion', 'de', 'from', 'nombre', 'number', 'value', 'valeur', 'what', 'is', 'donne', 'give',
    'ecrit', 'written', 'ecriture', 'base', 'quel', 'quelle', 'le', 'la', 'un', 'une', 'the', 'of', 'a', 'au', 'format', 'sous', 'forme', 'l\'', 'd\'', 'entier', 'integer', 'et', 'ca', 'fait');

function bases(typed, ctx) {
    // "3fa" is read as a number then letters: with a hexadecimal named, they are one value.
    const hexNamed = typed.some(word => BASE_NAMES[word] === 16);
    const words = hexNamed ? typed.reduce((out, word) => {
        if (/^[a-f][0-9a-f]*$/.test(word) && /^\d+$/.test(out.at(-1) ?? '') && !BASE_NAMES[word])
            out[out.length - 1] += word;
        else
            out.push(word);
        return out;
    }, []) : typed;
    const named = words.map((word, at) => ({base: BASE_NAMES[word] ?? null, at})).filter(({base}) => base !== null);
    // "base 16": a word of its own.
    words.forEach((word, at) => {
        if (word === 'base' && ['2', '8', '10', '16'].includes(words[at + 1] ?? ''))
            named.push({base: Number(words[at + 1]), at, extra: at + 1});
    });
    named.sort((a, b) => a.at - b.at);
    if (named.length < 1 || named.length > 2)
        return null;
    const values = words.map((word, at) => ({word, at})).filter(({word, at}) => /^(0x[0-9a-f]+|0b[01]+|0o[0-7]+|[0-9a-f]+)$/.test(word) && !named.some(entry => entry.at === at || entry.extra === at) && !BASE_WORDS.has(word));
    if (values.length !== 1)
        return null;
    const {word, at} = values[0];
    const used = new Set([at, ...named.flatMap(entry => (entry.extra === undefined ? [entry.at] : [entry.at, entry.extra]))]);
    if (!covers(words, used, withCommon(BASE_WORDS)))
        return null;
    // "oct 2026" is a search: a short name of a base needs "en", "to"... (a prefix such as 0xff says enough).
    const longName = named.length === 1 && !['oct', 'dec'].includes(words[named[0].at]) && named[0].at < at && ['of', 'de', 'd\''].includes(words[at - 1]);
    if (!/^0[xbo]/.test(word) && !longName && !hasAny(words, set('en', 'in', 'to', 'vers', 'as', 'into', 'base', 'convertir', 'convert', 'conversion')))
        return null;
    const prefixed = /^0([xbo])/.exec(word);
    const prefixBase = prefixed ? {x: 16, b: 2, o: 8}[prefixed[1]] : null;
    let from = prefixBase;
    let to;
    if (named.length === 2) {
        if (from !== null)
            return null;
        [from, to] = [named[0].base, named[1].base];
    } else {
        to = named[0].base;
        from ??= 10;
    }
    if (from === to)
        return null;
    const digits = prefixed ? word.slice(2) : word;
    const valid = {2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^\d+$/, 16: /^[0-9a-f]+$/}[from];
    if (!valid.test(digits) || digits.length > 64)
        return null;
    const value = parseInt(digits, from);
    if (!(value <= 2 ** 53))
        return null;
    const text = value.toString(to);
    const prefix = {2: '0b', 8: '0o', 10: '', 16: '0x'}[to];
    const {_} = ctx;
    return reply('bases', {value: text}, `${prefix}${text}`, fill(_('{value} in base {from}'), {value: digits, from}));
}

// --- Cron -----------------------------------------------------------------------------------------

const DAY_NAMES = Object.freeze({sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6});
const MONTH_NAMES = Object.freeze({jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12});

// A field of an expression as the set of its values, or null.
function cronField(text, min, max, names = {}) {
    const values = new Set();
    for (const part of text.toLowerCase().split(',')) {
        const match = /^(\*|[a-z0-9]+(?:-[a-z0-9]+)?)(?:\/(\d+))?$/.exec(part);
        if (!match)
            return null;
        const step = match[2] === undefined ? 1 : Number(match[2]);
        const read = word => (Object.hasOwn(names, word) ? names[word] : /^\d+$/.test(word) ? Number(word) : NaN);
        const [from, to] = match[1] === '*' ? [min, max] : match[1].includes('-') ? match[1].split('-').map(read) : [read(match[1]), match[2] === undefined ? read(match[1]) : max];
        if (!(Number.isInteger(from) && Number.isInteger(to) && step >= 1 && from >= min && to <= max && from <= to))
            return null;
        for (let value = from; value <= to; value += step)
            values.add(names === DAY_NAMES && value === 7 ? 0 : value);
    }
    return values;
}

// The next minute strictly after now (the day and minute of the day in the zone) that the expression names.
function nextRun(fields, ctx) {
    const [minutes, hours, days, months, weekdays] = fields.sets;
    const wildcard = text => text === '*' || text.startsWith('*/');
    const both = !wildcard(fields.texts[2]) && !wildcard(fields.texts[4]);
    for (let offset = 0; offset < 366 * 8; offset++) {
        const day = new Date(ctx.today + offset * DAY_MS);
        const [y, m, d, w] = [day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), day.getUTCDay()];
        if (!months.has(m))
            continue;
        const dayOk = both ? days.has(d) || weekdays.has(w) : days.has(d) && weekdays.has(w);
        if (!dayOk)
            continue;
        for (const hour of [...hours].sort((a, b) => a - b)) {
            for (const minute of [...minutes].sort((a, b) => a - b)) {
                if (offset > 0 || hour * 60 + minute > ctx.nowMinutes)
                    return {y, m, d, hour, minute};
            }
        }
    }
    return null;
}

const two = value => String(value).padStart(2, '0');

function describeCron(texts, ctx) {
    const {locale, _} = ctx;
    const [minute, hour, day, month, weekday] = texts;
    const clock = /^\d+$/.test(hour) && /^\d+$/.test(minute) ? `${two(hour)}:${two(minute)}` : null;
    const every = /^\*\/(\d+)$/.exec(minute);
    if (every && hour === '*' && day === '*' && month === '*' && weekday === '*')
        return fill(_('Every {n} minutes'), {n: every[1]});
    if (minute === '*' && hour === '*' && day === '*' && month === '*' && weekday === '*')
        return _('Every minute');
    if (/^\d+$/.test(minute) && hour === '*' && day === '*' && month === '*' && weekday === '*')
        return fill(_('Every hour at minute {minute}'), {minute});
    if (clock && day === '*' && month === '*' && weekday === '*')
        return fill(_('Every day at {time}'), {time: clock});
    if (clock && day === '*' && month === '*' && /^[0-6]$/.test(weekday))
        return fill(_('Every {weekday} at {time}'), {weekday: new Intl.DateTimeFormat(locale, {weekday: 'long', timeZone: 'UTC'}).format(Date.UTC(2027, 2, 7 + Number(weekday))), time: clock});
    if (clock && /^\d+$/.test(day) && month === '*' && weekday === '*')
        return fill(_('On day {day} of every month at {time}'), {day, time: clock});
    return fill(_('Minutes {minute}, hours {hour}, days {day}, months {month}, weekdays {weekday}'), {minute, hour, day, month, weekday});
}

function cronAnswer(expression, texts, sets, ctx, as) {
    const run = nextRun({texts, sets}, ctx);
    if (!run)
        return null;
    const {locale, _} = ctx;
    const next = `${run.y}-${two(run.m)}-${two(run.d)} ${two(run.hour)}:${two(run.minute)}`;
    const when = new Intl.DateTimeFormat(locale, {timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}).format(Date.UTC(run.y, run.m - 1, run.d));
    const detail = fill(_('Next run: {when} at {time}'), {when, time: `${two(run.hour)}:${two(run.minute)}`});
    return as === 'text'
        ? reply('cron', {expression, next}, expression, `${describeCron(texts, ctx)} · ${detail}`)
        : reply('cron', {expression, next}, describeCron(texts, ctx), `${expression} · ${detail}`);
}

const CRON_NOISE = set('cron', 'crontab', 'expression', 'what', 'does', 'do', 'is', 'mean', 'means', 'signifie', 'que', 'veut', 'dire', 'explique', 'expliquer', 'explain', 'this', 'ca', 'cela', 'ce',
    'la', 'le', 'the', 'of', 'de', 'd\'', 'du', 'prochaine', 'next', 'execution', 'run', 'quand', 'when', 'will', 'tourne', 'lancee', 'planifiee', 'schedule', 'scheduled', 'job', 'tache', 'une', 'un',
    'est', 'c\'', 'cest', 'quoi', 'prochain', 'lancement', 'fois', 'it', 'first', 'next', 'in', 'plain', 'english', 'words', 'texte', 'clair', 'en', 'traduire', 'translate', 'decrire', 'describe', 'pour', 'for', 'a', 'about');

function cronExpression(text, ctx) {
    const parts = text.trim().replace(/\s*\?+\s*$/, '').split(/\s+/);
    if (parts.length < 5 || parts.length > 14)
        return null;
    const fold = part => part.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const fields = parts.filter(part => !CRON_NOISE.has(fold(part)));
    // Five fields, and either the word "cron" or a star or a step that nothing else would be.
    if (fields.length !== 5 || !(parts.some(part => /^crontab?$/i.test(part)) || fields.some(field => /[*/]/.test(field))))
        return null;
    // "10 * 2 * 3" is a product, not a schedule, unless the word cron says so.
    if (!parts.some(part => /^crontab?$/i.test(part)) && fields[1] === '*' && fields[3] === '*' && [fields[0], fields[2], fields[4]].every(field => /^\d+$/.test(field)))
        return null;
    const texts = fields;
    const sets = [cronField(texts[0], 0, 59), cronField(texts[1], 0, 23), cronField(texts[2], 1, 31), cronField(texts[3], 1, 12, MONTH_NAMES), cronField(texts[4], 0, 7, DAY_NAMES)];
    if (sets.some(entry => entry === null || entry.size === 0))
        return null;
    return cronAnswer(texts.join(' '), texts, sets, ctx, 'words');
}

const EVERY = set('tous', 'toutes', 'every', 'each', 'chaque');
const DAILY = set('jour', 'jours', 'day', 'daily', 'quotidien', 'quotidienne');
const WEEKDAYS = Object.freeze({
    lundi: 1, lundis: 1, monday: 1, mondays: 1, mardi: 2, mardis: 2, tuesday: 2, tuesdays: 2, mercredi: 3, mercredis: 3, wednesday: 3, wednesdays: 3,
    jeudi: 4, jeudis: 4, thursday: 4, thursdays: 4, vendredi: 5, vendredis: 5, friday: 5, fridays: 5, samedi: 6, samedis: 6, saturday: 6, saturdays: 6,
    dimanche: 0, dimanches: 0, sunday: 0, sundays: 0,
});
const SCHEDULE_WORDS = set('cron', 'crontab', 'expression', 'a', 'a', 'at', 'tous', 'toutes', 'every', 'each', 'chaque', 'les', 'le', 'la', 'the', 'of', 'de', 'd\'', 'du', 'for', 'pour',
    'jour', 'jours', 'day', 'daily', 'quotidien', 'minutes', 'minute', 'heure', 'heures', 'hour', 'hours', 'h', 'mois', 'month', 'midi', 'minuit', 'noon', 'midnight', 'am', 'pm',
    'planifier', 'schedule', 'un', 'une', 'ecrire', 'write', 'donne', 'give', 'moi', 'me', 'quelle', 'what', 'is', 'comment', 'how', 'to', 'faire', 'run', 'lancer', 'job', 'tache', 'script',
    'toutes', 'premier', 'first', 'er', 'of', 'the', 'month');

// A schedule said in words, as an expression: "cron tous les jours à 22h", "cron every 15 minutes", "cron every monday at 8am" (the word cron is required).
const WEEKDAY_NAMES = Object.freeze(Object.keys(WEEKDAYS));
const MONTHLY = set('mois', 'month', 'monthly', 'mensuel', 'mensuelle', 'mensuellement');
const WEEKDAY_RANGE = set('semaine', 'weekdays', 'weekday', 'ouvres', 'ouvrables', 'workdays', 'workday', 'working');
const WEEKEND = set('weekend', 'week-end');
const SCHEDULE_MORE = set('en', 'semaine', 'weekdays', 'weekday', 'weekend', 'week-end', 'week', 'end', 'du', 'au', 'through', 'thru', 'to', 'jusqu', 'jusqu\'', 'ouvres', 'ouvrables', 'workdays',
    'workday', 'working', 'monthly', 'mensuel', 'mensuelle', 'mensuellement', 'er', 'st', 'nd', 'rd', 'th', 'eme', 'e', 'day', 'hourly', 'hour', 'heures', 'on', 'every', 'toutes', 'tous', 'chaque', 'et',
    'and', 'ou', 'or', 'les', 'each', 'le', 'dans', 'lundi', 'mardi', 'a', 'matin', 'soir', 'morning', 'evening', 'night', 'nuit', 'minuit', 'midi', 'noon', 'midnight', 'quotidienne', 'hebdomadaire',
    'weekly', 'une', 'fois', 'once', 'par', 'per', 'jour', 'tache', 'faire', 'lancer', 'executer', 'run', 'execute', 'ecris', 'ecrire', 'write', 'expression', 'cron', 'crontab', 'comment', 'how',
    'quelle', 'what', 'is', 'donne', 'give', 'moi', 'me', 'for', 'pour', 'script', 'job', 'planifier', 'schedule', 'the', 'of', 'de', 'd\'', 'un', 'un', 'to');

function cronFromWords(text, words, ctx) {
    if (!hasAny(words, set('cron', 'crontab')))
        return null;
    const allowed = new Set([...SCHEDULE_WORDS, ...SCHEDULE_MORE, ...WEEKDAY_NAMES, ...CRON_NOISE, 'min', 'mn']);
    // "every 15 minutes", "toutes les 2 heures": read on the words, the reader of times would take the figure for a duration or an hour.
    const skip = at => (['les', 'the'].includes(words[at + 1] ?? '') ? 1 : 0);
    const step = words.findIndex((word, at) => EVERY.has(word) && isNum(words[at + 1 + skip(at)] ?? '') && ['minutes', 'minute', 'min', 'mn', 'heures', 'heure', 'hours', 'hour', 'h'].includes(words[at + 2 + skip(at)] ?? ''));
    if (step >= 0) {
        const first = step + 1 + skip(step);
        const n = num(words[first]);
        const minutes = ['minutes', 'minute', 'min', 'mn'].includes(words[first + 1]);
        const others = words.filter((word, at) => at !== first && at !== first + 1);
        if (!Number.isInteger(n) || n < 1 || n > (minutes ? 59 : 23) || words.filter(isNum).length !== 1 || !others.every(word => allowed.has(word)))
            return null;
        const texts = minutes ? [`*/${n}`, '*', '*', '*', '*'] : ['0', `*/${n}`, '*', '*', '*'];
        return cronAnswer(texts.join(' '), texts, [cronField(texts[0], 0, 59), cronField(texts[1], 0, 23), cronField(texts[2], 1, 31), cronField(texts[3], 1, 12, MONTH_NAMES), cronField(texts[4], 0, 7, DAY_NAMES)], ctx, 'text');
    }
    const tokens = tokenize(text, {monthFirst: false});
    if (!tokens)
        return null;
    const times = tokens.filter(token => token.type === 'hm');
    // "1er", "1st": the number of the day.
    const ordinal = word => /^(\d{1,2})(?:er|st|nd|rd|th|eme|e)$/.exec(word)?.[1] ?? word;
    const rest = tokens.filter(token => token.type === 'word').map(token => ordinal(token.w));
    const restAll = tokens.filter(token => token.type === 'word' || token.type === 'num').map(token => (token.type === 'word' ? ordinal(token.w) : String(token.v)));
    if (!rest.every(word => allowed.has(word) || isNum(word)) || tokens.some(token => !['word', 'hm', 'num'].includes(token.type)))
        return null;
    let texts;
    const everyN = rest.findIndex((word, at) => EVERY.has(word) && isNum(rest[at + 1] ?? '') && ['minutes', 'minute', 'min', 'heures', 'heure', 'hours', 'hour'].includes(rest[at + 2] ?? ''));
    if (times.length === 0) {
        if (everyN >= 0) {
            const n = num(rest[everyN + 1]);
            const minutes = ['minutes', 'minute', 'min'].includes(rest[everyN + 2]);
            if (!Number.isInteger(n) || n < 1 || n > (minutes ? 59 : 23) || rest.filter(isNum).length !== 1)
                return null;
            texts = minutes ? [`*/${n}`, '*', '*', '*', '*'] : ['0', `*/${n}`, '*', '*', '*'];
        } else if (rest.some((word, at) => EVERY.has(word) && rest[at + 1] === 'minute') && !rest.some(isNum)) {
            texts = ['*', '*', '*', '*', '*'];
        } else if (!rest.some(isNum) && (rest.includes('hourly') || rest.some((word, at) => EVERY.has(word) && ['heure', 'heures', 'hour'].includes(rest[at + (['les', 'the'].includes(rest[at + 1] ?? '') ? 2 : 1)] ?? '')))) {
            texts = ['0', '*', '*', '*', '*'];
        } else {
            return null;
        }
    } else if (times.length === 1 && times[0].m <= 59 && times[0].h <= 23) {
        const {h, m} = times[0];
        const days = [...new Set(rest.filter(word => Object.hasOwn(WEEKDAYS, word)).map(word => WEEKDAYS[word]))];
        const through = rest.some(word => ['au', 'to', 'through', 'thru', 'jusqu', 'jusqu\''].includes(word)) && days.length === 2;
        const every = hasAny(rest, EVERY) || hasAny(rest, set('daily', 'quotidien', 'quotidienne', 'weekly', 'hebdomadaire', 'monthly', 'mensuel', 'mensuelle'));
        // "first day of the month", "premier jour du mois": the day 1, said in letters.
        const spelledAt = restAll.findIndex((word, at) => ['premier', 'first'].includes(word) && (() => {
            let k = at + 1;
            if (['jour', 'day'].includes(restAll[k] ?? ''))
                k++;
            if (!['de', 'du', 'of'].includes(restAll[k] ?? ''))
                return false;
            k++;
            if (['chaque', 'each', 'every', 'the', 'le'].includes(restAll[k] ?? ''))
                k++;
            return ['mois', 'month'].includes(restAll[k] ?? '');
        })());
        if (spelledAt >= 0)
            restAll[spelledAt] = '1';
        const monthDay = spelledAt >= 0 ? spelledAt : restAll.findIndex((word, at) => isNum(word) && ['le', 'the', 'on', 'day', 'jour', 'du'].includes(restAll[at - 1] ?? ''));
        // What is said and not read is no small thing: a second day, a day of the week with the day of the month, an ordinal left over.
        if (monthDay >= 0 && (restAll.filter(isNum).length > 1 || days.length > 0 || restAll.some(word => ['premier', 'first', 'second', 'third', 'last', 'dernier'].includes(word))))
            return null;
        if (monthDay < 0 && restAll.some(word => ['premier', 'first', 'second', 'third', 'last', 'dernier', 'deuxieme', 'troisieme'].includes(word)))
            return null;
        let dayOfWeek = '*';
        let dayOfMonth = '*';
        if (!every && monthDay < 0 && !(through && days.length === 2))
            return null;
        if (monthDay >= 0 && hasAny(rest, MONTHLY)) {
            const day = num(restAll[monthDay]);
            if (!Number.isInteger(day) || day < 1 || day > 31)
                return null;
            dayOfMonth = String(day);
        } else if (monthDay >= 0) {
            return null;
        } else if (hasAny(rest, WEEKDAY_RANGE) && days.length === 0 && !rest.includes('jour')) {
            dayOfWeek = '1-5';
        } else if (hasAny(rest, WEEKEND) && days.length === 0) {
            dayOfWeek = '6,0';
        } else if (days.length === 2 && through && days[0] < days[1]) {
            dayOfWeek = `${days[0]}-${days[1]}`;
        } else if (days.length > 0 && !through) {
            dayOfWeek = days.sort((a, b) => a - b).join(',');
        } else if (days.length > 0) {
            return null;
        } else if (!hasAny(rest, DAILY) && !hasAny(rest, set('daily', 'quotidien', 'quotidienne'))) {
            return null;
        }
        texts = [String(m), String(h), dayOfMonth, '*', dayOfWeek];
    } else {
        return null;
    }
    const sets = [cronField(texts[0], 0, 59), cronField(texts[1], 0, 23), cronField(texts[2], 1, 31), cronField(texts[3], 1, 12, MONTH_NAMES), cronField(texts[4], 0, 7, DAY_NAMES)];
    if (sets.some(entry => entry === null))
        return null;
    return cronAnswer(texts.join(' '), texts, sets, ctx, 'text');
}

// --- Characters and their codes -------------------------------------------------------------------

const ASCII_WORDS = set('chr', 'ord', 'lettre', 'letter', 'symbole', 'symbol', 'correspond', 'corresponds', 'qui', 'which', 'whose', 'as', 'est', 'est-ce', 'ce', 'que', 'en', 'in', 'to', 'vers', 'ascii', 'unicode', 'code', 'codes', 'caractere', 'char', 'character', 'value', 'valeur', 'de', 'd\'', 'du', 'of', 'the', 'for', 'pour', 'le', 'la', 'what', 'is', 'quel',
    'quelle', 'est', 'decimal', 'hex', 'hexa', 'numero', 'number', 'a', 'un', 'l\'', 'charcode', 'table', 'point', 'chiffre', 'digit', 'caractere', 'char', 'character', 'code', 'numerique', 'numeric', 'lowercase', 'uppercase', 'minuscule', 'majuscule', 'of', 'for', 'is', 'what', 'quel', 'quelle', 'whats', 'cest');

const CHAR_NAMES = Object.freeze({espace: 32, space: 32, arobase: 64, dieze: 35, hashtag: 35, tilde: 126, virgule: 44, comma: 44});
const CASE_WORDS = set('minuscule', 'majuscule', 'lowercase', 'uppercase');

function asciiCode(text, ctx) {
    // A question mark at the end is the character asked when nothing else is: "code ascii de ?" is kept whole.
    const bare = text.trim().replace(/\b(chr|ord)\(\s*([^)]*?)\s*\)/i, '$1 $2');
    const parts = (/^\S+(?:\s+\S+)*\s+\?$/.test(bare) ? bare : bare.replace(/\s*\?+\s*$/, '')).split(/\s+/).map((part, at, all) => (at === all.length - 1 ? part.replace(/^["'\u00ab\u201c\u2018`]+|["'\u00bb\u201d\u2019`]+$/g, '') : part));
    if (parts.length < 2 || parts.length > 6 || parts.at(-1) === '')
        return null;
    let words = parts.map(part => part.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
    // "ascii 65 en caractere": the type asked, said last, goes.
    if (parts.length >= 4 && ['caractere', 'char', 'character', 'lettre', 'letter'].includes(words.at(-1)) && ['en', 'in', 'to', 'vers', 'as', 'into'].includes(words.at(-2))) {
        parts.splice(-2);
        words.splice(-2);
    }
    // "character 65 ascii": the word that names the table comes last, the item before it.
    if (['ascii', 'unicode'].includes(words.at(-1)) && parts.length >= 3) {
        parts.unshift(parts.pop());
        words.unshift(words.pop());
    }
    // "a majuscule": the case is said after the letter.
    if (CASE_WORDS.has(words.at(-1)) && parts.length >= 3 && [...parts.at(-2)].length === 1) {
        const upper = ['majuscule', 'uppercase'].includes(words.at(-1));
        parts.pop();
        words.pop();
        parts[parts.length - 1] = upper ? parts.at(-1).toUpperCase() : parts.at(-1).toLowerCase();
        words = parts.map(part => part.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
    }
    if (!words.some(word => ['ascii', 'unicode', 'charcode', 'char', 'caractere', 'character', 'chr', 'ord', 'lettre', 'letter', 'symbole', 'symbol'].includes(word)) && !(words.includes('code') && words.some(word => ['decimal', 'hex', 'hexa'].includes(word))))
        return null;
    // The last word is what is asked about, one character or one number; the others are known words.
    const item = parts.at(-1);
    if (!words.slice(0, -1).every(word => ASCII_WORDS.has(word)) || words.length < 2)
        return null;
    const {locale, _} = ctx;
    // A number is the code of a character only for the words that say so ("lettre 2024" is a search).
    const strong = words.some(word => ['ascii', 'unicode', 'charcode', 'chr', 'ord'].includes(word)) || (words.includes('code') && words.some(word => ['caractere', 'char', 'character', 'decimal', 'hex', 'hexa'].includes(word)));
    const named = Object.hasOwn(CHAR_NAMES, item.toLowerCase()) ? CHAR_NAMES[item.toLowerCase()] : null;
    if (named !== null)
        return reply('ascii', {code: named}, plainNumber(named, locale, 0), `U+${named.toString(16).toUpperCase().padStart(4, '0')} · 0x${named.toString(16)}`);
    // A single digit is the character, never a control code (those are refused anyway).
    const digit = /^\d$/.test(item) && words.some(word => ['ascii', 'unicode', 'charcode', 'chr', 'ord', 'caractere', 'char', 'character', 'chiffre', 'digit'].includes(word));
    if (!digit && /^(0x[0-9a-f]{1,6}|\d{1,7})$/i.test(item)) {
        const code = /^0x/i.test(item) ? parseInt(item.slice(2), 16) : Number(item);
        if (!(strong || /^0x/i.test(item)) || !(code >= 32 && code <= 0x10ffff) || code === 127 || (code >= 0x80 && code <= 0xa0) || code === 0xad || (code >= 0xd800 && code <= 0xdfff) ||
            (code >= 0x200b && code <= 0x200f) || (code >= 0x2028 && code <= 0x202e) || (code >= 0xfe00 && code <= 0xfe0f) || code === 0xfeff || code >= 0xe000 && code <= 0xf8ff || code >= 0xfff0 && code <= 0xffff || code >= 0xf0000)
            return null;
        const char = String.fromCodePoint(code);
        return reply('ascii', {char}, char, `${plainNumber(code, locale, 0)} · U+${code.toString(16).toUpperCase().padStart(4, '0')} · ${_('character')}`);
    }
    if ([...item].length === 1) {
        const code = item.codePointAt(0);
        if (code < 32 || (code >= 0x7f && code <= 0xa0) || code === 0xad || (code >= 0x200b && code <= 0x200f))
            return null;
        return reply('ascii', {code}, plainNumber(code, locale, 0), `${item} · U+${code.toString(16).toUpperCase().padStart(4, '0')} · 0x${code.toString(16)}`);
    }
    return null;
}

/**
 * Reads a sentence as a calculation of computing, or null.
 *
 * @param {string} text - the sentence as typed
 * @param {string[]} words - the same, read (see phrasing.js)
 * @param {object} ctx - {locale, zone, today, nowMinutes, _}
 */
export function evaluateComputing(typed, words, ctx) {
    // A question mark at the end says nothing.
    const text = typed.replace(/\s*\?+\s*$/, '');
    return permissions(text, ctx) ?? asciiCode(text, ctx) ?? cronExpression(text, ctx) ?? availability(words, ctx) ?? unixTime(text, words, ctx) ?? cronFromWords(text, words, ctx) ?? bases(words, ctx);
}
