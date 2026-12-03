// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// The kitchen and the house, asked in a sentence and worked out here:
//   "2 cuillères à soupe en ml", "1 cup in ml"            spoons, cups and glasses, in millilitres and back
//   "250 g pour 4 personnes, combien pour 6"              a recipe for another number of people
//   "500 g de farine 350 g d'eau hydratation"             the hydration of a dough, the water or the flour it needs
//   "pièce de 4 m sur 3,5 m", "peinture 40 m² 2 couches"  the area of a room, the paint
//   "carrelage 20 m² carreaux 30x30", "béton 5 m x 4 m 10 cm", "pente 2 m sur 20 m"
// The whole sentence must be understood: a word that is not one of these calculations' leaves it to
// the search. Pure: the language is given.

import {FILLER, covers, fill, hasAny, isNum, num, reply, set, valueOfWord, withCommon} from './phrasing.js';
import {plainNumber} from './quantity.js';

// --- Spoons, cups and glasses -----------------------------------------------------------------

// Millilitres in a unit; the units that are cooking's own are those that say "cooking" is asked.
const VOLUMES = Object.freeze({
    ml: [1, false], cl: [10, false], dl: [100, false], l: [1000, false],
    tsp: [5, true], tbsp: [15, true], tasse: [250, true], cup: [236.588, true], verre: [200, true],
    floz: [29.5735, true], pint: [473.176, true], quart: [946.353, true], gal: [3785.41, true],
});
const VOLUME_NAMES = Object.freeze({
    ml: ['ml', 'millilitre', 'millilitres', 'milliliter', 'milliliters'],
    cl: ['cl', 'centilitre', 'centilitres', 'centiliter', 'centiliters'],
    dl: ['dl', 'decilitre', 'decilitres', 'deciliter', 'deciliters'],
    l: ['l', 'litre', 'litres', 'liter', 'liters'],
    tsp: ['cuillere a cafe', 'cuilleres a cafe', 'c a c', 'c a cafe', 'cac', 'cc', 'cuil a cafe', 'cuill a cafe', 'cuillere cafe', 'cuilleres cafe', 'teaspoon', 'teaspoons', 'tsp', 'tsps'],
    tbsp: ['cuillere a soupe', 'cuilleres a soupe', 'c a s', 'c a soupe', 'cas', 'cs', 'cuil a soupe', 'cuill a soupe', 'cuillere soupe', 'cuilleres soupe', 'tablespoon', 'tablespoons', 'tbsp', 'tbsps', 'tbs'],
    tasse: ['tasse', 'tasses'],
    cup: ['cup', 'cups'],
    verre: ['verre', 'verres'],
    floz: ['fl oz', 'floz', 'fluid ounce', 'fluid ounces'],
    pint: ['pint', 'pints'],
    quart: ['quart', 'quarts'],
    gal: ['gallon', 'gallons', 'gal'],
});
const VOLUME_BY_NAME = new Map(Object.entries(VOLUME_NAMES).flatMap(([unit, names]) => names.map(name => [name, unit])));
const SEPARATORS = set('en', 'in', 'to', 'vers', 'into', 'as', 'equals', 'egal', 'font', 'donne', 'equivalent', 'a', 'dans');

// The unit written at words[at]: {unit, used}, the longest name first.
function volumeAt(words, at) {
    for (let size = 3; size >= 1; size--) {
        const unit = VOLUME_BY_NAME.get(words.slice(at, at + size).join(' '));
        if (unit && words.slice(at, at + size).length === size)
            return {unit, used: size};
    }
    return null;
}

