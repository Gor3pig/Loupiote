// SPDX-FileCopyrightText: 2026 Luciole contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Daily life, asked in a sentence and worked out here:
//   "loyer 850 € du 12 au 31 mars prorata"          the rent of part of a month
//   "9,99 € par mois en an"                         a price per week, month or year from another
//   "me réveiller à 7h quand me coucher"            the times to go to bed or to wake up, by cycles of sleep
//   "racine de 144", "2 puissance 10", "factorielle de 5", "pgcd de 12 et 18", "91 est-il premier"
// The whole sentence must be understood: a word that is not one of these calculations' leaves it to
// the search. Pure: the date is given.

import {tokenize} from './phrase.js';
import {FILLER, covers, fill, hasAny, isNum, num, readWords, reply, set} from './phrasing.js';
import {formatMoney, plainNumber} from './quantity.js';

const two = value => String(value).padStart(2, '0');
const CURRENCY_WORDS = set('€', 'euro', 'euros', 'eur', '$', 'dollar', 'dollars', 'usd', '£', 'gbp', 'livres');
const CURRENCY_SIGN = Object.freeze({'€': '€', euro: '€', euros: '€', eur: '€', $: '$', dollar: '$', dollars: '$', usd: '$', '£': '£', gbp: '£', livres: '£'});

// --- Rent of part of a month ----------------------------------------------------------------------

const RENT_WORDS = set('loyer', 'rent', 'prorata', 'prorate', 'prorated', 'proratise', 'proratise', 'du', 'au', 'from', 'to', 'le', 'the', 'de', 'd\'', 'entree', 'sortie', 'entrer', 'sortir',
    'emmenagement', 'demenagement', 'moving', 'move', 'in', 'out', 'on', 'leaving', 'leave', 'arrivee', 'depart', 'departure', 'arrival', 'mensuel', 'monthly', 'jusqu\'', 'jusqu', 'depuis',
    'since', 'until', 'till', 'through', 'a', 'partir', 'calcul', 'calculer', 'combien', 'pour', 'for', 'mois', 'month', 'dues', 'due', 'part', 'partiel', 'partial', 'jours', 'days', 'et',
    'and', 'au', 'inclus', 'inclusive', 'quel', 'quelle', 'what', 'is', 'my', 'mon', 'ma', 'je', 'i', 'am', 'suis', 'will', 'pay', 'paie', 'paye', 'payer', 'dois', 'owe', 'montant',
    'amount', 'then', 'puis', 'fin', 'end', 'debut', 'start', 'of', 'at');
const LEAVING = set('sortie', 'sortir', 'leaving', 'leave', 'depart', 'departure', 'out');
const ENTERING = set('entree', 'entrer', 'emmenagement', 'demenagement', 'moving', 'move', 'arrivee', 'arrival', 'in', 'depuis', 'since');

const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

function rent(text, words, ctx) {
    if (!hasAny(words, set('loyer', 'rent', 'prorata', 'prorate', 'prorated')) || !hasAny(words, set('prorata', 'prorate', 'prorated', 'entree', 'sortie', 'du', 'from', 'moving', 'leaving')))
        return null;
    const tokens = tokenize(text, {monthFirst: false});
    if (!tokens)
        return null;
    const dates = tokens.filter(token => token.type === 'date' && token.offset === undefined);
    const numbers = tokens.filter(token => token.type === 'num');
    if (dates.length < 1 || dates.length > 2 || numbers.length !== 1 || tokens.some(token => ['pct', 'hm', 'qty', 'dur', 'op'].includes(token.type)))
        return null;
    const rest = tokens.filter(token => token.type === 'word').map(token => token.w);
    if (!rest.every(word => RENT_WORDS.has(word) || CURRENCY_WORDS.has(word)))
        return null;
    const amount = numbers[0].v;
    const sign = CURRENCY_SIGN[rest.find(word => Object.hasOwn(CURRENCY_SIGN, word))] ?? '';
    const [first, second] = dates.map(token => ctx.dateOf(token));
    if (!(amount > 0))
        return null;
    let from;
    let to;
    let year;
    let month;
    if (second) {
        if (first[0] !== second[0] || first[1] !== second[1] || first[2] > second[2])
            return null;
        [year, month] = first;
        [from, to] = [first[2], second[2]];
    } else {
        [year, month] = first;
        const leaving = hasAny(rest, LEAVING) && !hasAny(rest, set('moving'));
        const entering = hasAny(rest, ENTERING);
        if (leaving === entering)
            return null;
        [from, to] = leaving ? [1, first[2]] : [first[2], daysInMonth(year, month)];
    }
    const length = daysInMonth(year, month);
    if (from < 1 || to > length)
        return null;
    const days = to - from + 1;
    const value = amount * days / length;
    const {locale, _} = ctx;
    return reply('prorata-loyer', {value}, formatMoney(value, locale, sign),
        fill(_('{days} days out of {length}, rent of {amount}'), {days: plainNumber(days, locale), length: plainNumber(length, locale), amount: formatMoney(amount, locale, sign)}));
}

