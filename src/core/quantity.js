// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// A sentence about amounts, cut into what it says: numbers ("1 200", "300k", "6,5"), percentages,
// quantities with their unit ("750 g", "100 Mb/s", "230 V", "2 To"), durations ("2h30", "45 min"),
// ratios ("16:9"), dimensions ("2560x1440"), signs and the words left. French and English are read
// alike. Pure: nothing here knows the time now.

import {MAX_PHRASE, normalize} from './phrase.js';

// The units: [kind, size in the base unit of its kind]. Bases: kilogram, litre, metre, second,
// metre per second, watt, volt, ampere, ohm, joule, bit, bit per second, pixel.
const UNITS = new Map();
const add = (kind, size, ...names) => names.forEach(name => UNITS.set(name, {kind, size, name: names[0]}));

add('mass', 1, 'kg', 'kilo', 'kilos', 'kilogramme', 'kilogrammes', 'kilogram', 'kilograms');
add('mass', 0.001, 'g', 'gramme', 'grammes', 'gram', 'grams');
add('mass', 1e-6, 'mg');
add('volume', 1, 'l', 'litre', 'litres', 'liter', 'liters', 'litre');
add('volume', 0.01, 'cl');
add('volume', 0.001, 'ml');
add('volume', 0.1, 'dl');
add('length', 1000, 'km', 'kilometre', 'kilometres', 'kilometer', 'kilometers');
add('length', 1, 'm', 'metre', 'metres', 'meter', 'meters');
add('length', 0.01, 'cm');
add('length', 0.001, 'mm');
add('length', 1609.344, 'mi', 'mile', 'miles');
add('inch', 0.0254, 'pouce', 'pouces', 'inch', 'inches');
add('time', 1, 's', 'sec', 'secs', 'seconde', 'secondes', 'second', 'seconds');
add('time', 60, 'min', 'mins', 'minute', 'minutes', 'mn');
add('time', 3600, 'h', 'heure', 'heures', 'hour', 'hours', 'hr', 'hrs');
add('time', 86400, 'jour', 'jours', 'j', 'day', 'days');
add('time', 604800, 'semaine', 'semaines', 'week', 'weeks');
add('time', 2592000, 'mois', 'month', 'months');
add('time', 31536000, 'an', 'ans', 'annee', 'annees', 'year', 'years');
add('speed', 1000 / 3600, 'kmh', 'kph');
add('speed', 1609.344 / 3600, 'mph');
add('speed', 1852 / 3600, 'kn', 'kt', 'kts', 'noeud', 'noeuds', 'nœud', 'nœuds', 'knot', 'knots');
add('power', 1, 'w', 'watt', 'watts');
add('power', 1000, 'kw', 'kilowatt', 'kilowatts');
add('voltage', 1, 'v', 'volt', 'volts');
add('current', 1, 'amp', 'amps', 'ampere', 'amperes');
add('current', 0.001, 'ma');
add('resistance', 1, 'ohm', 'ohms');
add('resistance', 1000, 'kohm', 'kohms');
add('energy', 3600, 'wh');
add('energy', 3600000, 'kwh');
add('energy', 1, 'j', 'joule', 'joules');
add('energy', 1000, 'kj', 'kilojoule', 'kilojoules');
add('energy', 4.184, 'cal', 'calorie', 'calories');
add('energy', 4184, 'kcal', 'kilocalorie', 'kilocalories');
add('charge', 3.6, 'mah');
add('charge', 3600, 'ah');
add('bit', 1, 'bit', 'bits');
add('bit', 1e3, 'kbit');
add('bit', 1e6, 'mbit');
add('bit', 1e9, 'gbit');
add('bit', 1e12, 'tbit');
add('byte', 8, 'byte', 'bytes');
add('byte', 8e3, 'kbyte');
add('byte', 8e6, 'mbyte');
add('byte', 8e9, 'gbyte');
add('byte', 8e12, 'tbyte');
add('pressure', 100000, 'bar', 'bars');
add('pressure', 6894.757, 'psi');
add('pressure', 100, 'hpa');
add('pressure', 1, 'pa', 'pascal', 'pascals');
add('pressure', 101325, 'atm', 'atmosphere', 'atmospheres');
add('area', 1e-6, 'mm2');
add('area', 1e-4, 'cm2');
add('area', 1, 'm2');
add('area', 1e6, 'km2');
add('area', 100, 'are', 'ares');
add('area', 10000, 'ha', 'hectare', 'hectares');
add('area', 4046.8564224, 'acre', 'acres');
add('area', 0.09290304, 'ft2');
add('area', 2589988.110336, 'mi2');
add('temperature', 1, 'celsius', 'degres', 'degre', 'degrees', 'degree');

