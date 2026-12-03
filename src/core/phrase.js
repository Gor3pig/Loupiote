// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// A sentence typed in the search field, cut into what it says: times ("13h45", "9 am", "midi et
// demie"), durations ("45 min", "1,75 h", "3 semaines"), dates ("25/12", "1er mai 2027",
// "March 15"), numbers, operators and the words left. French and English are read alike, whatever
// the language of the session. Pure: nothing here knows the time now.

import {MONTHS, UNITS} from './datetime.js';
import {fold} from './text.js';

/** A longer text is never read as a sentence. */
export const MAX_PHRASE = 80;

const HOUR_WORDS = new Set(['h', 'heure', 'heures', 'hour', 'hours', 'hr', 'hrs']);
const MINUTE_WORDS = new Set(['min', 'mins', 'minute', 'minutes', 'mn']);
const OPERATORS = Object.freeze({
    '+': '+', 'plus': '+', '-': '-', 'moins': '-', 'minus': '-',
    'x': 'x', '*': 'x', 'fois': 'x', 'times': 'x', '/': '/',
});
// The words that end an operator of two words: "divisé par", "divided by", "multiplié par".
const OPERATOR_PAIRS = Object.freeze({divise: ['par', '/'], divisee: ['par', '/'], partage: ['en', '/'], split: ['into', '/'], divided: ['by', '/'], multiplie: ['par', 'x'], multiplied: ['by', 'x']});
// Days that are named.
const NAMED_DAYS = Object.freeze({today: 0, aujourdhui: 0, demain: 1, tomorrow: 1, hier: -1, yesterday: -1});
// Months written out, as a month alone ("en mai 2027"): their abbreviations are too common as words.
const FULL_MONTHS = new Set(['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre',
    'novembre', 'decembre', 'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october',
    'november', 'december']);
const SPAN_WORDS = new Set(['au', 'a', 'to', '-', 'et', 'and', 'until', 'jusqu\'']);
// The part of the day after a time: "8h du soir" is 20:00. [words, hours to add, or null for midnight].
const DAY_PARTS = [
    [['du', 'soir'], 12], [['de', 'l\'', 'apres-midi'], 12], [['de', 'l\'', 'aprem'], 12], [['in', 'the', 'evening'], 12],
    [['in', 'the', 'afternoon'], 12], [['at', 'night'], 12], [['du', 'matin'], 0], [['in', 'the', 'morning'], 0],
];
const BUSINESS = new Set(['ouvres', 'ouvre', 'ouvrables', 'ouvrable']);

/**
 * The text as it is read: lower case, no accents, the usual apostrophe, signs set apart from the
 * words around them ("8h-12h" is "8h - 12h"), a decimal comma kept ("1,75").
 */
