// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Conversions between units of speed, area, pressure and energy asked in a sentence:
//   "90 km/h en m/s", "60 mph to km/h", "20 nœuds en km/h"
//   "2 hectares en m²", "1 acre en m²", "50 m2 to square feet"
//   "2,2 bar en psi", "1 atm in pascals"
//   "2000 kcal en kJ", "1 kWh in kcal", "combien de kcal dans 1 kWh"
// The whole sentence must be understood: a word that is not one of these conversions' leaves it to
// the search. Pure: the language is given.

import {answer, set, wordOf} from './answers.js';
import {onlyWords} from './phrase.js';
import {plainNumber, unitOf} from './quantity.js';

const KINDS = new Set(['speed', 'area', 'pressure', 'energy']);

// How a unit is written in an answer, by the name the unit table gives it.
const SYMBOLS = {
    'km/h': 'km/h', 'm/s': 'm/s', 'mi/h': 'mph', mph: 'mph', kn: 'kn', kmh: 'km/h', kph: 'km/h',
    mm2: 'mm²', cm2: 'cm²', m2: 'm²', km2: 'km²', ha: 'ha', are: 'a', acre: 'acre', ft2: 'ft²', mi2: 'mi²',
    bar: 'bar', psi: 'psi', hpa: 'hPa', pa: 'Pa', atm: 'atm',
    j: 'J', kj: 'kJ', cal: 'cal', kcal: 'kcal', wh: 'Wh', kwh: 'kWh',
};

const CONVERSION_WORDS = set('vers', 'en', 'to', 'in', 'combien', 'font', 'convertir', 'convert', 'que', 'vaut', 'equivalent', 'pression', 'pneus', 'surface',
    'vitesse', 'speed', 'tire', 'pressure', 'dans', 'inconnue', 'conversion', 'equivaut', 'equals', 'energie', 'energy', 'area', 'quelle', 'quel', 'what',
    'is', 'ca', 'fait', 'de', 'd', 'l', 'un', 'une', 'a', 'as', 'into', 'pour', 'for', 'terrain', 'jardin', 'garden', 'plot', 'tires', 'pneu', 'par',
    'per', 'heure', 'hour', 'miles', 'mile', 'squared', 'carre', 'carres');

// The unit a sentence converts to: a word ("psi", "hectares"), a speed ("km / h", "miles par heure").
function target(tokens, kind) {
    for (let i = 0; i < tokens.length; i++) {
        const word = wordOf(tokens[i]);
        if (!word)
            continue;
        const unit = unitOf(word);
        const per = tokens[i + 1]?.type === 'op' && tokens[i + 1].op === '/' ? wordOf(tokens[i + 2]) : null;
        const perUnit = per ? unitOf(per) : null;
        if (kind === 'speed' && unit?.kind === 'length' && perUnit?.kind === 'time' && perUnit.size <= 3600)
            return {size: unit.size / perUnit.size, symbol: SYMBOLS[`${unit.name}/${perUnit.name === 'h' ? 'h' : per}`] ?? `${unit.name}/${per}`, indices: [i, i + 1, i + 2]};
        if (kind === 'speed' && ['mile', 'miles'].includes(word) && ['par', 'per'].includes(wordOf(tokens[i + 1])) && ['heure', 'hour'].includes(wordOf(tokens[i + 2])))
            return {size: 1609.344 / 3600, symbol: 'mph', indices: [i, i + 1, i + 2]};
        if (unit?.kind === kind && !(kind === 'speed' && per))
            return {size: unit.size, symbol: SYMBOLS[unit.name] ?? unit.name, indices: [i]};
    }
    return null;
}

/**
 * Reads tokens (quantity.js) as a conversion of speed, area, pressure or energy, or null.
 *
 * @param {object[]} tokens
 * @param {object} ctx - {locale, _}
 */
export function evaluateConversions(tokens, ctx) {
    const sources = tokens.filter(token => token.type === 'qty' && KINDS.has(token.unit.kind));
    if (sources.length !== 1 || tokens.length > 10 || tokens.some(token => token.type === 'qty' && token !== sources[0]))
        return null;
    const [source] = sources;
    const destination = target(tokens, source.unit.kind);
    if (!destination)
        return null;
    const rest = tokens.filter((token, i) => token !== source && !destination.indices.includes(i));
    if (!onlyWords(rest.filter(token => token.type === 'word'), CONVERSION_WORDS) || rest.some(token => token.type !== 'word' && !(token.type === 'op' && ['=', '>'].includes(token.op))))
        return null;
    const value = source.v * source.unit.size / destination.size;
    if (!Number.isFinite(value))
        return null;
    const {locale} = ctx;
    const symbolOf = SYMBOLS[source.unit.name] ?? source.unit.name;
    return {...answer(source.unit.kind === 'speed' ? 'vitesse' : source.unit.kind === 'area' ? 'surface' : source.unit.kind === 'pressure' ? 'pression' : 'energie',
        {value, unit: destination.symbol}, `${plainNumber(value, locale, 6)} ${destination.symbol}`, `${plainNumber(source.v, locale, 6)} ${symbolOf}`), kind: 'calc'};
}