// --- A price per another period -------------------------------------------------------------------

const PRICE_DAYS = Object.freeze({
    semaine: 7, semaines: 7, week: 7, weekly: 7, hebdomadaire: 7,
    mois: 365 / 12, month: 365 / 12, monthly: 365 / 12, mensuel: 365 / 12, mensuelle: 365 / 12,
    an: 365, ans: 365, annee: 365, year: 365, yearly: 365, annuel: 365, annuelle: 365, annual: 365, annually: 365,
});
const PRICE_WORDS = set('pour', 'for', 'par', 'per', 'a', 'en', 'in', 'to', 'vers', 'de', 'd\'', 'du', 'la', 'le', 'combien', 'ca', 'fait', 'donne', 'gives', 'cela', 'coute', 'cost', 'costs', 'si', 'if',
    'what', 'is', 'my', 'mon', 'ma', 'prix', 'price', 'tarif', 'abonnement', 'subscription', 'convertir', 'convert', 'soit', 'equals', 'equivaut', 'equivalent', 'au', 'on', 'every', 'chaque',
    'tous', 'les', 'each', 'sur', 'over', 'total', 'au', 'bout', 'faire', 'par', 'an');

function pricePerPeriod(words, ctx) {
    const periods = [];
    const periodAt = [];
    const used = new Set();
    let amount = null;
    let amountAt = -1;
    let sign = '';
    for (let at = 0; at < words.length; at++) {
        const word = words[at];
        if (isNum(word)) {
            if (amount !== null)
                return null;
            amount = num(word);
            amountAt = at;
            used.add(at);
            if (CURRENCY_WORDS.has(words[at + 1] ?? '')) {
                sign = CURRENCY_SIGN[words[at + 1]];
                used.add(at + 1);
            }
        } else if (Object.hasOwn(PRICE_DAYS, word)) {
            // "an" is an article before "hour"; "a year" has "a" before.
            periods.push(word);
            used.add(at);
            periodAt.push(at);
        }
    }
    if (amount === null || !(amount > 0) || periods.length !== 2 || PRICE_DAYS[periods[0]] === PRICE_DAYS[periods[1]])
        return null;
    // A pay (an hour, a salary) is the other calculation's.
    if (hasAny(words, set('salaire', 'salary', 'brut', 'net', 'h', 'heure', 'heures', 'hour', 'hourly', 'horaire')))
        return null;
    if (!covers(words, used, PRICE_WORDS))
        return null;
    // The amount is the price of the period that comes right after it ("9,99 par mois"), the other is asked.
    const after = amountAt + 1 + (CURRENCY_WORDS.has(words[amountAt + 1] ?? '') ? 1 : 0);
    const link = new Set(['par', 'per', 'a', 'l\'', 'chaque', 'every', 'each', 'tous', 'les', '/']);
    const next = periodAt.findIndex(position => position >= after && words.slice(after, position).every(word => link.has(word)));
    if (next < 0)
        return null;
    if (next === 1)
        periods.reverse();
    // The price is asked "per" the second period: the words must say so ("en", "per", "par", "to").
    const value = amount / PRICE_DAYS[periods[0]] * PRICE_DAYS[periods[1]];
    const {locale, _} = ctx;
    const label = days => (days === 7 ? _('week') : days === 365 ? _('year') : _('month'));
    return reply('prix-periode', {value}, formatMoney(value, locale, sign),
        fill(_('{amount} per {from}, shown per {to}'), {amount: formatMoney(amount, locale, sign), from: label(PRICE_DAYS[periods[0]]), to: label(PRICE_DAYS[periods[1]])}));
}

