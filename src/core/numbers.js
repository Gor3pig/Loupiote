// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Numbers asked in a sentence, worked out here:
//   "1990 en lettres", "write 2027 in words"       a whole number in words, up to the billions (French spelling of 1990, American English)
//   "moyenne 12 15 9 18", "médiane 3 9 4 12 7"     the mean, sum, median, minimum or maximum of a list
//   "MCMXC", "2027 en chiffres romains"            Roman numerals, both ways (1 to 3999)
//   "1920x1080 ratio", "16:9 de 1280 de large"     the aspect ratio of a size, or a side from the other
//   "imc 75 kg 1,80 m"                             the body mass index and its class (WHO)
// The whole sentence must be understood: a word that is not one of these calculations' leaves it to
// the search. Pure: the language is given.

import {answer, fill, set, wordOf} from './answers.js';
import {fold} from './text.js';
import {hasWord, onlyWords} from './phrase.js';
import {plainNumber, quantify} from './quantity.js';

const isNumber = token => token?.type === 'num';

// --- Numbers in words ------------------------------------------------------------------------

const FR_UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze',
    'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
const FR_TENS = [null, null, 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];

// 1 to 99 in French (spelling of 1990: hyphens everywhere); <final> is true when nothing follows (quatre-vingts).
function frBelowHundred(n, final) {
    if (n < 20)
        return FR_UNITS[n];
    const [tens, units] = [Math.floor(n / 10), n % 10];
    if (tens <= 6)
        return units === 0 ? FR_TENS[tens] : `${FR_TENS[tens]}-${units === 1 ? 'et-' : ''}${FR_UNITS[units]}`;
    if (tens === 7)
        return `soixante-${units === 1 ? 'et-' : ''}${FR_UNITS[10 + units]}`;
    if (tens === 8)
        return units === 0 ? `quatre-vingt${final ? 's' : ''}` : `quatre-vingt-${FR_UNITS[units]}`;
    return `quatre-vingt-${FR_UNITS[10 + units]}`;
}

// 1 to 999 in French.
function frBelowThousand(n, final) {
    const [hundreds, rest] = [Math.floor(n / 100), n % 100];
    const parts = [];
    if (hundreds === 1)
        parts.push('cent');
    else if (hundreds > 1)
        parts.push(`${FR_UNITS[hundreds]}-cent${rest === 0 && final ? 's' : ''}`);
    if (rest > 0)
        parts.push(frBelowHundred(rest, final));
    return parts.join('-');
}

/** A whole number (0 to 999 999 999 999) in French words. */
export function frenchWords(n) {
    if (n === 0)
        return FR_UNITS[0];
    const groups = [Math.floor(n / 1e9) % 1000, Math.floor(n / 1e6) % 1000, Math.floor(n / 1e3) % 1000, n % 1000];
    const names = ['milliard', 'million', 'mille', ''];
    const parts = [];
    groups.forEach((group, i) => {
        if (group === 0)
            return;
        const last = groups.slice(i + 1).every(next => next === 0);
        const name = names[i];
        if (name === 'mille') {
            parts.push(group === 1 ? 'mille' : `${frBelowThousand(group, false)}-mille`);
        } else if (name) {
            // A million and a billion are nouns: plural, and their hundreds too.
            parts.push(`${group === 1 ? 'un' : frBelowThousand(group, true)}-${name}${group > 1 ? 's' : ''}`);
        } else {
            parts.push(frBelowThousand(group, last));
        }
    });
    return parts.join('-');
}

const EN_UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen',
    'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = [null, null, 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function enBelowThousand(n) {
    const parts = [];
    if (n >= 100)
        parts.push(`${EN_UNITS[Math.floor(n / 100)]} hundred`);
    const rest = n % 100;
    if (rest > 0 && rest < 20)
        parts.push(EN_UNITS[rest]);
    else if (rest >= 20)
        parts.push(rest % 10 === 0 ? EN_TENS[rest / 10] : `${EN_TENS[Math.floor(rest / 10)]}-${EN_UNITS[rest % 10]}`);
    return parts.join(' ');
}

