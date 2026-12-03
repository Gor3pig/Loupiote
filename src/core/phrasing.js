// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// What the calculations of everyday life (kitchen, home, body, work, computing, daily life) have in
// common: a sentence read as words (numbers and their units set apart, thousands joined), and a way
// to say that every word of a sentence is accounted for. A calculation reads the whole sentence or
// nothing: a word it does not know leaves the search to the other sources. Pure.

import {normalize} from './phrase.js';

const NUMBER = /^\d+(?:[.,]\d+)?$/;
const GLUED = /^(\d+(?:[.,]\d+)?)([a-z%€$²][a-z0-9%€$²/]*)$/;
const TIMES = /^(\d+(?:[.,]\d+)?)[x*](\d+(?:[.,]\d+)?)([a-z²][a-z0-9²/]*)?$/;
// "0xff", "0b101": a number written in a base, left whole.
const BASED = /^0[xbo][0-9a-f]+$/;

export const isNum = word => NUMBER.test(word ?? '');
export const num = word => Number(word.replace(',', '.'));
export const set = (...words) => new Set(words);

/**
 * The words of a sentence as they are read: lower case, no accents, "30m2" as "30 m2", "3x4" as
 * "3 x 4", "30 000" as "30000". Null when the sentence is empty or too long to be a calculation.
 *
 * @param {string} text
 * @returns {string[] | null}
 */
export function readWords(text, {thousands = true} = {}) {
    // A comma then a space before a digit ends a number: "4, 250 g" is not 4250.
    // Contractions are one word ("what's", "I'm", "c'est"); "=" and "/" stand between data; "**" is a power.
    const prepared = text.replace(/\b(what|that|it|here|there|who)['\u2019]s\b/gi, '$1s').replace(/\b(i|you|we|they)['\u2019](m|re|ve|ll|d)\b/gi, '$1$2')
        .replace(/\bc['\u2019]est\b/gi, 'cest').replace(/\bbaker['\u2019]s\b/gi, 'bakers').replace(/(\d)\s*m\s*\^\s*2\b/gi, '$1 m2').replace(/(\d)\s*m(?:\^3|\u00b3)/gi, '$1 m3').replace(/(\d)\s*(?:\*\*|\^)\s*-\s*(\d)/g, '$1 puissance moins $2').replace(/(\d)\s*(?:\*\*|\^)\s*(\d)/g, '$1^$2').replace(/\u221a\s*(\d)/g, 'racine $1').replace(/=/g, ' = ');
    const first = normalize(prepared.replace(/[,:;]\s+(?=\d)/g, ' \u00a6 ')).split(' ');
    if (first.length === 0 || first.length > 24 || first[0] === '')
        return null;
    const out = [];
    for (const word of first) {
        if (BASED.test(word)) {
            out.push(word);
            continue;
        }
        // "1m78" is a height: 178 cm.
        const tall = /^([12])m(\d\d)$/.exec(word);
        if (tall) {
            out.push(tall[1] + tall[2], 'cm');
            continue;
        }
        const triple = /^(\d+(?:[.,]\d+)?)x(\d+(?:[.,]\d+)?)x(\d+(?:[.,]\d+)?)([a-z]+)?$/.exec(word);
        if (triple) {
            out.push(triple[1], 'x', triple[2], 'x', triple[3]);
            if (triple[4])
                out.push(triple[4]);
            continue;
        }
        const times = TIMES.exec(word);
        if (times) {
            out.push(times[1], 'x', times[2]);
            if (times[3])
                out.push(times[3]);
            continue;
        }
        const glued = GLUED.exec(word);
        if (glued)
            out.push(glued[1], glued[2]);
        else
            out.push(word);
    }
    // "2 500" is 2500 (a group of three digits after a group of one to three).
    const joined = [];
    for (let i = 0; i < out.length; i++) {
        let word = out[i];
        if (thousands && /^\d{1,3}$/.test(word)) {
            while (/^\d{3}$/.test(out[i + 1] ?? '')) {
                word += out[i + 1];
                i++;
            }
        }
        joined.push(word);
    }
    return joined.filter(word => word !== '\u00a6');
}

/** True when a word of the sentence is one of the words. */
export const hasAny = (words, wanted) => words.some(word => wanted.has(word));

/** True when every word whose place is not in `used` is one of the allowed words. */
export function covers(words, used, allowed) {
    return words.every((word, at) => used.has(at) || allowed.has(word));
}