// --- Sleep ----------------------------------------------------------------------------------------

const WAKE_WORDS = set('reveil', 'reveiller', 'reveille', 'reveilles', 'lever', 'leve', 'wake', 'waking', 'woke', 'up');
const BED_WORDS = set('coucher', 'couche', 'bed', 'bedtime', 'dormir', 'endormir', 'endors', 'asleep', 'sleep');
const BED_TRIGGERS = set('coucher', 'couche', 'bed', 'bedtime', 'dormir', 'sommeil', 'sleep', 'cycles', 'cycle');
const SLEEP_WORDS = set('heure', 'heures', 'quelle', 'quel', 'quand', 'dois', 'doit', 'devrais', 'faut', 'me', 'te', 'se', 'je', 'il', 'si', 'what', 'time', 'should', 'go', 'to', 'up', 'at',
    'a', 'a', 'cycles', 'cycle', 'de', 'du', 'des', 'sommeil', 'sleep', 'for', 'pour', 'vers', 'if', 'i', 'when', 'best', 'meilleure', 'meilleur', 'ideal', 'calcul', 'calculer', 'suis',
    'get', 'fall', 'endormir', 'nuit', 'night', 'with', 'avec', 'then', 'alors', 'et', 'and', 'ou', 'or', 'the', 'my', 'mon', 'ma', 'je', 'dois', 'veux', 'want', 'need', 'l\'', 'le', 'la',
    'au', 'en', 'in', 'on', 'be', 'am', 'are', 'is', 'ai', 'avoir', 'have', 'cela', 'that', 'it', 'combien', 'c\'', 'est', 'cest', 'ca', ...WAKE_WORDS, ...BED_WORDS);
const CYCLE = 90;
const FALL_ASLEEP = 15;

function sleep(text, ctx) {
    const tokens = tokenize(text, {monthFirst: false});
    if (!tokens)
        return null;
    const at = tokens.findIndex(token => token.type === 'hm');
    if (at < 0 || tokens.filter(token => token.type === 'hm').length !== 1 || tokens.some(token => !['word', 'hm'].includes(token.type)))
        return null;
    const words = tokens.map(token => (token.type === 'word' ? token.w : null));
    if (!words.some(word => word && BED_TRIGGERS.has(word)) || !words.every(word => word === null || SLEEP_WORDS.has(word)))
        return null;
    // Which time was given: the nearest word before it that says wake or bed. A noun that names what is
    // asked ("bedtime for 5:45") is read the other way round.
    let kind = null;
    for (let k = at - 1; k >= 0 && kind === null; k--) {
        const word = words[k];
        if (!word || word === 'up' && !WAKE_WORDS.has(words[k - 1] ?? ''))
            continue;
        const side = BED_WORDS.has(word) && !WAKE_WORDS.has(word) ? 'bed' : WAKE_WORDS.has(word) ? 'wake' : null;
        if (side === null)
            continue;
        const asked = ['for', 'pour'].includes(words[k + 1] ?? '') && k + 2 === at;
        kind = asked ? (side === 'bed' ? 'wake' : 'bed') : side;
    }
    if (kind === null)
        return null;
    const {h, m} = tokens[at];
    if (!(h >= 0 && h <= 23 && m >= 0 && m <= 59))
        return null;
    const given = h * 60 + m;
    const clock = minutes => `${two(Math.floor(((minutes % 1440) + 1440) % 1440 / 60))}:${two((((minutes % 1440) + 1440) % 1440) % 60)}`;
    const {_} = ctx;
    const times = kind === 'wake' ? [6, 5, 4].map(n => clock(given - FALL_ASLEEP - n * CYCLE)) : [6, 5, 4].map(n => clock(given + FALL_ASLEEP + n * CYCLE));
    const detail = kind === 'wake'
        ? fill(_('To wake up at {time}: 6, 5 or 4 cycles of 90 minutes, 15 minutes to fall asleep'), {time: clock(given)})
        : fill(_('Going to bed at {time}: 6, 5 or 4 cycles of 90 minutes, 15 minutes to fall asleep'), {time: clock(given)});
    return reply('sommeil', {times}, times.join(' · '), detail);
}