/** A whole number (0 to 999 999 999 999) in American English words, without "and". */
export function englishWords(n) {
    if (n === 0)
        return EN_UNITS[0];
    const names = ['billion', 'million', 'thousand', ''];
    const groups = [Math.floor(n / 1e9) % 1000, Math.floor(n / 1e6) % 1000, Math.floor(n / 1e3) % 1000, n % 1000];
    return groups.map((group, i) => (group === 0 ? '' : `${enBelowThousand(group)}${names[i] ? ` ${names[i]}` : ''}`)).filter(Boolean).join(' ');
}

const FR_SPELL = set('en', 'toutes', 'lettres', 'ecrire', 'comment', 'ecris', 'quelle', 'est', 'l', 'orthographe', 'de', 'la', 'le', 'cheque', 'montant',
    'somme', 'nombre', 'chiffre', 'ecrit', 'ecrits', 'epeler', 'se', 'dit', 'comme', 'on');
const EN_SPELL = set('in', 'words', 'letters', 'write', 'spell', 'how', 'to', 'do', 'you', 'say', 'as', 'out', 'the', 'number', 'of', 'a', 'check', 'cheque', 'amount', 'text', 'written');

function spelled(tokens, ctx) {
    const numbers = tokens.filter(isNumber);
    if (numbers.length !== 1 || tokens.some(token => ['qty', 'pct', 'dur', 'ratio', 'dims', 'op'].includes(token.type)))
        return null;
    const [token] = numbers;
    if (!Number.isInteger(token.v) || token.v < 0 || token.v >= 1e12)
        return null;
    const words = tokens.filter(token2 => token2.type === 'word').map(word => word.w);
    const french = words.includes('lettres');
    const english = words.some(word => ['words', 'letters', 'spell'].includes(word));
    if (french === english)
        return null;
    // Up to two words that name what is written ("chèque", "montant"), the others must say it.
    const known = french ? FR_SPELL : EN_SPELL;
    const unknown = words.filter(word => !known.has(word));
    if (unknown.length > 2 || words.length > 8)
        return null;
    const text = french ? frenchWords(token.v) : englishWords(token.v);
    return answer('en-lettres', {words: text}, text, fill(ctx._('{number} in words'), {number: plainNumber(token.v, ctx.locale, 0)}));
}

// --- Statistics ------------------------------------------------------------------------------

const STATS = {
    average: ['moyenne', 'average', 'mean', 'moyen'], sum: ['somme', 'sum', 'total', 'additionne', 'additionner', 'totalise'], median: ['mediane', 'median'],
    min: ['min', 'minimum', 'plus-petit'], max: ['max', 'maximum', 'plus-grand'],
};
const STATS_WORDS = set('additionne', 'additionner', 'totalise', 'plus', 'petit', 'grand', 'petite', 'grande', 'smallest', 'largest', 'highest', 'lowest', 'biggest', 'de', 'des', 'notes', 'calcule', 'la', 'of', 'le', 'les', 'valeurs', 'values', 'numbers', 'nombres', 'et', 'and', 'virgule', 'liste', 'list',
    'ces', 'these', 'the', 'pour', 'for', 'temperatures', 'prix', 'prices', 'montants', 'depenses', 'ventes', 'scores', 'age', 'ages', 'poids');

