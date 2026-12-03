// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Trips, transfers and fuel asked in a sentence, worked out here:
//   "4 Go à 100 Mb/s", "1 To en 2 h"               the time of a transfer, or the rate it needs
//   "10 Mb/s pendant un mois", "2 To par mois"     the data of a rate over a while, or the rate of data per month
//   "120 km à 90 km/h", "250 km en 2h30"           the time, the speed or the distance of a trip
//   "10 km en 52 min", "semi à 5:30"               a pace, or the time of a race at a pace
//   "450 km à 6,5 L/100 à 1,85 le litre"           the fuel of a trip and what it costs
// The whole sentence must be understood: a word that is not one of these calculations' leaves it to
// the search. Pure: the language is given.

import {answer, fill, formatBytes, formatRate, formatSeconds, quantities, set, wordOf} from './answers.js';
import {hasWord, onlyWords, onlyWordsOr} from './phrase.js';
import {formatMoney, plainNumber, rateTarget, unitOf} from './quantity.js';

const isNumber = token => token?.type === 'num';
// A length of time, in seconds: a duration ("2h30") or a quantity of time ("3 jours").
const secondsOf = token => (token.type === 'dur' ? token.seconds : token.type === 'qty' && token.unit.kind === 'time' ? token.v * token.unit.size : null);
const times = tokens => tokens.filter(token => secondsOf(token) !== null);

// --- Transfers and data ----------------------------------------------------------------------

const TRANSFER_WORDS = set('over', 'what', 'rate', 'copy', 'cle', 'usb', 'disque', 'sur', 'une', 'clef', 'vers', 'transferes', 'transferee', 'transferred', 'transfere', 'throughput', 'vitesse', 'debit', 'mbit', 'mbyte', 'gbit', 'gbyte', 'kbit', 'kbyte', 'tbit', 'tbyte', 's', 'envoi', 'fichier', 'de', 'en', 'speed', 'connexion', 'une', 'un', 'prend', 'ca', 'bandwidth', 'debit', 'avec', 'a', 'faut', 'il', 'pour', 'long', 'combien', 'temps', 'temps', 'pour', 'combien', 'de', 'telecharger', 'copier', 'envoyer', 'debit', 'transfert', 'download', 'transfer', 'time',
    'how', 'long', 'to', 'speed', 'needed', 'for', 'quel', 'upload', 'a', 'en', 'at', 'in', 'uploader', 'charger', 'mettre', 'sauvegarder',
    'sauvegarde', 'backup', 'telechargement', 'necessaire', 'il', 'faut', 'take', 'takes', 'will', 'it', 'moyen', 'bitrate', 'vitesse', 'requise',
    'minimum', 'copy', 'send', 'sending', 'copying', 'downloading', 'uploading', 'duree', 'needs', 'need', 'required', 'envoi', 'copie', 'sur', 'avec',
    'with', 'on', 'over', 'transferer', 'transferrer', 'telecharge', 'charge', 'televerser', 'televersement');

// How a data size is written back: the internal names ("gbyte") are not what anybody types.
const DATA_SYMBOLS = {kbit: 'kb', mbit: 'Mb', gbit: 'Gb', tbit: 'Tb', byte: 'B', bytes: 'B', kbyte: 'kB', mbyte: 'MB', gbyte: 'GB', tbyte: 'TB'};
const dataSymbol = (unit, locale) => {
    const symbol = DATA_SYMBOLS[unit.name] ?? unit.name;
    return locale.startsWith('fr') && unit.kind === 'byte' ? symbol.replace('B', 'o') : symbol;
};

