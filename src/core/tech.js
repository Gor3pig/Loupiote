// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Electricity and hardware asked in a sentence, worked out here:
//   "2000 W pendant 3 h à 0,25 le kWh", "15 W toute l'année"   the energy of a device and what it costs
//   "12 V 2 A", "puissance 230 V 16 A"                         Ohm's law: two of volts, amps, ohms, watts give the others
//   "27 pouces 2560x1440", "32 pouces 4K"                      the pixels per inch of a screen
//   "raid 5 4 disques de 4 To"                                 the usable capacity of a RAID and the disks that may fail
//   "50 Wh à 10 W", "20000 mAh 3,7 V"                          the life of a battery, its energy
//   "180 °C en thermostat", "th 7"                             an oven's thermostat and its degrees
// The whole sentence must be understood: a word that is not one of these calculations' leaves it to
// the search. Pure: the language is given.

import {answer, fill, quantities, set, wordOf} from './answers.js';
import {formatDuration} from './durations.js';
import {hasWord, onlyWords, onlyWordsOr} from './phrase.js';
import {formatMoney, plainNumber} from './quantity.js';

const isNumber = token => token?.type === 'num';
const HOURS_IN_YEAR = 8760;

// --- Electricity -----------------------------------------------------------------------------

const POWER_WORDS = set('in', 'by', 'used', 'bulb', 'lamp', 'heater', 'ampoule', 'radiateur', 'tout', 'temps', 'allume', 'allumee', 'toujours', 'jour', 'pendant', 'un', 'an', 'par', 'sur', 'pendant', 'a', 'le', 'par', 'per', 'for', 'at', 'toute', 'all', 'year', 'annee', 'an', 'sur', 'over', 'jour', 'day', 'kwh', 'prix',
    'price', 'cout', 'coute', 'combien', 'consommation', 'energie', 'energy', 'cost', 'of', 'running', 'how', 'much', 'consume', 'consomme', 'consumes',
    'de', 'un', 'une', 'appareil', 'device', 'electrique', 'electricity', 'electricite', 'facture', 'bill', 'euros', 'tarif', 'rate', 'heure', 'heures',
    'mois', 'month', 'semaine', 'week', 'allume', 'on', 'tous', 'les', 'chaque', 'each', 'every', 'toujours', 'always', 'continuously', 'en', 'continu',
    'l', 'tourne', 'running', 'use', 'uses', 'utilise');
const YEAR_WORDS = set('annee', 'year', 'an');
const YEAR_CUES = set('toute', 'all', 'par', 'per', 'sur', 'over', 'for', 'chaque', 'every', 'each');

function electricity(tokens, ctx) {
    const powers = quantities(tokens, 'power');
    if (powers.length !== 1 || tokens.length > 16)
        return null;
    // Any other quantity (a volume, a speed...) is another calculation.
    if (tokens.some(token => token.type === 'qty' && !['power', 'time'].includes(token.unit.kind)) || tokens.some(token => ['pct', 'ratio', 'dims', 'date'].includes(token.type)))
        return null;
    const lasting = tokens.filter(token => token.type === 'dur' || token.type === 'qty' && token.unit.kind === 'time');
    const allYear = hasWord(tokens, YEAR_WORDS) && hasWord(tokens, YEAR_CUES);
    // "5 h par jour pendant 30 jours": hours a day, for some days.
    const daily = lasting.length === 2 && lasting[0].type === 'dur' && lasting[0].seconds <= 86400 && lasting[1].type === 'qty' && lasting[1].unit.size >= 86400 && hasWord(tokens, set('par', 'per'));
    if (!daily && lasting.length + (allYear ? 1 : 0) !== 1)
        return null;
    const power = powers[0].token.v * powers[0].token.unit.size;
    const hours = daily ? lasting[0].seconds / 3600 * lasting[1].v * lasting[1].unit.size / 86400 : allYear ? HOURS_IN_YEAR : (lasting[0].type === 'dur' ? lasting[0].seconds : lasting[0].v * lasting[0].unit.size) / 3600;
    // The price of a kilowatt-hour: the only number left.
    const left = tokens.filter(token => isNumber(token));
    if (left.length > 1 || !(power > 0 && hours > 0))
        return null;
    // Words that belong to the device (up to two), the others must be known.
    const unknown = tokens.filter(token => token.type === 'word' && !POWER_WORDS.has(token.w) && onlyWords([token], set()) === false);
    if (unknown.length > 3 || unknown.some(token => !/^\p{L}/u.test(token.w)) || hours > 1e6)
        return null;
    const kwh = power * hours / 1000;
    const {locale, _} = ctx;
    const sign = tokens.some(token => token.type === 'cur') ? '€' : '';
    const fields = left.length === 1 ? {kwh, cost: kwh * left[0].v} : {kwh};
    const result = left.length === 1 ? `${plainNumber(kwh, locale, 3)} kWh · ${formatMoney(kwh * left[0].v, locale, sign || '€')}` : `${plainNumber(kwh, locale, 3)} kWh`;
    return answer('electricite', fields, result, fill(_('{power} W for {hours} h'), {power: plainNumber(power, locale), hours: plainNumber(hours, locale)}));
}