function statistics(tokens, ctx) {
    let kind = Object.keys(STATS).find(name => hasWord(tokens, new Set(STATS[name])));
    // "plus petit", "plus grand": two words for the minimum and the maximum.
    const adjacent = (a, b) => tokens.some((token, i) => wordOf(token) === a && wordOf(tokens[i + 1]) === b);
    if (!kind && (adjacent('plus', 'petit') || adjacent('plus', 'petite')))
        kind = 'min';
    if (!kind && (adjacent('plus', 'grand') || adjacent('plus', 'grande')))
        kind = 'max';
    if (!kind)
        return null;
    // Groups of three digits are numbers of a list here: "120 450 780".
    const values = tokens.filter(isNumber).flatMap(token => (token.parts?.length > 1 ? token.parts.map(part => Number(part.replace(',', '.'))) : [token.v]));
    const words = tokens.filter(token => token.type === 'word');
    if (values.length < 2 || values.length > 60 || tokens.some(token => ['qty', 'pct', 'dur', 'ratio', 'dims'].includes(token.type)) ||
        tokens.some(token => token.type === 'op' && !['+', '/'].includes(token.op)) || !onlyWords(words, new Set([...STATS_WORDS, ...Object.values(STATS).flat()])))
        return null;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    const value = {
        average: values.reduce((sum, v) => sum + v, 0) / values.length,
        sum: values.reduce((sum, v) => sum + v, 0),
        median: sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
        min: sorted[0],
        max: sorted[sorted.length - 1],
    }[kind];
    const {locale, _} = ctx;
    const label = {average: _('mean'), sum: _('sum'), median: _('median'), min: _('minimum'), max: _('maximum')}[kind];
    return answer('stats', {value}, plainNumber(value, locale, 4), fill(_('{label} of {count} numbers'), {label, count: values.length}));
}

// --- Roman numerals --------------------------------------------------------------------------

const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];

/** A number from 1 to 3999 in Roman numerals. */
export function toRoman(n) {
    let left = n;
    let text = '';
    for (const [value, letters] of ROMAN) {
        while (left >= value) {
            text += letters;
            left -= value;
        }
    }
    return text;
}

/** The number a Roman numeral writes (1 to 3999), or null when it is not written the usual way. */
export function fromRoman(text) {
    if (!/^[MDCLXVI]+$/.test(text))
        return null;
    let value = 0;
    let rest = text;
    for (const [number, letters] of ROMAN) {
        while (rest.startsWith(letters)) {
            value += number;
            rest = rest.slice(letters.length);
        }
    }
    return rest === '' && value >= 1 && value <= 3999 && toRoman(value) === text ? value : null;
}

const ROMAN_CUES = set('annee', '=', 'quelle', 'c\'est', 'c\'', 'est', 'quoi', 'decimal', 'decimale', 'quoi', 'c', 'valeur', 'vaut', 'que', 'arabes', 'nombre', 'numbers', 'for', 'pour', 'en', 'nombres', 'chiffres', 'chiffre', 'romain', 'romains', 'roman', 'numerals', 'numeral', 'en', 'in', 'to', 'convertir', 'convert', 'ecrire', 'write',
    'ecris', 'comment', 'what', 'is', 'que', 'vaut', 'valeur', 'arabes', 'arabe', 'arabic', 'nombre', 'number', 'numbers', 'digits', 'chiffres', 'as', 'a', 'the',
    'quel', 'quelle', 'est', 'l', 'equivalent', 'de', 'combien', 'fait', 'ca', 'sont', 'font');

const numeral0 = raw => raw.some(word => /^[MDCLXVI]+$/.test(word) && fromRoman(word) !== null);