function transfer(tokens, ctx) {
    const sizes = tokens.filter(token => token.type === 'qty' && ['bit', 'byte'].includes(token.unit.kind));
    const rates = tokens.filter(token => token.type === 'qty' && token.unit.kind === 'rate');
    const durations = times(tokens);
    if (sizes.length !== 1 || !onlyWordsOr(tokens, TRANSFER_WORDS, 2) || tokens.length > 14)
        return null;
    const bits = sizes[0].v * sizes[0].unit.size;
    const {locale, _} = ctx;
    const said = `${plainNumber(sizes[0].v, locale)} ${dataSymbol(sizes[0].unit, locale)}`;
    if (rates.length === 1 && durations.length === 0) {
        const perSecond = rates[0].v * rates[0].unit.size;
        if (!(perSecond > 0))
            return null;
        const seconds = bits / perSecond;
        return answer('transfert', {seconds}, formatSeconds(seconds, locale), fill(_('{size} at {rate}'), {size: said, rate: formatRate(perSecond, locale)}));
    }
    if (rates.length === 0 && durations.length === 1 && !hasWord(tokens, set('par', 'per'))) {
        const seconds = secondsOf(durations[0]);
        if (!(seconds > 0))
            return null;
        return answer('transfert', {bits_per_second: bits / seconds}, formatRate(bits / seconds, locale), fill(_('{size} in {time}'), {size: said, time: formatSeconds(seconds, locale)}));
    }
    return null;
}

const DATA_WORDS = set('total', 'size', 'non-stop', 'nonstop', 'continu', 'octets', 'octet', 'bytes', 'necessaire', 'required', 'needed', 'requis', 'requise', 'debit', 'bitrate', 'nombre', 'il', 'faut', 'go', 'gb', 'mo', 'to', 'consommees', 'consomme', 'used', 'use', 'user', 'donnees', 'data', 'combien', 'de', 'en', 'at', 'for', 'pendant', 'sur', 'for', 'during', 'over', 'donnees', 'data', 'volume', 'combien', 'ca', 'fait', 'flux', 'stream', 'consomme',
    'consume', 'debit', 'moyen', 'quel', 'par', 'per', 'a', 'en', 'in', 'moyenne', 'average', 'bitrate', 'mbps', 'pour', 'de', 'transferees',
    'transferred', 'telecharges', 'downloaded', 'en', 'chaque', 'every', 'each', 'rate', 'bandwidth', 'bande', 'passante', 'consommation', 'usage',
    'trafic', 'traffic', 'mois', 'month', 'jour', 'day', 'semaine', 'week', 'heure', 'hour', 'an', 'year', 'annee', 'seconde', 'second', 'minute', 'at',
    'kbit', 'mbit', 'gbit', 'tbit', 'kbyte', 'mbyte', 'gbyte', 'tbyte', 'telechargees', 'quelle', 'faut', 'transfert', 'transferer', 'transfer',
    'copier', 'envoyer', 'sauvegarder', 'avec', 'with');

// What data is counted per: "par mois", "per day", "a month" (a quantity of one unit of time).
function periodOf(tokens) {
    for (let i = 0; i < tokens.length; i++) {
        if (['par', 'per', 'chaque', 'every', 'each'].includes(wordOf(tokens[i])) && wordOf(tokens[i + 1])) {
            const unit = unitOf(tokens[i + 1].w);
            if (unit?.kind === 'time')
                return {seconds: unit.size, index: i};
        }
        if (tokens[i].type === 'qty' && tokens[i].unit.kind === 'time' && tokens[i].v === 1 && i > 0 && tokens[i - 1].type === 'qty' &&
            ['bit', 'byte'].includes(tokens[i - 1].unit.kind))
            return {seconds: tokens[i].unit.size, index: i};
    }
    return null;
}