// --- Ohm's law -------------------------------------------------------------------------------

const OHM_WORDS = set('r', 'i', 'u', 'v', 'p', 'aux', 'bornes', 'resistor', 'resistance', 'amps', 'volts', 'ohms', 'watts', 'voltage', 'current', 'at', 'avec', 'resistance', 'tension', 'intensite', 'courant', 'dans', 'through', 'sur', 'across', 'd', 'un', 'une', 'appareil', 'intensite', 'tension', 'power', 'current', 'loi', 'ohm\'', 'ohm', 's', 'puissance', 'intensite', 'resistance', 'tension', 'courant', 'current', 'voltage', 'power', 'law',
    'pour', 'en', 'at', 'de', 'calcul', 'calculer', 'watts', 'amperes', 'volts', 'ohms', 'for', 'and', 'et', 'with', 'avec', 'sous', 'under', 'a',
    'combien', 'how', 'much', 'quelle', 'quel', 'quelles', 'what', 'electrique', 'electrical', 'circuit', 'appareil', 'device');

function ohm(tokens, ctx) {
    if (tokens.length > 10)
        return null;
    // "2 A": the ampere is a letter, which is "à" once the accent is gone: it counts when another unit of electricity is there.
    const electric = tokens.some(token => token.type === 'qty' && ['voltage', 'resistance', 'power'].includes(token.unit.kind));
    const items = [];
    let rest = [];
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        const glued = electric && wordOf(token) && /^(\d+(?:[.,]\d+)?)a$/.exec(token.w);
        if (glued) {
            items.push({kind: 'current', v: Number(glued[1].replace(',', '.'))});
        } else if (electric && isNumber(token) && wordOf(tokens[i + 1]) === 'a' && !isNumber(tokens[i + 2])) {
            items.push({kind: 'current', v: token.v});
            i++;
        } else if (token.type === 'qty' && ['voltage', 'current', 'resistance', 'power'].includes(token.unit.kind)) {
            items.push({kind: token.unit.kind, v: token.v * token.unit.size});
        } else {
            rest.push(token);
        }
    }
    rest = rest.filter(token => token.type !== 'cur' && !(token.type === 'op' && token.op === '='));
    if (items.length !== 2 || items[0].kind === items[1].kind || !onlyWords(rest, OHM_WORDS) || rest.some(token => token.type !== 'word') || items.some(item => !(item.v > 0)))
        return null;
    const known = Object.fromEntries(items.map(item => [item.kind, item.v]));
    let {voltage: volts, current: amps, resistance: ohms, power: watts} = known;
    if (volts !== undefined && amps !== undefined) {
        ohms = volts / amps;
        watts = volts * amps;
    } else if (volts !== undefined && ohms !== undefined) {
        amps = volts / ohms;
        watts = volts * volts / ohms;
    } else if (amps !== undefined && ohms !== undefined) {
        volts = amps * ohms;
        watts = amps * amps * ohms;
    } else if (watts !== undefined && volts !== undefined) {
        amps = watts / volts;
        ohms = volts * volts / watts;
    } else if (watts !== undefined && amps !== undefined) {
        volts = watts / amps;
        ohms = watts / (amps * amps);
    } else {
        volts = Math.sqrt(watts * ohms);
        amps = Math.sqrt(watts / ohms);
    }
    const {locale} = ctx;
    const n = value => plainNumber(value, locale, 4);
    return answer('ohm', {volts, amps, ohms, watts}, `${n(volts)} V · ${n(amps)} A · ${n(ohms)} Ω · ${n(watts)} W`,
        items.map(item => `${n(item.v)} ${{voltage: 'V', current: 'A', resistance: 'Ω', power: 'W'}[item.kind]}`).join(' · '));
}