function roman(text, ctx) {
    // (A question mark at the end says nothing.)
    const raw = text.trim().replace(/(?:\s*[?!.])+$/, '').split(/\s+/);
    const {locale, _} = ctx;
    if (raw.length === 0 || raw.length > 8)
        return null;
    const folded = raw.map(word => fold(word));
    // A numeral alone, in capitals: long enough not to be a word ("MIX" is a playlist, "XXL" a size).
    if (raw.length === 1) {
        const value = raw[0].length >= 4 ? fromRoman(raw[0]) : null;
        return value === null ? null : answer('romains', {value}, plainNumber(value, locale, 0), fill(_('{numeral} in Arabic numerals'), {numeral: raw[0]}));
    }
    const cue = folded.includes('=') || folded.includes("c'est") && numeral0(raw) || folded.includes('combien') && folded.includes("c'est") || folded.some(word => ['chiffres', 'chiffre', 'romain', 'romains', 'roman', 'numerals', 'numeral', 'arabes', 'arabe', 'arabic', 'vaut', 'convertir', 'convert', 'nombre', 'nombres', 'number', 'numbers', 'valeur', 'decimal', 'decimale'].includes(word)) ||
        folded.join(' ').startsWith('what is');
    const numeral = raw.filter(word => /^[MDCLXVI]+$/.test(word) && fromRoman(word) !== null);
    const lowerNumeral = raw.filter((word, i) => /^[mdclxvi]+$/.test(folded[i]) && !ROMAN_CUES.has(folded[i]) && fromRoman(folded[i].toUpperCase()) !== null);
    const digits = raw.filter(word => /^\d+$/.test(word));
    const others = folded.filter((word, i) => !numeral.includes(raw[i]) && !digits.includes(raw[i]) && !lowerNumeral.includes(raw[i]));
    const romanAsked = folded.some(word => ['romain', 'romains', 'roman', 'numerals', 'numeral'].includes(word));
    // Roman to Arabic: "convertir XLII", "XVI en chiffres", "what is XLIX".
    if (cue && digits.length === 0 && (numeral.length === 1 || numeral.length === 0 && lowerNumeral.length === 1 && !romanAsked) && others.every(word => ROMAN_CUES.has(word)) &&
        (!romanAsked || folded.findIndex(word => ['romain', 'romains', 'roman'].includes(word)) < raw.indexOf(numeral[0]) ||
            folded.some(word => ['decimal', 'decimale', 'arabes', 'arabe', 'arabic', 'nombre', 'nombres', 'number', 'numbers', 'valeur', 'vaut'].includes(word)))) {
        const word = numeral[0] ?? lowerNumeral[0];
        const value = fromRoman(word.toUpperCase());
        return answer('romains', {value}, plainNumber(value, locale, 0), fill(_('{numeral} in Arabic numerals'), {numeral: word.toUpperCase()}));
    }
    // Arabic to Roman: "2027 en chiffres romains", "roman numeral 44", "1666 to roman".
    if (romanAsked && digits.length === 1 && numeral.length === 0 && others.every(word => ROMAN_CUES.has(word))) {
        const value = Number(digits[0]);
        if (value < 1 || value > 3999)
            return null;
        return answer('romains', {value: toRoman(value)}, toRoman(value), fill(_('{number} in Roman numerals'), {number: String(value)}));
    }
    return null;
}

// --- Aspect ratios ---------------------------------------------------------------------------

const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
const RATIO_CUES = set('ratio', 'format', 'rapport', 'proportion', 'aspect', 'proportions');
const RATIO_WORDS = set('px', 'pixels', 'pixel', 'redimensionner', 'donne', 'donnes', 'quelle', 'combien', 'pour', 'une', 'un', 'quel', 'format', 'pour', 'avec', 'with', 'width', 'height', 'hauteur', 'largeur', 'de', 'du', 'la', 'le', 'of', 'an', 'aspect', 'ratio', 'format', 'rapport', 'proportion', 'proportions', 'ecran', 'screen', 'image', 'photo',
    'resolution', 'video', 'quel', 'quelle', 'what', 'is', 'pour', 'for', 'at', 'a', 'en', 'in', 'large', 'wide', 'width', 'largeur', 'haut', 'high', 'tall',
    'height', 'hauteur', 'de', 'avec', 'with', 'donne', 'give', 'calcule', 'trouve', 'find', 'les', 'dimensions');