function dataVolume(tokens, ctx) {
    const sizes = tokens.filter(token => token.type === 'qty' && ['bit', 'byte'].includes(token.unit.kind));
    const rates = tokens.filter(token => token.type === 'qty' && token.unit.kind === 'rate');
    const {locale, _} = ctx;
    if (!onlyWordsOr(tokens, DATA_WORDS, 2) || tokens.length > 14)
        return null;
    // A rate over a while: "10 Mb/s pendant un mois".
    if (rates.length === 1 && sizes.length === 0) {
        const lasting = times(tokens);
        if (lasting.length !== 1)
            return null;
        const seconds = secondsOf(lasting[0]);
        const bytes = rates[0].v * rates[0].unit.size * seconds / 8;
        const symbols = {B: _('B'), kB: _('kB'), MB: _('MB'), GB: _('GB'), TB: _('TB')};
        return answer('volume-donnees', {bytes}, formatBytes(bytes, locale, symbols),
            fill(_('{rate} for {time}'), {rate: formatRate(rates[0].v * rates[0].unit.size, locale), time: formatSeconds(seconds, locale)}));
    }
    // Data per period: "2 To par mois en Mb/s".
    const period = periodOf(tokens);
    if (sizes.length === 1 && rates.length === 0 && period) {
        const perSecond = sizes[0].v * sizes[0].unit.size / period.seconds;
        const target = rateTarget(tokens);
        const shown = target ? `${plainNumber(perSecond / target.size, locale)} ${unitOf(tokens[target.index].w).name === 'mbyte' ? 'MB/s' : 'Mb/s'}` : formatRate(perSecond, locale);
        return answer('volume-donnees', {bits_per_second: perSecond}, shown, fill(_('{size} per period'), {size: `${plainNumber(sizes[0].v, locale)} ${dataSymbol(sizes[0].unit, locale)}`}));
    }
    return null;
}

// --- Trips and paces -------------------------------------------------------------------------

const TRIP_WORDS = set('couru', 'ran', 'after', 'durée', 'duree', 'aller', 'retour', 'qui', 'consomme', 'voiture', 'parcourus', 'parcourue', 'je', 'roule', 'vitesse', 'moyenne', 'combien', 'de', 'dure', 'last', 'lasts', 'takes', 'sur', 'kilo', 'parcourue', 'parcouru', 'faire', 'time', 'quelle', 'vitesse', 'pour', 'travel', 'temps', 'de', 'trajet', 'a', 'en', 'pour', 'combien', 'vitesse', 'moyenne', 'distance', 'pendant', 'ca', 'fait', 'km', 'minutes',
    'how', 'long', 'is', 'at', 'in', 'for', 'average', 'speed', 'travel', 'drive', 'trip', 'duration', 'il', 'faut', 'mettre', 'roule', 'rouler',
    'route', 'arrive', 'arriver', 'take', 'takes', 'will', 'it', 'duree', 'moyen', 'far', 'loin', 'parcourt', 'parcours', 'parcourir', 'travelled',
    'traveled', 'miles', 'kilometres', 'kilometers', 'mph', 'voiture', 'car', 'velo', 'bike', 'marche', 'walk', 'walking', 'riding', 'driving',
    'what', 'my', 'ma', 'mon', 'quelle', 'quel', 'cover', 'covers', 'go', 'goes', 'train', 'avion', 'plane', 'bus', 'to', 'get', 'there', 'la', 'bas');
const PACE_CUES = set('couru', 'courir', 'ran', 'jai', 'final', 'finale', 'temps', 'allure', 'pace', 'running', 'course', 'courir', 'run', 'footing', 'jogging', 'cours');

const KM = 1000;
const MILE = 1609.344;