// --- Pixels per inch -------------------------------------------------------------------------

const SCREEN_WORDS = set('densite', 'density', 'ppp', 'ppi', 'dpi', 'pixels', 'pixel', 'par', 'pouce', 'densite', 'ecran', 'resolution', 'screen', 'density', 'of', 'a', 'de',
    'un', 'display', 'monitor', 'inch', 'inches', 'per', 'full', 'hd', 'fhd', 'qhd', 'wqhd', 'uhd', 'calculer', 'calcul', 'combien', 'how', 'many',
    'sharpness', 'nettete', 'dalle', 'panel', 'laptop', 'portable', 'telephone', 'phone', 'moniteur', 'et', 'and', 'en', 'in', 'with');
const RESOLUTIONS = {hd: [1280, 720], fhd: [1920, 1080], '1080p': [1920, 1080], '720p': [1280, 720], '1440p': [2560, 1440], '2160p': [3840, 2160], qhd: [2560, 1440], wqhd: [2560, 1440], uhd: [3840, 2160]};

function screenDensity(tokens, ctx) {
    const inches = quantities(tokens, 'inch');
    if (inches.length !== 1 || tokens.length > 12 || tokens.some(token => token.type === 'qty' && token.unit.kind !== 'inch'))
        return null;
    const all = tokens.filter(token => token.type === 'dims');
    if (all.length > 1 || tokens.filter(token => token.type === 'num' && token.k).length > 1)
        return null;
    let dims = all[0];
    let size = dims ? [dims.a, dims.b] : null;
    const rest = [];
    for (const [i, token] of tokens.entries()) {
        if (token.type === 'dims' || token.type === 'qty')
            continue;
        const word = wordOf(token);
        if (!size && token.type === 'num' && token.k && token.raw === 4)
            size = [3840, 2160];
        else if (!size && token.type === 'num' && token.k && token.raw === 8)
            size = [7680, 4320];
        else if (!size && word === 'hd' && wordOf(tokens[i - 1]) === 'full')
            size = [1920, 1080];
        else if (!size && word && Object.hasOwn(RESOLUTIONS, word))
            size = RESOLUTIONS[word];
        else if (!(token.type === 'num' && token.k))
            rest.push(token);
    }
    dims = size;
    const cued = rest.some(token => ['ppi', 'ppp', 'dpi', 'densite', 'density', 'pixels'].includes(token.w));
    if (!dims || !onlyWordsOr(rest, SCREEN_WORDS, cued ? 2 : 0) || rest.some(token => token.type !== 'word') || !(dims[0] > 0 && dims[1] > 0))
        return null;
    const diagonal = inches[0].token.v;
    if (!(diagonal > 0))
        return null;
    const ppi = Math.hypot(dims[0], dims[1]) / diagonal;
    const {locale, _} = ctx;
    return answer('densite-ecran', {ppi}, fill(_('{ppi} ppi'), {ppi: plainNumber(ppi, locale)}),
        fill(_('{inches} inches, {width} × {height}'), {inches: plainNumber(diagonal, locale), width: plainNumber(dims[0], locale, 0), height: plainNumber(dims[1], locale, 0)}));
}