/** The unit a word names ({kind, size, name}), or null. */
export const unitOf = word => UNITS.get(word) ?? null;

const CURRENCIES = new Set(['€', 'euro', 'euros', 'eur', '$', 'dollar', 'dollars', 'usd', '£', 'livre', 'livres', 'gbp']);
const PERCENT_WORDS = new Set(['%', 'pourcent', 'pourcents', 'percent', 'pct']);

// "Mb/s", "Mbit/s", "Mbps", "Mo/s", "GB", "Go", "To", "Ko": the case tells bits from bytes, so
// they are said in words before anything is folded: "100 mbit / s". A rate needs no number before
// it ("en Mb/s"); a size does ("4 Go": "Go" and "To" are words otherwise). Without a capital, only
// "k" is a prefix, and "mb/s" is read as bits.
function sayDataUnits(raw) {
    // In capitals only, the case says nothing: "GO" is bytes ("TO" is "to"). (A rate, "MB/S", is bits or bytes: left alone.)
    const text = raw !== raw.toLowerCase() && raw === raw.toUpperCase()
        ? raw.replace(/(?<=\d\s*)([KMG])O(?![A-Za-z])(?!\s*\d)/g, '$1o')
        : raw;
    const names = {k: 'k', K: 'k', m: 'm', M: 'm', g: 'g', G: 'g', t: 't', T: 't'};
    const say = (prefix, kind, rate) => {
        const bit = ['b', 'bit', 'bits'].includes(kind);
        return ` ${names[prefix]}${bit ? 'bit' : 'byte'}${rate ? '/s' : ''} `;
    };
    return text
        .replace(/(?<![A-Za-z])([kKmMgGtT])(bits?|b|B|o|bytes?|octets?)(\/s|ps|\/sec)(?![A-Za-z])/g, (whole, prefix, kind, rate) =>
            (prefix === prefix.toLowerCase() && prefix !== 'k' && !/^bits?$|^b$/.test(kind) ? whole : say(prefix, kind, rate)))
        .replace(/(?<=\d\s*)([kKMGT])(bits?|b|B|o|bytes?|octets?)(?![A-Za-z])/g, (whole, prefix, kind) => say(prefix, kind, ''));
}