function trip(tokens, ctx) {
    const distances = tokens.filter(token => token.type === 'qty' && token.unit.kind === 'length' && token.unit.size >= 1);
    const speeds = tokens.filter(token => token.type === 'qty' && token.unit.kind === 'speed');
    const durations = times(tokens).filter(token => secondsOf(token) < 86400 * 2);
    const allowed = new Set([...TRIP_WORDS, ...PACE_CUES]);
    // A pace ("6 min/km") is not a trip.
    if (tokens.some(token => token.type === 'op') || !onlyWordsOr(tokens, allowed, distances.length === 1 && speeds.length === 1 ? 2 : 0) || tokens.some(token => token.type === 'qty' && ['volume', 'mass', 'bit', 'byte', 'power', 'voltage'].includes(token.unit.kind)) || tokens.length > 12)
        return null;
    const imperial = [...distances, ...speeds].some(token => token.unit.size === MILE || Math.abs(token.unit.size - MILE / 3600) < 1e-9);
    const {locale, _} = ctx;
    const dist = (meters, own = imperial) => `${plainNumber(meters / (own ? MILE : KM), locale)} ${own ? 'mi' : 'km'}`;
    const speed = (perSecond, own = imperial) => `${plainNumber(perSecond * 3600 / (own ? MILE : KM), locale)} ${own ? 'mph' : 'km/h'}`;
    let meters;
    let perSecond;
    let seconds;
    if (distances.length === 1 && speeds.length === 1 && durations.length === 0) {
        meters = distances[0].v * distances[0].unit.size;
        perSecond = speeds[0].v * speeds[0].unit.size;
        seconds = meters / perSecond;
    } else if (distances.length === 1 && durations.length === 1 && speeds.length === 0) {
        meters = distances[0].v * distances[0].unit.size;
        seconds = secondsOf(durations[0]);
        perSecond = meters / seconds;
    } else if (speeds.length === 1 && durations.length === 1 && distances.length === 0) {
        perSecond = speeds[0].v * speeds[0].unit.size;
        seconds = secondsOf(durations[0]);
        meters = perSecond * seconds;
    } else {
        return null;
    }
    if (!(meters > 0 && seconds > 0 && perSecond > 0 && Number.isFinite(seconds) && Number.isFinite(meters / seconds)))
        return null;
    const fields = {km: meters / KM, kmh: perSecond * 3.6, minutes: seconds / 60};
    const detail = fill(_('{distance} at {speed} · {time}'), {distance: dist(meters), speed: speed(perSecond), time: formatSeconds(seconds, locale)});
    // A distance and a time are a speed, and also a pace (10 km in 52 min): both are said.
    const secondsPerKm = seconds / (meters / KM);
    const pace = {calc: 'allure', seconds_per_km: secondsPerKm, kmh: perSecond * 3.6};
    const asked = hasWord(tokens, PACE_CUES);
    if (distances.length === 1 && durations.length === 1) {
        const paceFirst = asked || meters <= 50 * KM && secondsPerKm >= 150 && secondsPerKm <= 720 && !hasWord(tokens, set('moyenne', 'average', 'vitesse', 'speed', 'voiture', 'car', 'route'));
        const paceText = `${formatSeconds(secondsPerKm, locale)}/km`;
        if (paceFirst) {
            return {...answer('allure', {seconds_per_km: secondsPerKm, kmh: perSecond * 3.6}, paceText, fill(_('{distance} in {time} · {speed}'), {distance: dist(meters, false), time: formatSeconds(seconds, locale), speed: speed(perSecond, false)})),
                also: [{calc: 'trajet', ...fields}]};
        }
        return {...answer('trajet', fields, speed(perSecond), `${detail} · ${paceText}`), also: [pace]};
    }
    const result = distances.length === 1 ? formatSeconds(seconds, locale) : durations.length === 1 ? dist(meters) : '';
    return answer('trajet', fields, result, detail);
}

// A pace: "5:30" (minutes and seconds per km), "6'15", "4min45", or a duration.
function paceOf(tokens, index) {
    const token = tokens[index];
    if (token?.type === 'ratio' && token.b < 60)
        return token.a * 60 + token.b;
    if (token?.type === 'word') {
        const match = /^(\d+)'(\d{1,2})$/.exec(token.w);
        if (match && Number(match[2]) < 60)
            return Number(match[1]) * 60 + Number(match[2]);
    }
    return token?.type === 'dur' ? token.seconds : null;
}

const RACES = [[['semi-marathon'], 21097.5], [['semi', 'marathon'], 21097.5], [['half', 'marathon'], 21097.5], [['semi'], 21097.5], [['marathon'], 42195]];