/** The words that are always harmless in a question: "how much is", "combien de", "pour"... */
export const FILLER = set(
    'de', 'du', 'des', 'd\'', 'la', 'le', 'les', 'l\'', 'un', 'une', 'a', 'au', 'aux', 'en', 'et', 'pour', 'quel', 'quelle', 'quels',
    'quelles', 'combien', 'est', 'sont', 'il', 'faut', 'je', 'j\'', 'ai', 'avoir', 'avec', 'sur', 'par', 'sachant', 'si', 'que', 'qu\'',
    'ca', 'ce', 'cela', 'donc', 'calcul', 'calculer', 'calcule', 'convertir', 'conversion',
    'what', 'how', 'much', 'many', 'is', 'are', 'the', 'of', 'in', 'to', 'for', 'i', 'my', 'me', 'need', 'needs', 'it', 'that', 'this', 'do',
    'does', 'should', 'would', 'with', 'on', 'at', 'from', 'by', 'and', 'if', 'given', 'compute', 'calculate', 'convert', 'whats', 'what\'s',
    's', 'about', 'get', 'got', 'have', 'has', 'an', 'then', 'will', 'be', 'can', 'could',
    'please', 'svp', 'stp', 'plait', 'vous', 'tu', 'te', 'moi', 'donne', 'donnez', 'dis', 'dites', 'peux', 'pouvez', 'you', 'tell', 'give', 'show', 'montre', 'montrez', 'environ',
    'approx', 'approximately', 'roughly', 'juste', 'just', 'exactement', 'exactly', 'aussi', 'also', 'estime', 'estimate', 'trouve', 'find', 'quelle', 'quelles',
    '=', '/', 'cest', 'c\'', 'voudrais', 'veux', 'want', 'would', 'ca', 'font', 'fait', 'calc', 'evaluate', 'eval', 'lieu', 'besoin', 'ou', 'pas', 'quand', 'using', 'use', 'im', 'ive', 'ill', 'whats', 'si', 'faut', 'fais', 'suis', 'est-ce', 'est-il');

/** The number words of a sentence: "one", "deux" ... "ten" and "un" ... "dix". */
const SPELLED = Object.freeze({
    un: 1, une: 1, one: 1, deux: 2, two: 2, trois: 3, three: 3, quatre: 4, four: 4, cinq: 5, five: 5,
    six: 6, sept: 7, seven: 7, huit: 8, eight: 8, neuf: 9, nine: 9, dix: 10, ten: 10,
});

/** The value of a spelled-out number ("trois"), or null. */
export const spelled = word => (Object.hasOwn(SPELLED, word) ? SPELLED[word] : null);

/** The value of a word that is a number written in digits or spelled out, or null. */
export const valueOfWord = word => (isNum(word) ? num(word) : spelled(word));

/**
 * The shape of an answer: what the corpus checks (answer), what is shown (result, detail), what
 * Ctrl+K copies (full).
 */
export const reply = (calc, fields, result, detail, extra = {}) =>
    ({kind: 'calc', calc, answer: {calc, ...fields}, result, detail, full: `${detail} = ${result}`, ...extra});

/** A text with holes: "{name}" is replaced by the value of the same name. */
export const fill = (text, values) => text.replace(/\{(\w+)\}/g, (whole, name) => (Object.hasOwn(values, name) ? values[name] : whole));

/** Places and little words of the house that a sentence may use around its data. */
export const PLACES = set('sol', 'floor', 'cave', 'basement', 'hall', 'hallway', 'entree', 'entrance', 'garage', 'patio', 'driveway', 'bathroom', 'cuisine', 'kitchen', 'salle', 'bain', 'bains', 'wall', 'walls',
    'mur', 'murs', 'living', 'room', 'bedroom', 'chambre', 'terrasse', 'terrace', 'deck', 'shed', 'abri', 'cellier', 'couloir', 'escalier', 'many', 'nb', 'nombre', 'extra', 'marge', 'margin', 'waste', 'chutes',
    'cover', 'covers', 'couvrir', 'couvre', 'ep', 'epaisseur', 'deep', 'thick', 'thickness', 'pese', 'weigh', 'weighs', 'poids', 'surface', 'area', 'aire', 'piece', 'zone', 'total', 'au', 'sq', 'carre',
    'carres', 'square', 'squares', 'needed', 'necessaire', 'faut', 'il', 'number', 'quantite', 'quantity', 'superficie', 'pot', 'pots', 'can', 'cans', 'bidon', 'cubic', 'cube', 'pad', 'footing', 'sera', 'serons', 'sommes', 'on', 'base', 'foundation', 'fondation', 'meaning', 'clair', 'explication', 'explain', 'journalier', 'journaliere', 'single', 'long', 'large', 'longueur', 'largeur', 'length', 'width', 'wide', 'lieu');

const COMMON = new WeakMap();
/** A list of words and the common ones (little words, places): what a calculation allows around its data. */
export function withCommon(list) {
    if (!COMMON.has(list))
        COMMON.set(list, new Set([...list, ...FILLER, ...PLACES]));
    return COMMON.get(list);
}