// Signs and symbols said in words, so that they are cut apart whatever is around them.
function sayWord(text) {
    return sayDataUnits(text)
        // Squared units said in words or with the sign: "m²", "pieds carrés", "square feet", "sq ft", "mile carré".
        .replace(/(?<![A-Za-z])(mm|cm|km|m|ft|mi|mile|miles)(?:\s*²|2(?!\d))/gi, (whole, unit) => ` ${['mile', 'miles'].includes(unit.toLowerCase()) ? 'mi' : unit.toLowerCase()}2 `)
        .replace(/m[eè]tres?\s+carr[eé]s?|square\s+met(?:er|re)s?/gi, ' m2 ')
        .replace(/pieds?\s+carr[eé]s?|square\s+f(?:ee|oo)t|sq\.?\s*f(?:ee|oo)?t/gi, ' ft2 ')
        .replace(/miles?\s+carr[eé]s?|square\s+miles?|sq\.?\s*mi(?:les?)?/gi, ' mi2 ')
        .replace(/kilom[eè]tres?\s+carr[eé]s?|square\s+kilomet(?:er|re)s?/gi, ' km2 ')
        .replace(/(\d)\s*(?:"|'')/g, '$1 pouces ')
        .replace(/\b(aux|au|per)\s+cent\b/gi, '$1 100')
        .replace(/pieds?\s*²/gi, ' ft2 ')
        .replace(/(\d)\s*in(?![A-Za-z])(?=\s*\d|\s*$)/gi, '$1 pouces ')
        .replace(/24\s*h\s*\/\s*24/gi, ' continu ')
        .replace(/[ΩΩω]/g, ' ohm ')
        .replace(/°\s*[cC]?/g, ' celsius ')
        .replace(/([€$£])/g, ' $1 ')
        .replace(/(\d)\s*(?:×|[xX*])\s*(\d)/g, '$1x$2')
        // "règle de trois" is a name, not a number; "?" is the unknown asked for.
        .replace(/r[eéèÉÈ]gle\s+de\s+(?:3|trois)|rule\s+of\s+(?:3|three)/gi, ' regledetrois ')
        .replace(/\?/g, ' inconnue ')
        // An arrow, however it is drawn.
        .replace(/[\u2192\u21d2\u27f6\u2794]/g, ' > ')
        // A comma and a space: a pause, which keeps "35, 260" from being read as 35260.
        .replace(/,\s+/g, ' virgule ');
}

const ENGLISH_HINTS = new Set(['divide', 'among', 'off', 'take', 'between', 'split', 'share', 'each', 'tip', 'is', 'are', 'what', 'from', 'if', 'add', 'remove', 'bulb', 'cups', 'servings', 'ex', 'inc', 'in', 'for', 'at', 'of', 'spell', 'words', 'letters', 'years', 'year', 'months', 'month', 'loan', 'over', 'per', 'trip', 'the', 'and', 'with',
    'how', 'much', 'mortgage', 'rate', 'tax', 'vat', 'pace', 'miles', 'weeks', 'days', 'hours', 'to', 'out', 'savings', 'invest', 'invested', 'monthly']);
const NUMBER = /^\d+(?:[.,]\d+)?$/;
const toNumber = word => Number(word.replace(',', '.'));

// A number at words[i], possibly written in groups of three digits ("150 000"): [value, words used].
function readNumber(words, i, english) {
    // "150,000" as English writes thousands.
    // ("42,195 km" is a decimal number: thousands start from a group of three digits, or have several.)
    if (english && /^\d{1,3}(?:,\d{3})+$/.test(words[i] ?? '') || /^\d{3}(?:,\d{3})+$|^\d{1,3}(?:,\d{3}){2,}$/.test(words[i] ?? ''))
        return [Number(words[i].replaceAll(',', '')), 1, [words[i]]];
    if (!NUMBER.test(words[i] ?? ''))
        return null;
    let used = 1;
    let text = words[i];
    const parts = [text];
    if (/^\d{1,3}$/.test(text)) {
        while (/^\d{3}$/.test(words[i + used] ?? '')) {
            text += words[i + used];
            parts.push(words[i + used]);
            used++;
        }
        // "1 250,00": the last group may carry decimals.
        if (/^\d{3}[.,]\d+$/.test(words[i + used] ?? '') && !/[.,]/.test(text)) {
            text += words[i + used];
            parts.push(words[i + used]);
            used++;
        }
    }
    return [toNumber(text), used, parts];
}

// A duration at words[i]: "2h30", "2 h 30", "45 min", "1,5 h", "27 min 30": [seconds, words used] or null.
function readDuration(words, i) {
    const word = words[i];
    let match = /^(\d+)h(\d{1,2})$/.exec(word);
    if (match && Number(match[2]) <= 59)
        return [Number(match[1]) * 3600 + Number(match[2]) * 60, 1];
    // "4min45": minutes and seconds.
    match = /^(\d+)min(\d{1,2})$/.exec(word);
    if (match && Number(match[2]) <= 59)
        return [Number(match[1]) * 60 + Number(match[2]), 1];
    match = /^(\d+(?:[.,]\d+)?)(h|min|mn|s|sec)$/.exec(word);
    if (match)
        return [toNumber(match[1]) * UNITS.get(match[2]).size, 1];
    if (!NUMBER.test(word ?? ''))
        return null;
    const unit = UNITS.get(words[i + 1]);
    if (!unit || unit.kind !== 'time' || unit.size > 3600)
        return null;
    let seconds = toNumber(word) * unit.size;
    let used = 2;
    // "2 h 30", "2 hours 30 minutes", "27 min 30".
    if (unit.size >= 60 && /^\d{1,2}$/.test(words[i + 2] ?? '') && Number(words[i + 2]) <= 59) {
        const next = UNITS.get(words[i + 3]);
        const smaller = unit.size === 3600 ? 60 : 1;
        if (!next || next.kind === 'time' && next.size === smaller) {
            seconds += Number(words[i + 2]) * smaller;
            used += next ? 2 : 1;
        }
    }
    return [seconds, used];
}

/**
 * Cuts a sentence about amounts into tokens: {type: 'num', v, parts?, k?}, 'pct' ({v}), 'qty' ({v,
 * unit: {kind, size, name}}), 'dur' ({seconds}), 'ratio' ({a, b}), 'dims' ({a, b}), 'cur', 'op'
 * ({op}) and 'word' ({w}). Null when the text is too long or empty.
 *
 * @param {string} text
 */
export function quantify(text) {
    if (typeof text !== 'string' || text.trim().replace(/\s+/g, ' ').length > MAX_PHRASE)
        return null;
    const words = normalize(sayWord(text)).split(' ').filter(word => word !== '');
    if (words.length === 0)
        return null;
    const tokens = [];
    // In an English sentence, "1,200" is twelve hundred; in a French one, 1.2 ("42,195 km").
    const english = words.some(word => ENGLISH_HINTS.has(word));
    for (let i = 0; i < words.length;) {
        const word = words[i];
        let match;
        const duration = readDuration(words, i);
        const number = readNumber(words, i, english);
        if (duration) {
            tokens.push({type: 'dur', seconds: duration[0]});
            i += duration[1];
        } else if ((match = /^(\d+):(\d{2}):(\d{2})$/.exec(word))) {
            tokens.push({type: 'dur', seconds: Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])});
            i++;
        } else if ((match = /^(\d+):(\d{1,2})$/.exec(word))) {
            tokens.push({type: 'ratio', a: Number(match[1]), b: Number(match[2])});
            i++;
        } else if ((match = /^(\d+(?:[.,]\d+)?)x(\d+(?:[.,]\d+)?)$/.exec(word))) {
            tokens.push({type: 'dims', a: toNumber(match[1]), b: toNumber(match[2])});
            i++;
        } else if ((match = /^(\d+(?:[.,]\d+)?)k$/.exec(word))) {
            tokens.push({type: 'num', v: toNumber(match[1]) * 1000, raw: toNumber(match[1]), k: true});
            i++;
        } else if ((match = /^(\d+(?:[.,]\d+)?)%$/.exec(word))) {
            tokens.push({type: 'pct', v: toNumber(match[1])});
            i++;
        } else if ((match = /^(\d+(?:[.,]\d+)?)([a-z0-9]+)$/.exec(word)) && UNITS.has(match[2])) {
            tokens.push({type: 'qty', v: toNumber(match[1]), unit: UNITS.get(match[2])});
            i++;
        } else if (number) {
            const next = words[i + number[1]];
            const [value, used, parts] = number;
            if (PERCENT_WORDS.has(next)) {
                tokens.push({type: 'pct', v: value});
                i += used + 1;
            } else if (next === 'pour' && words[i + number[1] + 1] === 'cent') {
                tokens.push({type: 'pct', v: value});
                i += used + 2;
            } else if (UNITS.has(next)) {
                tokens.push({type: 'qty', v: value, unit: UNITS.get(next)});
                i += used + 1;
            } else {
                tokens.push({type: 'num', v: value, parts});
                i += used;
            }
        } else if (CURRENCIES.has(word)) {
            tokens.push({type: 'cur'});
            i++;
        } else if (word === '+' || word === '-' || word === '*' || word === '/' || word === 'x' || word === '=' || word === '>') {
            tokens.push({type: 'op', op: word === '*' ? 'x' : word});
            i++;
        } else if (['un', 'une', 'a', 'an', 'one'].includes(word) && UNITS.get(words[i + 1])?.kind === 'time') {
            tokens.push({type: 'qty', v: 1, unit: UNITS.get(words[i + 1])});
            i += 2;
        } else {
            tokens.push({type: 'word', w: word});
            i++;
        }
    }
    return joinRates(tokens);
}