function race(tokens, ctx) {
    const allowed = new Set([...TRIP_WORDS, ...PACE_CUES, 'semi', 'marathon', 'semi-marathon', 'half', 'au', 'par', 'per', 'km', 'kilo', 'min', 'quelle', 'for', 'temps', 'time', 'finish', 'finishing']);
    // (A pace written "6'15" is a word to the cutting.)
    if (!onlyWords(tokens.filter((token, index) => paceOf(tokens, index) === null), allowed))
        return null;
    const words = tokens.map(wordOf);
    // The distance: a race by its name, "10k", or a length ("21 km", "10 km").
    let meters = null;
    for (const [names, length] of RACES) {
        if (names.every(name => words.includes(name)) && (names.length === 1 || words.indexOf(names[1]) === words.indexOf(names[0]) + 1)) {
            meters = length;
            break;
        }
    }
    const k = tokens.find(token => token.type === 'num' && token.k);
    const lengths = tokens.filter(token => token.type === 'qty' && token.unit.kind === 'length');
    // A length alone is a trip unless the pace is asked: "au km", "par km", "allure", "pace".
    // ("6 min/km" and "4 min 50 au kilo" are paces too.)
    const askedPace = hasWord(tokens, PACE_CUES) || tokens.some((token, i) => ['au', 'par', 'per'].includes(wordOf(token)) && ['km', 'kilo', 'kilometre'].includes(wordOf(tokens[i + 1])) ||
        token.type === 'op' && token.op === '/' && ['km', 'kilo'].includes(wordOf(tokens[i + 1])));
    if (meters === null && k && [5, 10, 15, 20].includes(k.raw))
        meters = k.raw * KM;
    if (meters === null && lengths.length === 1 && askedPace)
        meters = lengths[0].v * lengths[0].unit.size;
    if (!(meters > 0))
        return null;
    const rest = tokens.map((token, index) => index).filter(index => paceOf(tokens, index) !== null);
    if (rest.length !== 1)
        return null;
    const index = rest[0];
    const {locale, _} = ctx;
    const before = wordOf(tokens[index - 1]);
    const total = tokens[index].type === 'ratio' && ['en', 'in'].includes(before);
    // "1:50" for a half marathon is hours and minutes, "24:30" for 5 km minutes and seconds: the one that gives a pace a person can keep.
    const plausible = seconds => seconds / (meters / KM) >= 150 && seconds / (meters / KM) <= 900;
    const [hoursMinutes, minutesSeconds] = total ? [tokens[index].a * 3600 + tokens[index].b * 60, tokens[index].a * 60 + tokens[index].b] : [0, 0];
    const given = total ? (plausible(hoursMinutes) || !plausible(minutesSeconds) ? hoursMinutes : minutesSeconds) : paceOf(tokens, index);
    // A race and a time: the pace. A race and a pace: the time.
    const durationGiven = tokens[index].type === 'dur';
    // (A duration with nothing to say which: the one that gives a pace a person can keep.)
    const asPace = given >= 150 && given <= 900;
    const asTotal = given / (meters / KM) >= 150 && given / (meters / KM) <= 900;
    const perUnit = tokens[index + 1]?.type === 'op' && tokens[index + 1].op === '/';
    const timeGiven = total || durationGiven && !perUnit && (['en', 'in'].includes(before) || !asPace && asTotal);
    if (timeGiven) {
        const perKm = given / (meters / KM);
        return answer('allure', {seconds_per_km: perKm, kmh: meters / given * 3.6}, `${formatSeconds(perKm, locale)}/km`,
            fill(_('{distance} in {time}'), {distance: `${plainNumber(meters / KM, locale, 4)} km`, time: formatSeconds(given, locale)}));
    }
    const seconds = given * meters / KM;
    return answer('allure', {seconds}, formatSeconds(seconds, locale),
        fill(_('{distance} at {pace}'), {distance: `${plainNumber(meters / KM, locale, 4)} km`, pace: `${formatSeconds(given, locale)}/km`}));
}