function aspectRatio(allTokens, ctx) {
    const {locale, _} = ctx;
    // "16/9" is a ratio when sides are asked for.
    const sides = hasWord(allTokens, set('largeur', 'hauteur', 'width', 'height', 'large', 'haut', 'wide'));
    const tokens = allTokens.map(token => {
        const slash = sides && token.type === 'word' ? /^(\d+)\/(\d+)$/.exec(token.w) : null;
        return slash ? {type: 'ratio', a: Number(slash[1]), b: Number(slash[2])} : token;
    });
    if (tokens.length > 10)
        return null;
    const ratios = tokens.filter(token => token.type === 'ratio');
    const words = tokens.filter(token => token.type === 'word');
    // A size to its format: "1920x1080 ratio", "rapport 1440 900".
    const dims = tokens.find(token => token.type === 'dims');
    const pair = dims ? [dims.a, dims.b] : tokens.filter(isNumber).length === 2 ? tokens.filter(isNumber).map(token => token.v) : null;
    if (ratios.length === 0 && pair && !(dims && tokens.some(isNumber)) && !hasWord(tokens, set('a', 'sur', 'to', 'by')) && hasWord(tokens, RATIO_CUES) && onlyWords(words, RATIO_WORDS) && tokens.every(token => ['dims', 'num', 'word'].includes(token.type)) &&
        pair.every(value => Number.isInteger(value) && value > 0)) {
        const divisor = gcd(pair[0], pair[1]);
        const text = `${pair[0] / divisor}:${pair[1] / divisor}`;
        return answer('ratio', {ratio: text}, text, `${pair[0]} × ${pair[1]}`);
    }
    // A side from the other: "16:9 de 1280 de large", "hauteur en 4:3 pour 1024 de large".
    const numbers = tokens.filter(isNumber);
    if (ratios.length === 1 && numbers.length === 1 && onlyWords(words, RATIO_WORDS) && ratios[0].a > 0 && ratios[0].b > 0) {
        // The side right next to the number is the one given: "height 1080", "1280 de large", "1200 high"; a side
        // set apart by a "pour" or a "for" ("hauteur pour 3440") is the one asked, and the other is given.
        const sideOf = word => (['large', 'wide', 'width', 'largeur'].includes(word) ? 'width' : ['haut', 'high', 'tall', 'height', 'hauteur'].includes(word) ? 'height' : null);
        const at = tokens.indexOf(numbers[0]);
        // ("largeur de 2560": a "de" or an "at" between the side and the number changes nothing.)
        let back = at - 1;
        while (back > 0 && ['de', 'of', 'at', 'a', 'est', 'is', 'd', 'l'].includes(wordOf(tokens[back]) ?? '') )
            back--;
        const before = sideOf(wordOf(tokens[back]));
        const after = sideOf(tokens.slice(at + 1).filter(token => token.type === 'word' && !['de', 'of'].includes(token.w)).map(token => token.w)[0]);
        const named = words.map(word => sideOf(word.w)).find(side => side !== null) ?? null;
        const given = before ?? after ?? (named === null ? null : named === 'width' ? 'height' : 'width');
        if (given === null)
            return null;
        // "height for 1600 width": the side asked is the other one.
        const asked = given === 'width' ? 'height' : 'width';
        const value = given === 'width' ? numbers[0].v * ratios[0].b / ratios[0].a : numbers[0].v * ratios[0].a / ratios[0].b;
        return answer('ratio', {value}, plainNumber(value, locale, 2), fill(_('{asked} for a {given} of {number}'), {asked: asked === 'width' ? _('width') : _('height'), given: given === 'width' ? _('width') : _('height'), number: plainNumber(numbers[0].v, locale)}));
    }
    return null;
}

// --- Body mass index -------------------------------------------------------------------------

const BMI_WORDS = set('fais', 'calculer', 'at', 'and', 'poids', 'taille', 'weighs', 'height', 'weight', 'kilos', 'mesure', 'pour', 'pese', 'mesure', 'pesant', 'tall', 'weigh', 'weighs', 'je', 'et', 'suis', 'ma', 'mon', 'pour', 'vers', 'imc', 'bmi', 'indice', 'de', 'masse', 'corporelle', 'body', 'mass', 'index', 'mon', 'my', 'pour', 'for', 'calcul', 'calcule', 'et', 'and',
    'kilos', 'kilo', 'mesure', 'taille', 'poids', 'weight', 'height', 'avec', 'with', 'suis', 'am', 'i', 'je', 'quel', 'what', 'is', 'est', 'm', 'cm', 'normal', 'un',
    'une', 'a', 'of', 'the');
const BMI_CUES = set('imc', 'bmi', 'indice', 'index');