function volume(words, ctx) {
    const at = words.findIndex(isNum);
    if (at < 0 || words.filter(isNum).length !== 1)
        return null;
    const linking = new Set([...FILLER, ...SEPARATORS]);
    // "how many ml in 2 cups": the unit asked comes first, then the amount and its unit.
    let asked = null;
    let start = 0;
    for (let k = 0; k < at && asked === null; k++) {
        const found = volumeAt(words, k);
        if (!found)
            continue;
        const between = words.slice(k + found.used, at);
        // A question word before and a link after: "combien de ml dans 2 tasses", "how many ml in 2 cups".
        if (hasAny(words.slice(0, k), set('combien', 'how', 'many', 'quel', 'quelle', 'what')) && covers(words.slice(0, k), new Set(), linking) &&
            covers(between, new Set(), linking) && between.some(word => ['dans', 'in', 'pour', 'for', '=', 'egal', 'equals', 'is', 'est', 'font', 'fait', 'make'].includes(word))) {
            asked = found;
            start = k;
        }
    }
    if (asked === null && !covers(words.slice(0, at), new Set(), FILLER))
        return null;
    const from = volumeAt(words, at + 1);
    if (!from)
        return null;
    let i = at + 1 + from.used;
    let to = asked;
    if (to === null) {
        while (linking.has(words[i]))
            i++;
        to = volumeAt(words, i);
        if (!to || !covers(words.slice(i + to.used), new Set(), linking))
            return null;
    } else if (!covers(words.slice(i), new Set(), linking) || start < 0) {
        return null;
    }
    if (from.unit === to.unit)
        return null;
    // Between metric units there is nothing of the kitchen: the calculator of units says it.
    if (!VOLUMES[from.unit][1] && !VOLUMES[to.unit][1])
        return null;
    const {locale, _} = ctx;
    const symbols = {
        ml: 'ml', cl: 'cl', dl: 'dl', l: 'L', tsp: _('tsp'), tbsp: _('tbsp'), tasse: _('cup (250 ml)'), cup: _('US cup'), verre: _('glass'),
        floz: _('fl oz'), pint: _('US pint'), quart: _('US quart'), gal: _('US gallon'),
    };
    const amount = num(words[at]);
    const value = amount * VOLUMES[from.unit][0] / VOLUMES[to.unit][0];
    if (!(amount > 0) || !Number.isFinite(value))
        return null;
    const digits = to.unit === 'ml' || to.unit === 'cl' ? 2 : 3;
    return reply('cuisine-volume', {value, unit: to.unit}, `${plainNumber(value, locale, digits)} ${symbols[to.unit]}`,
        `${plainNumber(amount, locale)} ${symbols[from.unit]}`);
}

// --- A recipe for another number of people -----------------------------------------------------

const PEOPLE = set('ppl', 'pers', 'personne', 'personnes', 'people', 'persons', 'person', 'servings', 'serving', 'portions', 'portion', 'convives', 'couverts', 'guests', 'parts');
const COUNT_BEFORE = set('est', 'sera', 'serons', 'sommes', 'a', 'adapter', 'pour', 'for', 'to', 'from', 'need', 'needs', 'want', 'cook', 'cooking', 'cuisine', 'cuisiner', 'serves', 'serve', 'feed', 'feeds', 'vers', 'scale', 'faut', 'pr');
const RECIPE_WORDS = set('recette', 'recipe', 'scale', 'scaling', 'ajuster', 'adapter', 'uses', 'use', 'utilise', 'servings', 'serving', 'personnes', 'personne',
    'people', 'persons', 'person', 'portions', 'portion', 'convives', 'couverts', 'guests', 'parts', 'combien', 'quantite', 'quantity', 'cuisine', 'cook', 'cooking',
    'cuisiner', 'faut', 'need', 'needs', 'want', 'serves', 'serve', 'feed', 'feeds', 'vers', 'pr', 'pour', 'for', 'to', 'from', 'i', 'je', 'j\'', 'ai', 'besoin', 'recettes', 'adjust', 'adjusted', 'make', 'makes');