// --- RAID ------------------------------------------------------------------------------------

const RAID_WORDS = set('each', 'chacun', 'baies', 'bays', 'slots', 'nas', 'baie', 'raid', 'capacite', 'utile', 'usable', 'avec', 'with', 'disques', 'disks', 'drives', 'disk', 'disque', 'drive', 'de', 'of',
    'capacity', 'effective', 'effectifs', 'x', 'combien', 'how', 'much', 'space', 'espace', 'total', 'pour', 'for', 'on', 'sur', 'tolerance',
    'panne', 'failure', 'failures', 'tolerance', 'lecteurs', 'ssd', 'hdd', 'nas');

function raid(tokens, ctx) {
    if (tokens.length > 12)
        return null;
    // The level: "raid 5", "raid5", "RAID 10".
    let level = null;
    const used = new Set();
    tokens.forEach((token, i) => {
        const glued = wordOf(token) && /^raid(0|1|5|6|10)$/.exec(token.w);
        if (glued) {
            level = Number(glued[1]);
            used.add(i);
        } else if (wordOf(token) === 'raid' && isNumber(tokens[i + 1]) && [0, 1, 5, 6, 10].includes(tokens[i + 1].v)) {
            level = tokens[i + 1].v;
            used.add(i + 1);
        }
    });
    if (level === null)
        return null;
    // The disks: "4 x 2 To", "8x12 To", "4 disques de 4 To".
    let count = null;
    let sizeTb = null;
    const unitBits = word => ({tbyte: 8e12, gbyte: 8e9, mbyte: 8e6}[word] ?? null);
    tokens.forEach((token, i) => {
        if (token.type === 'dims' && unitBits(wordOf(tokens[i + 1]))) {
            count = token.a;
            sizeTb = token.b * unitBits(tokens[i + 1].w) / 8e12;
            used.add(i);
            used.add(i + 1);
        } else if (token.type === 'qty' && ['byte', 'bit'].includes(token.unit.kind)) {
            // (Two sizes are one too many.)
            sizeTb = sizeTb === null ? token.v * token.unit.size / 8e12 : NaN;
            used.add(i);
        }
    });
    // A number of disks in a word: "raid 10 six 4 TB drives".
    const NUMBER_WORDS = {un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, two: 2, three: 3, four: 4, five: 5, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12};
    if (count === null) {
        const word = tokens.findIndex((token, i) => !used.has(i) && Object.hasOwn(NUMBER_WORDS, wordOf(token) ?? '') && ['disques', 'disks', 'drives', 'disk', 'disque', 'drive'].includes(wordOf(tokens[i + 1]) ?? wordOf(tokens[i + 2])));
        if (word >= 0) {
            count = NUMBER_WORDS[tokens[word].w];
            used.add(word);
        }
    }
    if (count === null) {
        const at = tokens.findIndex((token, i) => isNumber(token) && !used.has(i) && ['disques', 'disks', 'drives', 'disk', 'disque', 'drive', 'lecteurs', 'baies', 'bays', 'slots'].includes(wordOf(tokens[i + 1])));
        if (at >= 0) {
            count = tokens[at].v;
            used.add(at);
        }
    }
    const rest = tokens.filter((token, i) => !used.has(i) && !(token.type === 'dims'));
    if (count === null || sizeTb === null || !Number.isInteger(count) || !(sizeTb > 0) || !onlyWords(rest, RAID_WORDS) || rest.some(token => token.type !== 'word' || token.w === 'raid' && false))
        return null;
    let usable;
    let failures;
    if (level === 0 && count >= 2) {
        [usable, failures] = [count * sizeTb, 0];
    } else if (level === 1 && count >= 2) {
        [usable, failures] = [sizeTb, count - 1];
    } else if (level === 5 && count >= 3) {
        [usable, failures] = [(count - 1) * sizeTb, 1];
    } else if (level === 6 && count >= 4) {
        [usable, failures] = [(count - 2) * sizeTb, 2];
    } else if (level === 10 && count >= 4 && count % 2 === 0) {
        [usable, failures] = [count / 2 * sizeTb, 1];
    } else {
        return null;
    }
    const {locale, _} = ctx;
    return answer('raid', {usable_tb: usable, failures}, fill(_('{capacity} TB usable'), {capacity: plainNumber(usable, locale, 3)}),
        fill(_('RAID {level}, {count} disks of {size} TB · failures tolerated: {failures}'), {level, count, size: plainNumber(sizeTb, locale, 3), failures}));
}

