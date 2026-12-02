// SPDX-FileCopyrightText: 2026 Luciole contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// The sentences of a corpus put to the calculator source, and its answers compared with the
// expected ones. Used by the unit tests (tests/data/phrases) and by tests/tools/measure-phrases.js.
// A corpus entry is {id, calc, lang, phrase, expected}; a negative one is {id, lang, phrase}.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {CalcProvider} from '../src/providers/calc.js';

/** The calculations Luciole answers so far: the others in a corpus are counted apart. */
export const READY = Object.freeze([
    'ecart-heures', 'ecart-dates', 'heure-plus-duree', 'somme-durees', 'jour-semaine', 'numero-semaine', 'date-plus-duree',
    'anciennete', 'heures-decimales', 'temps-restant', 'jours-ouvres', 'feries', 'pourcentage-durees',
    'tva', 'remise', 'part-pourcentage', 'evolution', 'partage', 'pourboire', 'pret', 'epargne', 'prix-unitaire', 'regle-de-trois',
    'transfert', 'trajet', 'allure', 'carburant', 'volume-donnees',
    'electricite', 'ohm', 'densite-ecran', 'raid', 'batterie', 'thermostat',
    'vitesse', 'surface', 'pression', 'energie',
    'cuisine-volume', 'recette-personnes', 'hydratation-pain', 'surface-piece', 'peinture', 'carrelage', 'beton', 'pente',
    'fc-max', 'metabolisme', 'rm-estime', 'deficit-calorique', 'moyenne-ponderee', 'note-sur', 'note-necessaire', 'salaire', 'conges-acquis',
    'sla', 'chmod', 'unix-time', 'bases', 'cron', 'ascii',
    'prorata-loyer', 'prix-periode', 'sommeil', 'racine', 'puissance', 'factorielle', 'pgcd-ppcm', 'premier', 'fuseau-horaire',
    'en-lettres', 'stats', 'romains', 'ratio', 'imc', 'lune',
]);

/** "Now" for every corpus: Tuesday 9 March 2027, 14:20 in Paris. */
export const CORPUS_NOW = Date.UTC(2027, 2, 9, 13, 20);

const decoder = new TextDecoder();

/** The entries of a corpus file, or of every .json file of a folder (in name order). */
export function loadCorpus(path) {
    const file = Gio.File.new_for_path(path);
    if (file.query_file_type(Gio.FileQueryInfoFlags.NONE, null) !== Gio.FileType.DIRECTORY)
        return JSON.parse(decoder.decode(file.load_contents(null)[1]));
    const names = [];
    const children = file.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
    for (let info = children.next_file(null); info; info = children.next_file(null))
        names.push(info.get_name());
    return names.filter(name => name.endsWith('.json')).sort().flatMap(name => {
        const entries = JSON.parse(decoder.decode(file.get_child(name).load_contents(null)[1]));
        // A file of the folder is named after its calculation; its negatives are "_negatives.json".
        return entries.map(entry => ({...entry, calc: entry.calc ?? (name.startsWith('_') ? undefined : name.slice(0, -5))}));
    });
}

/** A calculator source as the session would have it, at CORPUS_NOW in Paris. */
export async function corpusProvider(locale = 'fr-FR') {
    const provider = new CalcProvider({copyText() {}, decimal: ',', now: () => CORPUS_NOW, clock: () => ({zone: 'Europe/Paris', locale})});
    await provider.init({gettext: text => text});
    return async phrase => {
        const rows = await provider.search(phrase, {cancellable: new Gio.Cancellable(), limit: 4, emit() {}});
        return rows.flatMap(row => (row.data.answer ? [row.data.answer, ...row.data.also] : []));
    };
}

// Texts are compared without case, accents, spaces or hyphens.
const plain = text => String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\u00b2/g, '2').replace(/[\s-]/g, '');

// The names a unit goes by, one key each: a unit read as "nœuds" or as "kn" is the same.
const UNIT_ALIASES = {tbsp: 'tbsp', tbs: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', cuilleresoupe: 'tbsp', cuilleresasoupe: 'tbsp', cuillereasoupe: 'tbsp', cas: 'tbsp', cs: 'tbsp', csoupe: 'tbsp',
    tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp', cuillerecafe: 'tsp', cuilleresacafe: 'tsp', cuillereacafe: 'tsp', cac: 'tsp', cc: 'tsp', ccafe: 'tsp', tasses: 'tasse', cups: 'cup', verres: 'verre', litre: 'l', litres: 'l', liter: 'l', liters: 'l',
    floz: 'floz', fluidounce: 'floz', fluidounces: 'floz', pints: 'pint', quarts: 'quart', gallon: 'gal', gallons: 'gal',
    noeuds: 'kn', 'nœuds': 'kn', 'nœud': 'kn', noeud: 'kn', knots: 'kn', knot: 'kn', kt: 'kn', hectare: 'ha', hectares: 'ha', ares: 'a', are: 'a', acres: 'acre', pascals: 'pa', pascal: 'pa',
    joules: 'j', joule: 'j', kilojoules: 'kj', kilojoule: 'kj', calories: 'cal', calorie: 'cal', kilocalories: 'kcal', kilocalorie: 'kcal', milesparheure: 'mph', kmh: 'km/h',
    kph: 'km/h', 'm/s': 'm/s', bars: 'bar', atmospheres: 'atm', atmosphere: 'atm', m2: 'm2', km2: 'km2', ft2: 'ft2', piedscarres: 'ft2', pied2: 'ft2', pieds2: 'ft2', mile2: 'mi2', miles2: 'mi2', sqft: 'ft2'};
const unitKey = text => {
    const key = plain(text);
    return UNIT_ALIASES[key] ?? key;
};

/** True when a value read is the one expected: numbers within 0.5 % (or 0.01), texts as said above. */
export function sameValue(found, expected, field = '') {
    if (field === 'unit')
        return found !== undefined && found !== null && unitKey(found) === unitKey(expected);
    if (typeof expected === 'number')
        return typeof found === 'number' && Math.abs(found - expected) <= Math.max(0.01, Math.abs(expected) * 0.005);
    return found !== undefined && found !== null && plain(found) === plain(expected);
}

/**
 * What became of an entry: 'right' (a reading of its calculation has every expected value), 'wrong'
 * (its calculation was read, with another value), or 'missed' (not read as its calculation).
 */
export function verdict(entry, readings) {
    const mine = readings.filter(reading => reading.calc === entry.calc);
    if (mine.some(reading => Object.entries(entry.expected).every(([key, value]) => sameValue(reading[key], value, key))))
        return 'right';
    return mine.length > 0 ? 'wrong' : 'missed';
}

/** True when GLib can tell the file is there. */
export const exists = path => GLib.file_test(path, GLib.FileTest.EXISTS);