const KITCHEN_UNITS = set('g', 'kg', 'ml', 'cl', 'dl', 'l', 'mg', 'oz', 'lb', 'lbs', 'cup', 'cups', 'tasse', 'tasses', 'tsp', 'tbsp', 'cuilleres', 'cuillere', 'tablespoons',
    'tablespoon', 'teaspoons', 'teaspoon', 'pincee', 'pincees', 'gousse', 'gousses', 'tranche', 'tranches', 'oeuf', 'oeufs', 'eggs', 'egg', 'verre', 'verres', 'sachet', 'sachets', 'litre', 'litres');

/** A recipe for another number of people, or null (the rule of three reads such a sentence as well). */
export function evaluateRecipe(words, ctx) {
    if (!hasAny(words, RECIPE_WORDS))
        return null;
    const numbers = words.map((word, at) => ({word, at})).filter(({word}) => isNum(word));
    if (numbers.length !== 3)
        return null;
    const isCount = ({at}) => PEOPLE.has(words[at + 1] ?? '') || (COUNT_BEFORE.has(words[at - 1] ?? '') && !KITCHEN_UNITS.has(words[at + 1] ?? ''));
    const counts = numbers.filter(isCount);
    const amounts = numbers.filter(entry => !isCount(entry));
    if (counts.length !== 2 || amounts.length !== 1)
        return null;
    // A word of condition between the two counts ("pour 6 si 250 g pour 4"): the count on the side of the amount is the known one.
    const marker = words.findIndex(word => ['si', 'if', 'sachant', 'given', 'quand', 'when'].includes(word));
    const between = marker > counts[0].at && marker < counts[1].at;
    const flipped = between && amounts[0].at > marker;
    // The order of reading says which count is known only when the amount comes first; otherwise it is a question.
    // Amount first: the known count is the first. Amount between the counts: only when "recette" or "recipe" comes
    // before the first count ("recipe for 4 uses 300 g, for 6"); "for 6 people? the recipe is 300 g for 4" is a question first.
    if (!flipped && amounts[0].at > counts[0].at) {
        const recipeBefore = words.slice(0, counts[0].at).some(word => ['recette', 'recettes', 'recipe', 'recipes'].includes(word));
        if (!(amounts[0].at < counts[1].at && recipeBefore))
            return null;
    }
    const [source, target] = (flipped ? [counts[1], counts[0]] : counts).map(({word}) => num(word));
    const amount = num(amounts[0].word);
    if (!(source > 0 && target > 0 && amount > 0))
        return null;
    // What is counted: a unit or a noun right after the amount ("250 g", "3 oeufs"), then maybe "de farine".
    const used = new Set(numbers.map(({at}) => at));
    let unit = '';
    const next = words[amounts[0].at + 1];
    const spoon = volumeAt(words, amounts[0].at + 1);
    if (spoon && spoon.used > 1) {
        // "c. à soupe", "cuillères à café": a unit of several words.
        unit = words.slice(amounts[0].at + 1, amounts[0].at + 1 + spoon.used).join(' ');
        for (let k = 0; k < spoon.used; k++)
            used.add(amounts[0].at + 1 + k);
        let k = amounts[0].at + 1 + spoon.used;
        if (['de', 'd\'', 'of'].includes(words[k] ?? ''))
            used.add(k++);
        for (let n = 0; n < 4 && k < words.length && /^\p{L}+$/u.test(words[k]) && !COUNT_BEFORE.has(words[k]) && !PEOPLE.has(words[k]) && !RECIPE_WORDS.has(words[k]); n++)
            used.add(k++);
    } else if (next && !isNum(next) && !FILLER.has(next) && !RECIPE_WORDS.has(next)) {
        unit = next;
        used.add(amounts[0].at + 1);
        // "de farine", "of flour", "d'eau", "butter", "pommes de terre": an ingredient, up to four words.
        let k = amounts[0].at + 2;
        if (['de', 'd\'', 'of'].includes(words[k] ?? ''))
            used.add(k++);
        for (let n = 0; n < 4 && k < words.length && /^\p{L}+$/u.test(words[k]) && !COUNT_BEFORE.has(words[k]) && !PEOPLE.has(words[k]) && !RECIPE_WORDS.has(words[k]); n++)
            used.add(k++);
    }
    const loose = new Set([...FILLER, ...RECIPE_WORDS, ...PEOPLE, 'on', 'sera', 'serons', 'sommes', ',']);
    if (!covers(words, used, loose) || !(unit === '' ? true : /^\p{L}+$/u.test(unit)) || unit === '' && !hasAny(words, set('recette', 'recipe', 'scale', 'ajuster', 'adapter')))
        return null;
    const value = amount * target / source;
    const {locale, _} = ctx;
    return reply('recette-personnes', {value}, `${plainNumber(value, locale, 2)}${unit ? ` ${unit}` : ''}`,
        fill(_('{amount}{unit} for {from} people, for {to}'), {amount: plainNumber(amount, locale, 2), unit: unit ? ` ${unit}` : '', from: plainNumber(source, locale), to: plainNumber(target, locale)}));
}