// --- Roots, powers, factorials, divisors, primes --------------------------------------------------

const MATH_WORDS = set('de', 'du', 'd\'', 'la', 'le', 'l\'', 'of', 'the', 'a', 'est', 'is', 'combien', 'calcul', 'calculer', 'what', 'quel', 'quelle', 'fait', 'vaut', 'valeur', 'value', 'ca', 'cela');

// The number to show: whole when it is, else six decimals at most.
function shown(value, locale) {
    return Number.isSafeInteger(value) ? plainNumber(value, locale, 0) : plainNumber(Number(value.toPrecision(10)), locale, 6);
}

function root(words, ctx) {
    const at = words.findIndex(word => ['racine', 'sqrt', 'root', 'radical'].includes(word));
    if (at < 0)
        return null;
    const used = new Set([at]);
    let degree = 2;
    for (let k = 0; k < words.length; k++) {
        if (['carree', 'square', 'sqrt'].includes(words[k])) {
            used.add(k);
        } else if (['cubique', 'cube', 'cubic'].includes(words[k])) {
            degree = 3;
            used.add(k);
        } else if (words[k] === 'root' || words[k] === 'racine') {
            used.add(k);
        }
    }
    const values = words.map((word, k) => ({word, k})).filter(({word}) => isNum(word));
    if (values.length !== 1)
        return null;
    used.add(values[0].k);
    if (!covers(words, used, new Set([...MATH_WORDS, ...FILLER])))
        return null;
    const x = num(values[0].word);
    if (degree === 2 && x < 0 || !Number.isFinite(x))
        return null;
    const value = degree === 2 ? Math.sqrt(x) : Math.cbrt(x);
    const {locale, _} = ctx;
    return reply('racine', {value}, shown(value, locale), degree === 2 ? fill(_('Square root of {x}'), {x: plainNumber(x, locale, 6)}) : fill(_('Cube root of {x}'), {x: plainNumber(x, locale, 6)}));
}

const SIGNED = /^-?\d+(?:[.,]\d+)?$/;
const signedNum = word => Number(word.replace(',', '.'));

// "puissance - 2", "puissance moins 2": the sign joins the number it comes before.
function withSigns(words) {
    const out = [];
    for (let i = 0; i < words.length; i++) {
        if (['-', 'moins', 'minus', 'negative', 'negatif'].includes(words[i]) && isNum(words[i + 1] ?? '') && ['puissance', 'power', 'exposant', 'de', 'of', 'the', 'to'].includes(words[i - 1] ?? '')) {
            out.push(`-${words[i + 1]}`);
            i++;
        } else {
            out.push(words[i]);
        }
    }
    return out;
}