// "90 km / h" is a speed, "100 Mbit / s" a rate: the quantity and what it is counted per.
function joinRates(tokens) {
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        const per = tokens[i + 1]?.type === 'op' && tokens[i + 1].op === '/' ? tokens[i + 2] : null;
        const second = per?.type === 'word' ? UNITS.get(per.w) : per?.type === 'dur' ? null : undefined;
        if (token.type === 'qty' && per?.type === 'word' && second?.kind === 'time' && second.size <= 3600 && token.unit.kind === 'length') {
            out.push({type: 'qty', v: token.v, unit: {kind: 'speed', size: token.unit.size / second.size, name: `${token.unit.name}/${per.w}`}});
            i += 2;
        } else if (token.type === 'qty' && per?.type === 'word' && per.w === 's' && ['bit', 'byte'].includes(token.unit.kind)) {
            out.push({type: 'qty', v: token.v, unit: {kind: 'rate', size: token.unit.size, name: `${token.unit.name}/s`}});
            i += 2;
        } else {
            out.push(token);
        }
    }
    return out;
}

/**
 * A rate said as a word: "mbit / s" (after "en", "in"...), in bits per second, or null.
 *
 * @param {object[]} tokens
 */
export function rateTarget(tokens) {
    for (let i = 0; i < tokens.length - 2; i++) {
        const unit = tokens[i].type === 'word' ? UNITS.get(tokens[i].w) : null;
        if (unit && ['bit', 'byte'].includes(unit.kind) && tokens[i + 1].type === 'op' && tokens[i + 1].op === '/' && tokens[i + 2].type === 'word' && tokens[i + 2].w === 's')
            return {size: unit.size, index: i};
    }
    return null;
}

// Made once for each language and number of decimals: the size of every file found goes through it.
const numberFormats = new Map();

/** A number as the language writes it, with at most <digits> decimals and no trailing zeros ("3,5"). */
export function plainNumber(value, locale, digits = 2) {
    const id = `${locale}\u0000${digits}`;
    let format = numberFormats.get(id);
    if (!format) {
        if (numberFormats.size >= 32)
            numberFormats.clear();
        format = new Intl.NumberFormat(locale, {maximumFractionDigits: digits});
        numberFormats.set(id, format);
    }
    return format.format(Math.round(value * 10 ** digits) / 10 ** digits);
}

/** An amount of money with two decimals ("1 159,92"), and its currency sign when one was typed. */
export function formatMoney(value, locale, sign = '') {
    const text = new Intl.NumberFormat(locale, {minimumFractionDigits: 2, maximumFractionDigits: 2}).format(Math.round(value * 100) / 100);
    return sign ? `${text}\u00a0${sign}` : text;
}