// --- The hydration of a dough ------------------------------------------------------------------

const WATER = set('eau', 'water');
const FLOUR = set('farine', 'flour');
const MASS = Object.freeze({ml: 1, cl: 10, l: 1000, litre: 1000, litres: 1000, g: 1, gr: 1, grammes: 1, gramme: 1, grams: 1, gram: 1, kg: 1000, kilo: 1000, kilos: 1000, kilogramme: 1000, kilogrammes: 1000, kilograms: 1000, kilogram: 1000});
const HYDRATION_WORDS = set('hydratation', 'hydration', 'taux', 'rate', 'pate', 'dough', 'pain', 'bread', 'pate', 'a', 'de', 'd\'', 'of', 'avec', 'with', 'at', 'quelle',
    'quel', 'combien', 'how', 'much', 'many', 'need', 'needed', 'needs', 'for', 'pour', 'faut', 'il', 'et', 'and', 'la', 'le', 'l\'', 'en', 'in', 'is', 'what', 'my',
    'pizza', 'focaccia', 'baguette', 'bakers', 'boulanger', 'percentage', 'pourcentage', 'hydra', 'hydrat', 'water', 'eau', 'flour', 'farine', 'g', 'kg', 'percent', 'pourcent', '%', 'grammes', 'gramme', 'grams', 'gram', 'kilo', 'kilos');