function power(spoken, ctx) {
    const words = withSigns(spoken);
    // "2^10", "2**10": one word.
    const caret = words.length <= 6 ? words.findIndex(word => /^-?\d+(?:[.,]\d+)?(?:\^|\*\*)-?\d+(?:[.,]\d+)?$/.test(word)) : -1;
    let base;
    let exponent;
    let used;
    if (caret >= 0) {
        [base, exponent] = words[caret].split(/\^|\*\*(?=-?\d)/).map(signedNum);
        used = new Set([caret]);
    } else {
        const at = words.findIndex(word => ['puissance', 'power', 'exposant', 'exponent'].includes(word));
        const squared = words.findIndex((word, k) => (word === 'carre' && words[k - 1] === 'au') || word === 'squared');
        const cubed = words.findIndex((word, k) => (word === 'cube' && words[k - 1] === 'au') || word === 'cubed');
        if (at >= 0) {
            // A minus sign before a number is "moins" or "negative"; "-2" is read as it is.
            const numbers = words.map((word, k) => ({word, k})).filter(({word}) => SIGNED.test(word));
            const ordinal = numbers.length === 2 && numbers[1].k < at && ['th', 'e', 'eme', 'st', 'nd', 'rd'].includes(words[numbers[1].k + 1] ?? '') && words[at - 1] === words[numbers[1].k + 1];
            if (numbers.length !== 2 || !(ordinal || (numbers[0].k < at && at < numbers[1].k)))
                return null;
            base = signedNum(numbers[0].word);
            exponent = signedNum(numbers[1].word);
            used = new Set([at, numbers[0].k, numbers[1].k]);
            // "to the 8th power": the ordinal ending after the exponent.
            if (['th', 'e', 'eme', 'st', 'nd', 'rd'].includes(words[numbers[1].k + 1] ?? ''))
                used.add(numbers[1].k + 1);
        } else if (squared >= 0 || cubed >= 0) {
            const k = Math.max(squared, cubed);
            const numbers = words.map((word, p) => ({word, p})).filter(({word}) => SIGNED.test(word));
            if (numbers.length !== 1)
                return null;
            base = signedNum(numbers[0].word);
            exponent = squared >= 0 ? 2 : 3;
            used = new Set([numbers[0].p, k, ...(words[k] === 'carre' || words[k] === 'cube' ? [k - 1] : [])]);
        } else {
            return null;
        }
    }
    if (!covers(words, used, new Set([...MATH_WORDS, ...FILLER, 'puissance', 'power', 'to', 'a', 'la', 'the', 'of', 'elevee', 'raised', 'exposant', 'exponent', 'th', 'e', 'eme', 'st', 'nd', 'rd'])))
        return null;
    const value = base ** exponent;
    if (!Number.isFinite(value) || Math.abs(value) >= 1e15 || (base === 0 && exponent <= 0) || (base < 0 && !Number.isInteger(exponent)))
        return null;
    const {locale} = ctx;
    return reply('puissance', {value}, shown(value, locale), `${plainNumber(base, locale, 6)}^${plainNumber(exponent, locale, 6)}`);
}

function factorial(words, ctx) {
    if (!hasAny(words, set('factorielle', 'factorial', 'factoriel')))
        return null;
    const numbers = words.filter(isNum);
    if (numbers.length !== 1 || !covers(words, new Set(words.map((word, k) => (isNum(word) || /^factori/.test(word) ? k : -1))), new Set([...MATH_WORDS, ...FILLER])))
        return null;
    const n = num(numbers[0]);
    if (!Number.isInteger(n) || n < 0 || n > 20)
        return null;
    let value = 1;
    for (let k = 2; k <= n; k++)
        value *= k;
    const {locale} = ctx;
    return reply('factorielle', {value}, new Intl.NumberFormat(locale, {maximumFractionDigits: 0}).format(value), `${plainNumber(n, locale, 0)}! = ${n > 1 ? Array.from({length: Math.min(n, 6)}, (_, k) => n - k).join(' × ') + (n > 6 ? ' × …' : '') : '1'}`);
}

const gcdOf = (a, b) => (b === 0 ? a : gcdOf(b, a % b));

function divisors(words, ctx) {
    const joined = words.join(' ');
    const gcd = /\b(pgcd|gcd)\b/.test(joined) || /plus grand commun diviseur|greatest common (divisor|factor)|highest common factor/.test(joined);
    const lcm = /\b(ppcm|lcm)\b/.test(joined) || /plus petit commun multiple|least common multiple|lowest common multiple/.test(joined);
    if (!gcd && !lcm)
        return null;
    const numbers = words.filter(isNum);
    const wording = new Set(['plus', 'grand', 'petit', 'commun', 'diviseur', 'multiple', 'greatest', 'least', 'lowest', 'highest', 'common', 'divisor', 'factor', 'multiple', 'pgcd', 'ppcm', 'gcd', 'lcm',
        'et', 'and', 'avec', 'with', 'entre', 'between', 'de', 'of', 'the', 'les', 'nombres', 'numbers', 'pour', 'for', 'des', 'a', ',']);
    if (numbers.length < 2 || numbers.length > 3 || !words.every(word => isNum(word) || wording.has(word) || FILLER.has(word)))
        return null;
    const values = numbers.map(num);
    if (values.some(value => !Number.isInteger(value) || value < 1 || value > 1e9))
        return null;
    const g = values.reduce(gcdOf);
    const l = values.reduce((a, b) => a / gcdOf(a, b) * b);
    if (!Number.isSafeInteger(l))
        return null;
    const {locale, _} = ctx;
    const list = values.map(value => plainNumber(value, locale, 0)).join(', ');
    const fields = {...(gcd ? {gcd: g} : {}), ...(lcm ? {lcm: l} : {})};
    const result = gcd && lcm ? `${_('GCD')} ${plainNumber(g, locale, 0)} · ${_('LCM')} ${plainNumber(l, locale, 0)}` : plainNumber(gcd ? g : l, locale, 0);
    return reply('pgcd-ppcm', fields, result, gcd ? fill(_('Greatest common divisor of {list}'), {list}) : fill(_('Least common multiple of {list}'), {list}));
}