// --- Batteries -------------------------------------------------------------------------------

const BATTERY_WORDS = set('to', 'conso', 'load', 'runtime', 'battery', 'watt', 'heures', 'watts', 'wh', 'hours', 'combien', 'heures', 'avec', 'appareil', 'device', 'un', 'une', 'hours', 'd', 'combien', 'autonomie', 'batterie', 'battery', 'life', 'runtime', 'a', 'pour', 'at', 'for', 'en', 'in', 'wh', 'combien', 'de', 'temps', 'consommation',
    'how', 'long', 'will', 'last', 'lasts', 'energie', 'energy', 'capacite', 'capacity', 'tient', 'dure', 'duree', 'the', 'my', 'ma', 'mon', 'powerbank', 'pack',
    'smartphone', 'telephone', 'phone', 'laptop', 'portable', 'draws', 'consomme', 'sous', 'under', 'cell', 'cellule', 'tension', 'voltage');

function battery(tokens, ctx) {
    if (tokens.length > 16)
        return null;
    const charge = quantities(tokens, 'charge');
    const volts = quantities(tokens, 'voltage');
    const energy = quantities(tokens, 'energy');
    const power = quantities(tokens, 'power');
    const words = tokens.filter(token => token.type === 'word');
    if (tokens.some(token => token.type === 'qty' && !['charge', 'voltage', 'energy', 'power'].includes(token.unit.kind)) || !onlyWordsOr(words, BATTERY_WORDS, energy.length === 1 && power.length === 1 ? 3 : 0) ||
        tokens.some(token => !['word', 'qty', 'cur', 'num'].includes(token.type) && token.type !== 'op'))
        return null;
    const {locale, _} = ctx;
    // The energy: charge times voltage ("20000 mAh 3,7 V" is 74 Wh).
    if (charge.length === 1 && volts.length === 1 && energy.length === 0 && power.length === 0) {
        const wh = charge[0].token.v * charge[0].token.unit.size / 3600 * volts[0].token.v;
        return answer('batterie', {wh}, `${plainNumber(wh, locale, 3)} Wh`, fill(_('{charge} at {volts} V'), {charge: `${plainNumber(charge[0].token.v, locale)} ${charge[0].token.unit.name === 'mah' ? 'mAh' : 'Ah'}`, volts: plainNumber(volts[0].token.v, locale)}));
    }
    // The life: energy over power.
    if (energy.length === 1 && power.length === 1 && charge.length === 0 && volts.length === 0) {
        const wh = energy[0].token.v * energy[0].token.unit.size / 3600;
        const watts = power[0].token.v * power[0].token.unit.size;
        if (!(watts > 0))
            return null;
        const hours = wh / watts;
        return answer('batterie', {hours}, formatDuration(hours * 60, locale), fill(_('{energy} Wh at {power} W'), {energy: plainNumber(wh, locale, 3), power: plainNumber(watts, locale)}));
    }
    return null;
}

// --- The thermostat of an oven ---------------------------------------------------------------