function hydration(words, ctx) {
    const named = hasAny(words, set('hydratation', 'hydration', 'hydrat', 'hydra', 'pate', 'dough', 'bakers', 'boulanger'));
    // Without the word, a mass of flour or of water and a percentage say it as well.
    if (!named && !(hasAny(words, FLOUR) || hasAny(words, WATER)) || !named && !words.some(word => word === '%' || word === 'percent' || word === 'pourcent'))
        return null;
    // The masses, each with what it is the mass of, and the rate when there is one.
    const entries = [];
    let rate = null;
    const used = new Set();
    for (let at = 0; at < words.length; at++) {
        if (!isNum(words[at]))
            continue;
        used.add(at);
        if (words[at + 1] === '%' || ['percent', 'pourcent'].includes(words[at + 1] ?? '')) {
            if (rate !== null)
                return null;
            rate = num(words[at]);
            used.add(at + 1);
        } else if (Object.hasOwn(MASS, words[at + 1] ?? '')) {
            used.add(at + 1);
            entries.push({at, grams: num(words[at]) * MASS[words[at + 1]]});
        } else {
            return null;
        }
    }
    const labelOf = at => {
        // "500 g de farine", "350 g d'eau", "330 g farine": the word after the unit, maybe past "de".
        let k = at + 2;
        if (['de', 'd\'', 'of'].includes(words[k] ?? ''))
            k++;
        return WATER.has(words[k] ?? '') ? 'water' : FLOUR.has(words[k] ?? '') ? 'flour' : null;
    };
    const before = at => (WATER.has(words[at - 1] ?? '') ? 'water' : FLOUR.has(words[at - 1] ?? '') ? 'flour' : null);
    // "eau 330 g farine 500 g" is written label first; "500 g de farine 350 g d'eau" number first.
    const labelFirst = entries.length > 0 && before(entries[0].at) !== null;
    const kinds = entries.map(entry => (labelFirst ? before(entry.at) : labelOf(entry.at)));
    if (kinds.some(kind => kind === null) || new Set(kinds).size !== kinds.length)
        return null;
    const rest = new Set(words.map((word, at) => (used.has(at) ? null : word)).filter(Boolean));
    if (![...rest].every(word => withCommon(HYDRATION_WORDS).has(word)))
        return null;
    const {locale, _} = ctx;
    const mass = kind => entries[kinds.indexOf(kind)].grams;
    if (entries.some(entry => !(entry.grams > 0)))
        return null;
    if (entries.length === 2 && rate === null) {
        const percent = mass('water') / mass('flour') * 100;
        return reply('hydratation-pain', {percent}, `${plainNumber(percent, locale, 1)} %`,
            fill(_('{water} g of water, {flour} g of flour'), {water: plainNumber(mass('water'), locale), flour: plainNumber(mass('flour'), locale)}));
    }
    if (entries.length === 1 && rate !== null && rate > 0) {
        if (kinds[0] === 'flour') {
            const water = mass('flour') * rate / 100;
            return reply('hydratation-pain', {water}, `${plainNumber(water, locale, 1)} g`,
                fill(_('Water for {flour} g of flour at {rate} %'), {flour: plainNumber(mass('flour'), locale), rate: plainNumber(rate, locale)}));
        }
        const flour = mass('water') / (rate / 100);
        return reply('hydratation-pain', {flour}, `${plainNumber(flour, locale, 1)} g`,
            fill(_('Flour for {water} g of water at {rate} %'), {water: plainNumber(mass('water'), locale), rate: plainNumber(rate, locale)}));
    }
    return null;
}

// --- The area of a room, the paint, the tiles, the concrete, a slope -----------------------------

const TIMES_WORDS = set('x', '*', 'par', 'by', 'sur', 'et', 'and', 'times', 'fois');
const AREA_UNITS = set('m2', 'm²', 'metres-carres', 'sqm');
const METRES = set('m', 'metre', 'metres', 'meter', 'meters');
const ROOM_WORDS = set('piece', 'chambre', 'salon', 'cuisine', 'salle', 'bureau', 'sejour', 'garage', 'terrasse', 'room', 'bedroom', 'kitchen', 'living', 'bathroom',
    'office', 'surface', 'area', 'perimetre', 'perimeter', 'de', 'd\'', 'd’', 'une', 'un', 'la', 'le', 'of', 'a', 'the', 'bain', 'bains', 'sdb', 'et', 'and', 'dune',
    'metres', 'm', 'meters', 'metre', 'meter', 'carres', 'm2', 'm²', 'calcul', 'combien', 'quelle', 'quel', 'what', 'is', 'sa', 'its', 'mesure', 'mesurant', 'size');

// The two sides of a room: "4,2 m sur 3,5 m", "3 x 4", "5,5 par 4 m²".
function sides(words) {
    for (let at = 0; at + 2 < words.length; at++) {
        if (!isNum(words[at]))
            continue;
        let k = at + 1;
        if (METRES.has(words[k] ?? ''))
            k++;
        if (!TIMES_WORDS.has(words[k] ?? '') || !isNum(words[k + 1] ?? ''))
            continue;
        k += 2;
        let end = k;
        if (METRES.has(words[end] ?? '') || AREA_UNITS.has(words[end] ?? ''))
            end++;
        return {a: num(words[at]), b: num(words[k - 1]), from: at, to: end};
    }
    // Two lengths each with its metre unit, named or not: "longueur 4 m largeur 3 m", "4 m long 3 m large".
    const lengths = words.map((word, at) => ({word, at})).filter(({word}) => isNum(word));
    if (lengths.length === 2 && lengths.every(({at}) => METRES.has(words[at + 1] ?? ''))) {
        const [first, second] = lengths;
        return {a: num(first.word), b: num(second.word), from: Math.min(first.at, second.at), to: Math.max(first.at, second.at) + 2};
    }
    return null;
}