function bodyMassIndex(allTokens, ctx) {
    // "je pèse 60 kg et je mesure 1,65 m" asks as well as the word "imc" does; a slash between the two only joins them.
    if (!hasWord(allTokens, BMI_CUES) && !(hasWord(allTokens, set('pese', 'weigh', 'weighs')) && hasWord(allTokens, set('mesure', 'tall'))))
        return null;
    const tokens = allTokens.filter(token => !(token.type === 'op' && token.op === '/'));
    // "1m65" and "1 m 78" are heights written in two parts.
    const split = [];
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        const glued = wordOf(token) && /^(\d)m(\d{2})$/.exec(token.w);
        // "poids 85 taille 1,83": the word says which is which.
        if (['poids', 'weight'].includes(wordOf(token)) && isNumber(tokens[i + 1]) && tokens[i + 1].v >= 10) {
            split.push({type: 'qty', v: tokens[i + 1].v, unit: {kind: 'mass', size: 1, name: 'kg'}});
            i++;
        } else if (['taille', 'height'].includes(wordOf(token)) && isNumber(tokens[i + 1]) && (tokens[i + 1].v < 3 || tokens[i + 1].v >= 80)) {
            split.push(tokens[i + 1].v < 3 ? {type: 'qty', v: tokens[i + 1].v, unit: {kind: 'length', size: 1, name: 'm'}} : {type: 'qty', v: tokens[i + 1].v, unit: {kind: 'length', size: 0.01, name: 'cm'}});
            i++;
        } else if (glued) {
            split.push({type: 'qty', v: Number(glued[1]) + Number(glued[2]) / 100, unit: {kind: 'length', size: 1, name: 'm'}});
        } else if (token.type === 'qty' && token.unit.kind === 'length' && token.unit.name === 'm' && token.v < 3 && isNumber(tokens[i + 1]) && tokens[i + 1].v >= 10 && tokens[i + 1].v <= 99 &&
            Number.isInteger(tokens[i + 1].v)) {
            split.push({...token, v: token.v + tokens[i + 1].v / 100});
            i++;
        } else {
            split.push(token);
        }
    }
    const weights = split.filter(token => token.type === 'qty' && token.unit.kind === 'mass' && token.unit.size === 1);
    const heights = split.filter(token => token.type === 'qty' && token.unit.kind === 'length' && ['m', 'cm'].includes(token.unit.name));
    const bare = split.filter(isNumber);
    let meters = null;
    if (heights.length === 1 && bare.length === 0)
        meters = heights[0].v * heights[0].unit.size;
    else if (heights.length === 0 && bare.length === 1)
        meters = bare[0].v >= 0.8 && bare[0].v <= 2.6 ? bare[0].v : bare[0].v >= 80 && bare[0].v <= 260 ? bare[0].v / 100 : null;
    const words = split.filter(token => token.type === 'word');
    if (weights.length !== 1 || meters === null || !(meters >= 0.8 && meters <= 2.6) || split.some(token => !['qty', 'num', 'word'].includes(token.type)) ||
        split.some(token => token.type === 'qty' && !weights.includes(token) && !heights.includes(token) && token.unit.kind !== 'length') || !onlyWords(words, BMI_WORDS))
        return null;
    const kilos = weights[0].v;
    if (!(kilos >= 10 && kilos <= 500))
        return null;
    const bmi = kilos / (meters * meters);
    const category = bmi < 18.5 ? 'maigreur' : bmi < 25 ? 'normal' : bmi < 30 ? 'surpoids' : 'obesite';
    const {locale, _} = ctx;
    const label = {maigreur: _('underweight'), normal: _('normal weight'), surpoids: _('overweight'), obesite: _('obesity')}[category];
    return answer('imc', {bmi, category}, `${plainNumber(bmi, locale)} · ${label}`, fill(_('{kilos} kg, {meters} m'), {kilos: plainNumber(kilos, locale), meters: plainNumber(meters, locale)}));
}

/**
 * Reads a sentence as a calculation on numbers: in words, statistics, Roman numerals, ratios, body mass index.
 *
 * @param {string} text
 * @param {object} ctx - {locale, _}
 */
export function evaluateNumbers(text, ctx) {
    // (A "?" or a pause says nothing here.)
    const tokens = quantify(text)?.filter(token => !(token.type === 'word' && ['inconnue', 'virgule'].includes(token.w)));
    return roman(text, ctx) ?? (tokens ? spelled(tokens, ctx) ?? bodyMassIndex(tokens, ctx) ?? aspectRatio(tokens, ctx) ?? statistics(tokens, ctx) : null);
}