export function normalize(text) {
    let s = fold(text).replace(/[‘’`´]/g, '\'');
    s = s.replace(/×/g, ' x ').replace(/÷/g, ' / ').replace(/n°/g, ' numero ');
    // "a.m.", "p.m.".
    s = s.replace(/\b([ap])\.m\.?(?=\s|$)/g, '$1m');
    // "2027-01-13" is written day first like the others.
    s = s.replace(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, '$3/$2/$1');
    // An arrow, however it is drawn, says "to".
    s = s.replace(/[\u2192\u21d2\u27f6\u2794]|-+>|=>/g, ' vers ');
    s = s.replace(/([a-z])'/g, '$1\' ');
    // A comma between digits is a decimal comma; any other is a pause.
    s = s.replace(/(?<!\d),|,(?!\d)/g, ' ').replace(/[;!?"«»()[\]]/g, ' ');
    // A colon is kept between digits only ("13:45").
    s = s.replace(/(?<!\d):|:(?!\d)/g, ' ');
    // A full stop is kept between digits only ("2.25", "25.12").
    s = s.replace(/(?<!\d)\.|\.(?!\d)/g, ' ');
    s = s.replace(/([+*=%])/g, ' $1 ');
    s = s.replace(/(?<!\d)\/|\/(?!\d)/g, ' / ');
    // A hyphen between letters belongs to the word ("sera-t-il"); any other is a sign.
    s = s.replace(/(?<![a-z])-|-(?![a-z])/g, ' - ');
    return s.replace(/\s+/g, ' ').trim();
}

const isNumber = word => /^\d+(?:[.,]\d+)?$/.test(word ?? '');
const isInteger = word => /^\d+$/.test(word ?? '');
const number = word => Number(word.replace(',', '.'));

// "1er", "2nd", "3rd", "14th", "14": a day of the month, or null.
function dayNumber(word) {
    if (word === 'premier')
        return 1;
    const match = /^(\d{1,2})(?:er|st|nd|rd|th|e)?$/.exec(word ?? '');
    return match && Number(match[1]) >= 1 && Number(match[1]) <= 31 ? Number(match[1]) : null;
}

const monthOf = word => (word && Object.hasOwn(MONTHS, word.replace(/\.$/, '')) ? MONTHS[word.replace(/\.$/, '')] : null);
const yearOf = word => (/^\d{4}$/.test(word ?? '') && Number(word) >= 1600 && Number(word) <= 2400 ? Number(word) : null);

function validDay(year, month, day) {
    if (!(month >= 1 && month <= 12 && day >= 1))
        return false;
    return day <= new Date(Date.UTC(year ?? 2024, month, 0)).getUTCDate();
}

// "et demie", "et quart", "moins le quart" after a time: [minutes to add, words used] or null.
function quarter(words, i) {
    if (words[i] === 'et' && ['demie', 'demi'].includes(words[i + 1]))
        return [30, 2];
    if (words[i] === 'et' && words[i + 1] === 'quart')
        return [15, 2];
    if (words[i] === 'moins' && words[i + 1] === 'le' && words[i + 2] === 'quart')
        return [-15, 3];
    if (words[i] === 'moins' && words[i + 1] === 'quart')
        return [-15, 2];
    return null;
}

// A time of day or a number of hours at words[i]: [token, words used] or null.
function readHours(words, i) {
    const word = words[i];
    if (['midi', 'noon', 'minuit', 'midnight'].includes(word)) {
        const base = {type: 'hm', h: ['midi', 'noon'].includes(word) ? 12 : 0, m: 0, clock: true};
        // "midi et quart", "minuit et demie", "midi moins le quart".
        const more = quarter(words, i + 1);
        if (more) {
            const minutes = base.h * 60 + more[0];
            [base.h, base.m] = [Math.floor(((minutes + 1440) % 1440) / 60), ((minutes % 60) + 60) % 60];
        }
        return [base, 1 + (more ? more[1] : 0)];
    }
    let match = /^(\d{1,2})(?::(\d{2}))?(am|pm)$/.exec(word);
    let used = 1;
    if (!match && ['am', 'pm'].includes(words[i + 1])) {
        match = /^(\d{1,2})(?::(\d{2}))?$/.exec(word);
        match &&= [match[0], match[1], match[2], words[i + 1]];
        used = 2;
    }
    if (match) {
        const [hour, minute] = [Number(match[1]), Number(match[2] ?? 0)];
        if (hour < 1 || hour > 12 || minute > 59)
            return null;
        return [{type: 'hm', h: (hour % 12) + (match[3] === 'pm' ? 12 : 0), m: minute, clock: true}, used];
    }
    match = /^(\d{1,2}):(\d{2})$/.exec(word);
    if (match)
        return Number(match[2]) <= 59 ? [{type: 'hm', h: Number(match[1]), m: Number(match[2]), colon: true}, 1] : null;
    match = /^(\d{1,3})h(\d{1,2})?(?:min|mn|m)?$/.exec(word);
    if (match && !(match[2] === undefined && /m$/.test(word)))
        return Number(match[2] ?? 0) <= 59 ? withMinutes({type: 'hm', h: Number(match[1]), m: Number(match[2] ?? 0)}, words, i + 1, 1, match[2] === undefined) : null;
    match = /^(\d+[.,]\d+)h$/.exec(word);
    if (match)
        return [{type: 'dec', minutes: number(match[1]) * 60, hours: number(match[1])}, 1];
    if (isNumber(word) && HOUR_WORDS.has(words[i + 1])) {
        if (!isInteger(word))
            return [{type: 'dec', minutes: number(word) * 60, hours: number(word)}, 2];
        return withMinutes({type: 'hm', h: Number(word), m: 0, spelled: words[i + 1] !== 'h'}, words, i + 2, 2, true);
    }
    return null;
}

// The minutes after a number of hours ("13 h 45", "2 hours 15", "1h 20 min").
function withMinutes(token, words, i, used, open) {
    if (open && isInteger(words[i]) && Number(words[i]) <= 59 && words[i].length <= 2 &&
        (!HOUR_WORDS.has(words[i + 1]) && !isNumber(words[i + 1]) || MINUTE_WORDS.has(words[i + 1]))) {
        // "4 h 20", "2 hours 15", "1h 20 min" (but not "1h 20 jours").
        if (!(words[i + 1] && !MINUTE_WORDS.has(words[i + 1]) && (Object.hasOwn(UNITS, words[i + 1]) || words[i + 1] === '%'))) {
            token.m = Number(words[i]);
            used++;
            i++;
            if (MINUTE_WORDS.has(words[i])) {
                used++;
                i++;
            }
        }
    }
    const more = token.h <= 23 ? quarter(words, i) : null;
    if (more) {
        const minutes = token.h * 60 + token.m + more[0];
        token.h = Math.floor(((minutes + 1440) % 1440) / 60);
        token.m = ((minutes % 60) + 60) % 60;
        token.clock = true;
        used += more[1];
    }
    return [token, used];
}

// A date at words[i]: [token, words used] or null.
function readDate(words, i, monthFirst) {
    const word = words[i];
    // "25/12", "25/12/2027", "25.12.2027" (with dots, only with its year: "7.2" is a number).
    const match = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(word) ?? /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(word);
    if (match) {
        const [a, b] = [Number(match[1]), Number(match[2])];
        let year = match[3] ? Number(match[3]) : null;
        if (year !== null && match[3].length === 2)
            year += 2000;
        const [month, day] = monthFirst && validDay(year, a, b) ? [a, b] : [b, a];
        if (!validDay(year, month, day))
            return null;
        return [{type: 'date', y: year, m: month, d: day, numeric: true}, 1];
    }
    if (word === 'aujourd\'' && words[i + 1] === 'hui')
        return [{type: 'date', offset: 0}, 2];
    if (Object.hasOwn(NAMED_DAYS, word))
        return [{type: 'date', offset: NAMED_DAYS[word]}, 1];
    // "1er mai 2027", "14 juillet", "25 December 2027".
    const day = dayNumber(word);
    if (day !== null && monthOf(words[i + 1])) {
        const year = yearOf(words[i + 2]);
        if (!validDay(year, monthOf(words[i + 1]), day))
            return null;
        return [{type: 'date', y: year, m: monthOf(words[i + 1]), d: day}, year ? 3 : 2];
    }
    // "du 3 au 25 décembre", "entre le 3 et le 25 mai 2027": the first day of a span takes the month
    // (and the year) of the second.
    if (day !== null && SPAN_WORDS.has(words[i + 1])) {
        const at = ['le', 'the'].includes(words[i + 2]) ? i + 3 : i + 2;
        const second = dayNumber(words[at]) !== null ? readDate(words, at, monthFirst) : null;
        if (second && second[0].type === 'date' && second[0].offset === undefined && !second[0].numeric && validDay(second[0].y, second[0].m, day))
            return [{type: 'date', y: second[0].y, m: second[0].m, d: day}, 1];
    }
    // "March 15", "December 25 2027".
    const month = monthOf(word);
    if (month && dayNumber(words[i + 1]) !== null && yearOf(words[i + 1]) === null) {
        const year = yearOf(words[i + 2]);
        if (!validDay(year, month, dayNumber(words[i + 1])))
            return null;
        return [{type: 'date', y: year, m: month, d: dayNumber(words[i + 1])}, year ? 3 : 2];
    }
    // A month alone: "mai 2027", "in November 2027", "juillet".
    if (month && (FULL_MONTHS.has(word) || yearOf(words[i + 1])) && !(word === 'may' && !yearOf(words[i + 1]))) {
        const year = yearOf(words[i + 1]);
        return [{type: 'month', y: year, m: month}, year ? 2 : 1];
    }
    return null;
}

// A number and its unit at words[i]: [token, words used] or null.
function readQuantity(words, i) {
    const word = words[i];
    let match = /^(\d+)(min|mn|mins|minutes?)$/.exec(word);
    if (match)
        return [{type: 'min', minutes: Number(match[1])}, 1];
    match = /^(\d+)(j|d)$/.exec(word);
    if (match)
        return [{type: 'cal', n: Number(match[1]), unit: 'day'}, 1];
    if (!isNumber(word))
        return null;
    const next = words[i + 1];
    if (MINUTE_WORDS.has(next))
        return [{type: 'min', minutes: number(word)}, 2];
    if (next === '%' || ['pourcent', 'percent'].includes(next))
        return [{type: 'pct', v: number(word)}, 2];
    if (next === 'pour' && words[i + 2] === 'cent')
        return [{type: 'pct', v: number(word)}, 3];
    // "15 ouvrés": working days with no "jours".
    if (isInteger(word) && BUSINESS.has(next))
        return [{type: 'biz', n: Number(word)}, 2];
    if (isInteger(word) && ['jours', 'jour', 'j'].includes(next) && BUSINESS.has(words[i + 2]))
        return [{type: 'biz', n: Number(word)}, 3];
    if (isInteger(word) && ['jours', 'jour'].includes(next) && words[i + 2] === 'de' && words[i + 3] === 'travail')
        return [{type: 'biz', n: Number(word)}, 4];
    if (isInteger(word) && ['working', 'business', 'work'].includes(next) && ['days', 'day'].includes(words[i + 2]))
        return [{type: 'biz', n: Number(word)}, 3];
    if (isInteger(word) && next && Object.hasOwn(UNITS, next) && !['d', 'w'].includes(next))
        return [{type: 'cal', n: Number(word), unit: UNITS[next]}, 2];
    if (yearOf(word))
        return [{type: 'year', y: Number(word)}, 1];
    return [{type: 'num', v: number(word)}, 1];
}

// "du soir", "in the morning" after a time: the time set to the afternoon or the morning, and the
// number of words read.
function partOfDay(token, words, i) {
    if (token.clock && token.h !== 12 && token.h !== 0 || token.h > 12)
        return 0;
    for (const [said, add] of DAY_PARTS) {
        if (said.every((word, k) => words[i + k] === word)) {
            if (add === 12 && token.h < 12)
                token.h += 12;
            else if (add === 0 && token.h === 12)
                token.h = 0;
            token.clock = true;
            return said.length;
        }
    }
    return 0;
}

/**
 * Cuts a sentence into tokens: {type: 'hm', h, m, clock?, colon?, spelled?} (a time or a number of
 * hours), 'min' and 'dec' (minutes, decimal hours: {minutes}), 'cal' ({n, unit}: days, weeks,
 * months, years), 'biz' ({n} working days), 'date' ({y, m, d} or {offset} from today), 'month',
 * 'year', 'num', 'pct', 'op' ({op}: + - x /) and 'word' ({w}). Null when the text is too long or
 * empty.
 *
 * @param {string} text
 * @param {object} [options]
 * @param {boolean} [options.monthFirst] - "03/04" is the 4th of March (the session writes the month first)
 */
export function tokenize(text, {monthFirst = false} = {}) {
    // (Extra spaces are not characters: the length is that of the sentence as it is read.)
    if (typeof text !== 'string' || text.trim().replace(/\s+/g, ' ').length > MAX_PHRASE)
        return null;
    const words = normalize(text).split(' ').filter(word => word !== '');
    if (words.length === 0)
        return null;
    const tokens = [];
    for (let i = 0; i < words.length;) {
        const word = words[i];
        const found = readDate(words, i, monthFirst) ?? readHours(words, i) ?? readQuantity(words, i);
        if (found) {
            tokens.push(found[0]);
            i += found[1];
            if (found[0].type === 'hm')
                i += partOfDay(found[0], words, i);
        } else if (Object.hasOwn(OPERATOR_PAIRS, word) && words[i + 1] === OPERATOR_PAIRS[word][0]) {
            tokens.push({type: 'op', op: OPERATOR_PAIRS[word][1]});
            i += 2;
        } else if (Object.hasOwn(OPERATORS, word)) {
            tokens.push({type: 'op', op: OPERATORS[word]});
            i++;
        } else {
            tokens.push({type: 'word', w: word});
            i++;
        }
    }
    return tokens;
}

// Words that say nothing about what is asked, in French or in English.
const FILLERS = new Set(['vers', 
    'combien', 'il', 'y', 'a', 'ca', 'c\'', 'c', 'ce', 'cest', 'est', 'fait', 'font', 'quel', 'quelle', 'quels',
    'quelles', 'le', 'la', 'les', 'l\'', 'l', 'du', 'de', 'des', 'd\'', 'd', 'un', 'une', 'en', 'on', 'sera',
    'sera-t-il', 'etait', 'tombe', 'tombera', 'si', 'j\'', 'j', 'ai', 'the', 'of', 'is', 'it', 'it\'', 's', 'what',
    'what\'', 'whats', 'how', 'many', 'much', 'for', 'number', 'nombre', 'nb', 'numero', '=', 'svp', 'please', 'me',
    'was', 'will', 'be', 'do', 'does', 'i', 'are', 'that', 'this', 'au', 'aux', 'an', 'et', 'and', 'calcule',
    'calculer', 'calculate', 'compute', 'donne', 'give', 'stp', 'merci', 'thanks', 'dis-moi', 'tell', 'can', 'you', 'peux-tu',
    'est-ce', 'que', 'qu\'', 'ya', 'exactly', 'exactement', 'environ', 'about',
    'virgule', 'inconnue',
]);

/**
 * True when every word is a filler or one of the words given, but at most <slack> words that are
 * neither (names of things: "Paris", "caméra"), each made of letters.
 */
export function onlyWordsOr(tokens, allowed, slack) {
    const unknown = tokens.filter(token => token.type === 'word' && !FILLERS.has(token.w) && !allowed.has(token.w));
    return unknown.length <= slack && unknown.every(token => /^\p{L}[\p{L}-]*$/u.test(token.w));
}

/** True when every word of the tokens is a filler or one of the words given. */
export function onlyWords(tokens, allowed) {
    return tokens.every(token => token.type !== 'word' || FILLERS.has(token.w) || allowed.has(token.w));
}

/** True when one of the words given is in the tokens. */
export function hasWord(tokens, words) {
    return tokens.some(token => token.type === 'word' && words.has(token.w));
}

/** The tokens of a type. */
export function ofType(tokens, ...types) {
    return tokens.filter(token => types.includes(token.type));
}

/** The tokens that are not words. */
export function meaningful(tokens) {
    return tokens.filter(token => token.type !== 'word');
}