function room(words, ctx) {
    if (!hasAny(words, set('piece', 'chambre', 'salon', 'cuisine', 'salle', 'bureau', 'sejour', 'garage', 'terrasse', 'room', 'bedroom', 'kitchen', 'living', 'bathroom',
        'office', 'surface', 'area', 'perimetre', 'perimeter', 'sol', 'floor', 'cave', 'hall', 'entree', 'patio', 'm2', 'sqm', 'sq')))
        return null;
    const found = sides(words);
    if (!found || words.filter(isNum).length !== 2 || hasAny(words, set('peinture', 'paint', 'carrelage', 'carreau', 'carreaux', 'tile', 'tiles', 'beton', 'concrete')))
        return null;
    const used = new Set();
    for (let at = found.from; at < found.to; at++)
        used.add(at);
    if (!covers(words, used, withCommon(ROOM_WORDS)) || !(found.a > 0 && found.b > 0))
        return null;
    const {locale, _} = ctx;
    const area = found.a * found.b;
    const perimeter = 2 * (found.a + found.b);
    return reply('surface-piece', {m2: area, perimeter}, `${plainNumber(area, locale, 2)} m² · ${plainNumber(perimeter, locale, 2)} m`,
        fill(_('{a} m by {b} m'), {a: plainNumber(found.a, locale), b: plainNumber(found.b, locale)}));
}

// The surface in square metres written at words[at]: {value, used} ("40 m²", "40 m2", "40 m carres").
function areaAt(words, at) {
    if (!isNum(words[at] ?? ''))
        return null;
    if (AREA_UNITS.has(words[at + 1] ?? ''))
        return {value: num(words[at]), used: 2};
    if (METRES.has(words[at + 1] ?? '') && ['carres', 'carre', 'squared', 'square'].includes(words[at + 2] ?? ''))
        return {value: num(words[at]), used: 3};
    if (['sq', 'square'].includes(words[at + 1] ?? '') && METRES.has(words[at + 2] ?? ''))
        return {value: num(words[at]), used: 3};
    return null;
}

const PAINT_WORDS = set('peinture', 'paint', 'peindre', 'painting', 'litre', 'litres', 'liter', 'liters', 'l', 'couche', 'couches', 'coat', 'coats', 'mur', 'murs', 'wall', 'walls',
    'piece', 'room', 'surface', 'area', 'plafond', 'ceiling', 'rendement', 'yield', 'coverage', 'de', 'd\'', 'pour', 'for', 'un', 'une', 'a', 'the', 'of', 'needed', 'faut',
    'il', 'combien', 'how', 'much', 'quantite', 'need', 'needs', 'sur', 'on', 'avec', 'with', 'by', 'calcul', 'estimer', '/');
// "12 m²/L" (the slash is read as a word of its own): how many words a yield takes, or 0.
function yieldAt(words, at) {
    if (!AREA_UNITS.has(words[at + 1] ?? ''))
        return 0;
    if (words[at + 2] === '/' && ['l', 'litre', 'liter', 'lt'].includes(words[at + 3] ?? ''))
        return 4;
    return ['per', 'par'].includes(words[at + 2] ?? '') && ['l', 'litre', 'liter'].includes(words[at + 3] ?? '') ? 4 : 0;
}