// --- Fuel ------------------------------------------------------------------------------------

const FUEL_WORDS = set('road', 'with', 'fuel', 'qui', 'consomme', 'aller', 'retour', 'voiture', 'cost', 'trip', 'gasoil', 'plein', 'tank', 'sur', 'on', 'faire', 'avec', 'au', 'needed', 'need', 'liters', 'litres', 'combien', 'pour', 'de', 'il', 'faut', 'liter', 'consommation', 'conso', 'carburant', 'essence', 'gazole', 'diesel', 'fuel', 'cost', 'trip', 'budget', 'litres', 'combien',
    'pour', 'a', 'le', 'litre', 'prix', 'cout', 'aux', 'per', 'l', 'liters', 'liter', 'gas', 'petrol', 'de', 'au', 'of', 'at', 'for', 'how', 'much',
    'trajet', 'voyage', 'kilometres', 'on', 'my', 'car', 'voiture', 'ma', 'mon', 'consumption', 'it', 'will', 'whole', 'prix', 'coute', 'coût',
    'depense', 'dépense', 'sp95', 'sp98', 'e10', 'une', 'un', 'a', 'cents', 'euros', 'tank', 'full', 'plein');

function fuel(tokens, ctx) {
    if (!onlyWordsOr(tokens, FUEL_WORDS, 2) || tokens.length > 20)
        return null;
    const distances = tokens.filter(token => token.type === 'qty' && token.unit.kind === 'length');
    const volumes = quantities(tokens, 'volume');
    if (distances.length < 1 || volumes.length !== 1 || distances.length > 2)
        return null;
    // The consumption: litres per 100 (km): "6,5 L/100", "5,2 l/100km", "4,8 L aux 100", "6 L per 100 km".
    const at = volumes[0].index;
    const next = tokens[at + 1];
    const hundred = tokens[at + 2];
    const separated = next?.type === 'op' && next.op === '/' || ['aux', 'au', 'per'].includes(wordOf(next));
    const isHundred = hundred?.type === 'num' && hundred.v === 100 || hundred?.type === 'qty' && hundred.v === 100 && hundred.unit.kind === 'length';
    if (!separated || !isHundred)
        return null;
    const perHundred = volumes[0].token.v * volumes[0].token.unit.size;
    const distance = distances.filter(token => token !== hundred)[0];
    if (!distance || !(perHundred > 0))
        return null;
    const kilometers = distance.v * distance.unit.size / KM;
    const liters = kilometers * perHundred / 100;
    // The price of a litre: a number left over, with "le litre", "€/l", "per litre", "a liter" or after the fuel's name.
    const left = tokens.filter((token, index) => isNumber(token) && token !== hundred && !(index > 0 && token === tokens[at + 2]));
    const price = left.length === 1 ? left[0].v : null;
    if (left.length > 1)
        return null;
    const {locale, _} = ctx;
    const sign = tokens.some(token => token.type === 'cur') ? '€' : '';
    const fields = price === null ? {liters} : {liters, cost: liters * price};
    const result = price === null ? `${plainNumber(liters, locale)} L` : `${plainNumber(liters, locale)} L · ${formatMoney(liters * price, locale, sign || '€')}`;
    return answer('carburant', fields, result, fill(_('{distance} at {consumption} L/100 km'), {distance: `${plainNumber(kilometers, locale)} km`, consumption: plainNumber(perHundred, locale)}));
}

/**
 * Reads tokens (quantity.js) as one of the calculations on trips, transfers and fuel, or null.
 *
 * @param {object[]} tokens
 * @param {object} ctx - {locale, _}
 */
export function evaluateTravel(tokens, ctx) {
    return fuel(tokens, ctx) ?? dataVolume(tokens, ctx) ?? transfer(tokens, ctx) ?? race(tokens, ctx) ?? trip(tokens, ctx);
}