function factorsOf(n) {
    const found = [];
    let rest = n;
    for (let p = 2; p * p <= rest; p += p === 2 ? 1 : 2) {
        while (rest % p === 0) {
            found.push(p);
            rest /= p;
        }
    }
    if (rest > 1)
        found.push(rest);
    return found;
}

function prime(words, ctx) {
    if (!words.some(word => /^(premier|premiers|prime|primes|factorisation|factorise|factorize|factoriser|decomposition|decompose|decomposer)$/.test(word)))
        return null;
    const numbers = words.filter(isNum);
    if (numbers.length !== 1)
        return null;
    const wording = new Set(['premier', 'premiers', 'prime', 'primes', 'nombre', 'number', 'est', 'is', 'il', 't', 'est-il', 'ce', 'que', 'en', 'in', 'factors', 'facteurs', 'factor', 'facteur', 'decomposition',
        'decompose', 'decomposer', 'factorisation', 'factorise', 'factorize', 'factoriser', 'of', 'de', 'd\'', 'du', 'a', 'the', 'un', 'une', 'ca', 'cest', 'c\'', 'entier', 'integer', 'whole', 'natural', 'naturel', 'the', 'le',
        'la', 'l\'', 'what', 'are', 'quels', 'sont', 'les', 'check', 'verifier', 'tester', 'test', 'si', 'if', 'whether', 'is', 'it', 'combien', 'calcul', 'calculer', 'decomp', 'primes', 'pas']);
    if (!words.every(word => isNum(word) || wording.has(word)))
        return null;
    const n = num(numbers[0]);
    if (!Number.isInteger(n) || n < 2 || n > 1e9)
        return null;
    const factors = factorsOf(n);
    const {locale, _} = ctx;
    if (factors.length === 1)
        return reply('premier', {prime: true}, fill(_('{n} is prime'), {n: plainNumber(n, locale, 0)}), _('Divisible only by 1 and itself'));
    const text = factors.join('×');
    return reply('premier', {prime: false, factors: text}, `${plainNumber(n, locale, 0)} = ${text}`, fill(_('{n} is not prime'), {n: plainNumber(n, locale, 0)}));
}

/**
 * Reads a sentence as a calculation of daily life, or null.
 *
 * @param {string} text - the sentence as typed
 * @param {string[]} words - the same, read (see phrasing.js)
 * @param {object} ctx - the context of natural.js
 */
export function evaluateDaily(text, words, ctx) {
    // "5!": the sign is a word of its own for the calculation of the factorial.
    const bang = /^(.*?)(\d+)\s*!+(.*)$/.exec(text);
    if (bang && !/[0-9]\s*!/.test(bang[3])) {
        const banged = readWords(`${bang[1]} factorielle ${bang[2]} ${bang[3]}`);
        const found = banged ? factorial(banged, ctx) : null;
        if (found)
            return found;
    }
    // "pgcd(12, 18)": the commas between whole numbers say "and".
    if (/pgcd|ppcm|gcd|lcm/i.test(text) && /\d\s*[,;]\s*\d/.test(text)) {
        const spaced = readWords(text.replace(/(\d+)\s*[,;]\s*(?=\d)/g, '$1 et '));
        const found = spaced ? divisors(spaced, ctx) : null;
        if (found)
            return found;
    }
    return factorial(words, ctx) ?? divisors(words, ctx) ?? prime(words, ctx) ?? root(words, ctx) ?? power(words, ctx) ?? rent(text, words, ctx) ?? sleep(text, ctx) ?? pricePerPeriod(words, ctx);
}