function paint(words, ctx) {
    // The word paint, or coats / a yield with a wall: enough to say what is asked.
    if (!hasAny(words, set('peinture', 'paint', 'peindre', 'painting', 'couche', 'couches', 'coat', 'coats', 'rendement', 'coverage')))
        return null;
    const used = new Set();
    let surface = null;
    let coats = null;
    let yieldPerLitre = null;
    for (let at = 0; at < words.length; at++) {
        if (!isNum(words[at]) || used.has(at))
            continue;
        const area = areaAt(words, at);
        const per = yieldAt(words, at);
        if (per && yieldPerLitre === null) {
            yieldPerLitre = num(words[at]);
            for (let k = 0; k < per; k++)
                used.add(at + k);
        } else if (area && surface === null) {
            surface = area.value;
            for (let k = 0; k < area.used; k++)
                used.add(at + k);
        } else if (['rendement', 'coverage', 'yield'].includes(words[at - 1] ?? '') && yieldPerLitre === null) {
            // "rendement 12": a bare number after the word is a yield in m² per litre.
            yieldPerLitre = num(words[at]);
            used.add(at);
        } else if (['couche', 'couches', 'coat', 'coats'].includes(words[at + 1] ?? '') && coats === null) {
            coats = num(words[at]);
            used.add(at).add(at + 1);
        } else {
            return null;
        }
    }
    // "one coat", "deux couches", "single coat": a number spelled out.
    for (let at = 1; at < words.length; at++) {
        if (['couche', 'coat'].includes(words[at]) && words[at - 1] === 'single' && coats === null) {
            coats = 1;
            used.add(at).add(at - 1);
        }
        if (['couche', 'couches', 'coat', 'coats'].includes(words[at]) && !used.has(at) && valueOfWord(words[at - 1]) !== null && !isNum(words[at - 1]) && coats === null) {
            coats = valueOfWord(words[at - 1]);
            used.add(at).add(at - 1);
        }
    }
    if (surface === null || !covers(words, used, withCommon(PAINT_WORDS)))
        return null;
    coats ??= 2;
    yieldPerLitre ??= 10;
    if (!(surface > 0 && coats > 0 && coats <= 10 && yieldPerLitre > 0))
        return null;
    const liters = surface * coats / yieldPerLitre;
    const {locale, _} = ctx;
    return reply('peinture', {liters}, `${plainNumber(liters, locale, 2)} L`,
        fill(_('{surface} m², {coats} coats, {yield} m² per litre'), {surface: plainNumber(surface, locale), coats: plainNumber(coats, locale), yield: plainNumber(yieldPerLitre, locale)}));
}

const TILE_WORDS = set('faience', 'carrelage', 'carreau', 'carreaux', 'tile', 'tiles', 'tiling', 'de', 'd\'', 'pour', 'for', 'un', 'une', 'the', 'of', 'a', 'combien', 'how', 'many', 'with',
    'avec', 'cm', 'sans', 'chute', 'chutes', 'waste', 'no', 'without', 'marge', 'margin', 'surface', 'area', 'dalles', 'dalle', 'nombre', 'count', 'need', 'needed', 'faut', 'il',
    'sur', 'on', 'size', 'taille', 'format', 'of', 'x', 'par', 'by');