const OVEN_WORDS = set('thermostat', 'th', 'four', 'oven', 'degres', 'degre', 'en', 'degrees', 'to', 'in', 'celsius', 'c', 'gas', 'mark', 'temperature',
    'cuisson', 'de', 'la', 'au', 'a', 'convertir', 'convert', 'conversion', 'equivalent', 'equivalence', 'correspond', 'vaut', 'quel', 'quelle', 'what',
    'is', 'cook', 'cooking', 'pour', 'for', 'at', 'tourne', 'chaleur', 'reglage', 'setting', 'setting');

function thermostat(tokens, ctx) {
    if (tokens.length > 8)
        return null;
    // "th6", "thermostat6" are one word to the cutting.
    const split = tokens.flatMap((token, at) => {
        // "thermostat 8 celsius": the mark, and °C as what is asked.
        if (token.type === 'qty' && token.unit.kind === 'temperature' && ['th', 'thermostat'].includes(wordOf(tokens[at - 1]) ?? ''))
            return [{type: 'num', v: token.v}, {type: 'word', w: 'celsius'}];
        const glued = wordOf(token) && /^(th|thermostat)(\d{1,2})$/.exec(token.w);
        // "6/7": between two marks, as one number.
        const between = wordOf(token) && /^(\d{1,2})\/(\d{1,2})$/.exec(token.w);
        if (between)
            return [{type: 'num', v: (Number(between[1]) + Number(between[2])) / 2}];
        return glued ? [{type: 'word', w: glued[1]}, {type: 'num', v: Number(glued[2])}] : [token];
    });
    const temperatures = split.filter((token, i) => token.type === 'qty' && token.unit.kind === 'temperature' || isNumber(token) && wordOf(split[i + 1]) === 'c');
    const marks = split.map((token, i) => (['th', 'thermostat'].includes(wordOf(token)) && isNumber(split[i + 1]) ? i + 1 : -1)).filter(i => i >= 0);
    const {locale, _} = ctx;
    const rest = split.filter(token => token.type === 'word' || token.type === 'op');
    if (temperatures.length === 1 && marks.length === 0 && hasWord(split, set('thermostat', 'th', 'gas', 'four', 'oven'))) {
        if (!onlyWords(rest, new Set([...OVEN_WORDS]))|| split.some(token => token.type === 'num' && !temperatures.includes(token)))
            return null;
        const celsius = temperatures[0].v;
        const th = celsius / 30;
        if (!(celsius > 0))
            return null;
        return answer('thermostat', {thermostat: th}, fill(_('thermostat {th}'), {th: plainNumber(th, locale, 2)}), `${plainNumber(celsius, locale)} °C`);
    }
    if (marks.length === 1 && temperatures.length === 0) {
        const at = marks[0];
        let th = split[at].v;
        let used = 1;
        // "6/7": between two marks.
        if (split[at + 1]?.type === 'op' && split[at + 1].op === '/' && isNumber(split[at + 2])) {
            th = (th + split[at + 2].v) / 2;
            used = 3;
        }
        const others = split.filter((token, i) => !(i >= at - 1 && i < at + used));
        if (!onlyWords(others.filter(token => token.type === 'word'), OVEN_WORDS) || others.some(token => token.type !== 'word') || !(th > 0 && th <= 15))
            return null;
        return answer('thermostat', {celsius: th * 30}, `${plainNumber(th * 30, locale)} °C`, fill(_('thermostat {th}'), {th: plainNumber(th, locale, 2)}));
    }
    return null;
}

/**
 * Reads tokens (quantity.js) as one of the calculations on electricity and hardware, or null.
 *
 * @param {object[]} tokens
 * @param {object} ctx - {locale, _}
 */
export function evaluateTech(tokens, ctx) {
    return thermostat(tokens, ctx) ?? raid(tokens, ctx) ?? battery(tokens, ctx) ?? screenDensity(tokens, ctx) ?? ohm(tokens, ctx) ?? electricity(tokens, ctx);
}