function tiles(words, ctx) {
    // "dalles" with a size in cm and no thickness is a tiling as well.
    if (!hasAny(words, set('carrelage', 'faience', 'carreau', 'carreaux', 'tile', 'tiles', 'tiling', 'dalles', 'dalle')) || hasAny(words, set('epaisseur', 'thickness', 'thick', 'beton', 'concrete', 'ep', 'slab')))
        return null;
    const used = new Set();
    let surface = null;
    let size = null;
    let waste = null;
    for (let at = 0; at < words.length; at++) {
        if (!isNum(words[at]) || used.has(at))
            continue;
        const area = areaAt(words, at);
        if (area && surface === null) {
            surface = area.value;
            for (let k = 0; k < area.used; k++)
                used.add(at + k);
        } else if (TIMES_WORDS.has(words[at + 1] ?? '') && !['et', 'and', 'sur'].includes(words[at + 1]) && isNum(words[at + 2] ?? '') && size === null) {
            size = [num(words[at]), num(words[at + 2])];
            used.add(at).add(at + 1).add(at + 2);
            if (words[at + 3] === 'cm')
                used.add(at + 3);
        } else if (words[at + 1] === '%' && waste === null) {
            waste = num(words[at]) / 100;
            used.add(at).add(at + 1);
        } else {
            return null;
        }
    }
    const noWaste = hasAny(words, set('sans', 'without', 'no')) && hasAny(words, set('chute', 'chutes', 'waste', 'marge', 'margin'));
    if (surface === null || size === null || !covers(words, used, withCommon(TILE_WORDS)))
        return null;
    waste ??= noWaste ? 0 : 0.1;
    if (!(surface > 0 && size[0] > 0 && size[1] > 0 && waste >= 0 && waste <= 1))
        return null;
    const count = Math.ceil(surface / (size[0] * size[1] / 10000) * (1 + waste) - 1e-9);
    const {locale, _} = ctx;
    return reply('carrelage', {tiles: count}, fill(_('{count} tiles'), {count: new Intl.NumberFormat(locale).format(count)}),
        fill(_('{surface} m², tiles of {a} × {b} cm, {waste} % waste'), {surface: plainNumber(surface, locale), a: plainNumber(size[0], locale), b: plainNumber(size[1], locale), waste: plainNumber(waste * 100, locale)}));
}

const CONCRETE_WORDS = set('beton', 'concrete', 'dalle', 'slab', 'volume', 'de', 'd\'', 'pour', 'for', 'une', 'un', 'a', 'the', 'of', 'epaisseur', 'thickness', 'thick', 'cm',
    'combien', 'how', 'much', 'need', 'faut', 'il', 'par', 'by', 'x', 'm', 'metres', 'metre', 'meters', 'meter', 'sur', 'poids', 'weight', 'masse', 'et', 'and', 'avec', 'with',
    'a', 'au', 'dimensions', 'size', 'terrasse', 'e', 'm3', 'kg', 'ep');

function concrete(words, ctx) {
    // Concrete, or a slab with a thickness: "dalle 4 x 3 m ep 10 cm".
    if (!hasAny(words, set('beton', 'concrete', 'dalle', 'slab', 'epaisseur', 'ep', 'thick', 'thickness', 'deep')))
        return null;
    const found = sides(words);
    if (!found)
        return null;
    const used = new Set();
    for (let at = found.from; at < found.to; at++)
        used.add(at);
    let thickness = null;
    for (let at = 0; at < words.length; at++) {
        if (isNum(words[at]) && !used.has(at) && words[at + 1] === 'cm' && thickness === null) {
            thickness = num(words[at]);
            used.add(at).add(at + 1);
        }
    }
    if (thickness === null || words.filter(isNum).length !== 3 || !covers(words, used, withCommon(CONCRETE_WORDS)) || !(found.a > 0 && found.b > 0 && thickness > 0))
        return null;
    const m3 = found.a * found.b * thickness / 100;
    const kg = m3 * 2400;
    const {locale, _} = ctx;
    return reply('beton', {m3, kg}, `${plainNumber(m3, locale, 3)} m³ · ${plainNumber(kg, locale, 0)} kg`,
        fill(_('{a} m × {b} m, {thickness} cm thick, 2,400 kg per m³'), {a: plainNumber(found.a, locale), b: plainNumber(found.b, locale), thickness: plainNumber(thickness, locale)}));
}

/**
 * Reads a sentence (words, see phrasing.js) as a calculation of the kitchen or the house, or null.
 *
 * @param {string[]} words
 * @param {object} ctx - {locale, _}
 */
export function evaluateKitchenHome(words, ctx) {
    return volume(words, ctx) ?? hydration(words, ctx) ?? paint(words, ctx) ?? tiles(words, ctx) ?? concrete(words, ctx) ?? room(words, ctx);
}
