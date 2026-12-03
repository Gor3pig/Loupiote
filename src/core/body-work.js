// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// The body and the work, asked in a sentence and worked out here:
//   "fc max 45 ans", "métabolisme de base homme 80 kg 180 cm 30 ans"      heart rate, basal metabolism
//   "1rm 100 kg 5 répétitions", "perdre 2 kg en 8 semaines déficit"       one-rep max, a calorie deficit
//   "moyenne 12 coef 2 et 15 coef 3", "14 sur 20 en pourcentage"          averages and marks
//   "quelle note pour 10 de moyenne avec 8 coef 2 ... dernier coef 2"      the mark still needed
//   "15 € de l'heure en mensuel", "congés acquis après 7 mois"            pay, paid leave
// The whole sentence must be understood: a word that is not one of these calculations' leaves it to
// the search. Pure: the language is given.

import {FILLER, covers, fill, hasAny, isNum, num, reply, set, withCommon} from './phrasing.js';
import {formatMoney, plainNumber} from './quantity.js';

const AGE_WORDS = set('ans', 'an', 'years', 'year', 'yo', 'y', 'yrs', 'yr', 'old', 'age', 'ageing');
const PERSON_WORDS = set('homme', 'hommes', 'femme', 'femmes', 'man', 'men', 'woman', 'women', 'male', 'female', 'masculin', 'feminin', 'garcon', 'fille', 'h', 'f', 'person', 'personne');
const CALC_WORDS = set('calcul', 'calculer', 'combien', 'quel', 'quelle', 'what', 'is', 'my', 'mon', 'ma', 'de', 'd\'', 'du', 'la', 'le', 'the', 'of', 'a', 'for', 'pour', 'zone',
    'zones', 'plage', 'bpm', 'kcal', 'cal', 'calories', 'jour', 'per', 'day', 'par', 'avec', 'with', 'et', 'and', 'en', 'in', 'at', 'à', 'a', 'sur', 'on');

// --- Heart rate and basal metabolism -------------------------------------------------------------

const HEART_WORDS = set('pouls', 'mhr', 'endurance', 'cardio', 'battements', 'pulsations', 'bpm', 'zone', 'zones', 'minute', 'beats', 'fc', 'fcm', 'fcmax', 'hr', 'hrmax', 'frequence', 'cardiaque', 'heart', 'rate', 'max', 'maximum', 'maximale', 'maximal', 'maxi');

function heartRate(words, ctx) {
    const trigger = hasAny(words, set('fcm', 'fcmax', 'hrmax', 'mhr')) || (hasAny(words, set('pouls')) && hasAny(words, set('max', 'maximum', 'maximale', 'maximal', 'maxi'))) || (hasAny(words, set('endurance', 'cardio', 'battements', 'pulsations', 'bpm', 'zone')) && (hasAny(words, AGE_WORDS) || hasAny(words, set('heart', 'fc', 'cardiaque', 'frequence')))) || (hasAny(words, set('fc', 'hr')) && hasAny(words, set('max', 'maximum', 'maximale', 'maximal', 'maxi', 'ans', 'years', 'year', 'age'))) || (hasAny(words, set('cardiaque', 'heart')) && hasAny(words, set('max', 'maximum', 'maximale', 'maximal', 'maxi')));
    if (!trigger)
        return null;
    const at = words.findIndex(isNum);
    if (at < 0 || words.filter(isNum).length !== 1)
        return null;
    const age = num(words[at]);
    if (!Number.isInteger(age) || age < 5 || age > 110)
        return null;
    const used = new Set([at]);
    const allowed = new Set([...FILLER, ...HEART_WORDS, ...AGE_WORDS, ...CALC_WORDS, ...PERSON_WORDS]);
    if (!covers(words, used, allowed) || !(AGE_WORDS.has(words[at + 1] ?? '') || AGE_WORDS.has(words[at - 1] ?? '') || at === words.length - 1))
        return null;
    const bpm = 220 - age;
    const {locale, _} = ctx;
    const low = bpm * 0.6;
    const high = bpm * 0.7;
    return reply('fc-max', {bpm, low, high}, `${plainNumber(bpm, locale)} bpm`,
        fill(_('Endurance {low} to {high} bpm (60 to 70 %), at {age}'), {low: plainNumber(low, locale, 1), high: plainNumber(high, locale, 1), age: plainNumber(age, locale)}));
}

function metabolism(words, ctx) {
    if (!hasAny(words, set('metabolisme', 'metabolism', 'bmr', 'mb', 'basal', 'basale', 'metabolic', 'rmr', 'repos', 'resting', 'mifflin', 'jeor')) && !(hasAny(words, set('depense')) && hasAny(words, set('energetique'))) && !(hasAny(words, set('burn', 'burned', 'burnt')) && hasAny(words, set('rest', 'resting'))) && !(hasAny(words, set('besoin', 'besoins')) && hasAny(words, set('base'))))
        return null;
    let weight = null;
    let height = null;
    let age = null;
    const used = new Set();
    for (let at = 0; at < words.length; at++) {
        if (!isNum(words[at]))
            continue;
        const unit = words[at + 1] ?? '';
        const value = num(words[at]);
        if (['kg', 'kilo', 'kilos', 'kilogrammes', 'kilograms'].includes(unit) && weight === null) {
            weight = value;
            used.add(at).add(at + 1);
        } else if (unit === 'cm' && height === null) {
            height = value;
            used.add(at).add(at + 1);
        } else if (unit === 'm' && height === null && value > 0.5 && value < 3) {
            height = value * 100;
            used.add(at).add(at + 1);
        } else if (AGE_WORDS.has(unit) && age === null) {
            age = value;
            used.add(at).add(at + 1);
        } else if (age === null && unit === '' && at === words.length - 1) {
            age = value;
            used.add(at);
        } else {
            return null;
        }
    }
    const male = words.some(word => ['homme', 'hommes', 'man', 'men', 'male', 'masculin', 'garcon', 'h'].includes(word));
    const female = words.some(word => ['femme', 'femmes', 'woman', 'women', 'female', 'feminin', 'fille', 'f'].includes(word));
    if (weight === null || height === null || age === null || male === female)
        return null;
    const allowed = new Set([...FILLER, ...CALC_WORDS, ...PERSON_WORDS, ...AGE_WORDS, 'metabolisme', 'metabolism', 'bmr', 'mb', 'basal', 'basale', 'metabolic', 'base', 'rate', 'de', 'sexe', 'sex', 'rmr', 'repos', 'resting', 'besoin', 'besoins', 'calories', 'au', 'kcal', 'weight', 'height', 'poids', 'taille', 'age', 'tall', 'depense', 'energetique', 'mifflin', 'jeor', 'st', 'burn', 'burned', 'burnt', 'rest']);
    if (!covers(words, used, allowed) || !(weight > 20 && weight < 400 && height > 80 && height < 260 && age >= 5 && age <= 110))
        return null;
    const kcal = 10 * weight + 6.25 * height - 5 * age + (male ? 5 : -161);
    const {locale, _} = ctx;
    return reply('metabolisme', {kcal}, fill(_('{kcal} kcal per day'), {kcal: plainNumber(kcal, locale, 0)}),
        fill(_('{sex}, {weight} kg, {height} cm, {age} years (Mifflin-St Jeor)'), {sex: male ? _('Man') : _('Woman'), weight: plainNumber(weight, locale), height: plainNumber(height, locale), age: plainNumber(age, locale)}));
}

// --- One-rep max and calorie deficit -------------------------------------------------------------

const REP_WORDS = set('rep', 'reps', 'repetition', 'repetitions', 'repet', 'fois', 'times');
const LIFT_UNITS = Object.freeze({kg: 'kg', kilo: 'kg', kilos: 'kg', lb: 'lb', lbs: 'lb', pounds: 'lb', livres: 'lb'});

function oneRepMax(words, ctx) {
    const rm = words.findIndex(word => word === 'rm' || word === 'e1rm');
    const trigger = rm >= 0 || (hasAny(words, REP_WORDS) && hasAny(words, set('max', 'maximale'))) || (hasAny(words, set('charge')) && hasAny(words, set('max', 'maximale', 'maximum')));
    if (!trigger)
        return null;
    const used = new Set();
    if (rm >= 0) {
        used.add(rm);
        if (words[rm - 1] === '1')
            used.add(rm - 1);
    }
    let weight = null;
    let unit = null;
    let reps = null;
    for (let at = 0; at < words.length; at++) {
        if (!isNum(words[at]) || used.has(at))
            continue;
        if (Object.hasOwn(LIFT_UNITS, words[at + 1] ?? '') && weight === null) {
            weight = num(words[at]);
            unit = LIFT_UNITS[words[at + 1]];
            used.add(at).add(at + 1);
        } else if ((REP_WORDS.has(words[at + 1] ?? '') || words[at - 1] === 'x') && reps === null) {
            reps = num(words[at]);
            used.add(at);
            if (REP_WORDS.has(words[at + 1] ?? ''))
                used.add(at + 1);
            if (words[at - 1] === 'x')
                used.add(at - 1);
        } else {
            return null;
        }
    }
    if (weight === null || reps === null || !(weight > 0 && Number.isInteger(reps) && reps >= 1 && reps <= 30))
        return null;
    // Up to three words name the exercise ("squat", "développé couché"); the others are known.
    const allowed = new Set([...FILLER, ...CALC_WORDS, ...REP_WORDS, 'rm', 'rep', 'max', 'maximale', 'maximum', 'charge', 'estimee', 'estimated', 'one', 'une', 'repetition', 'x',
        'poids', 'weight', 'soulevable', 'maxi', 'estimation']);
    const unknown = words.filter((word, at) => !used.has(at) && !allowed.has(word));
    if (unknown.length > 3 || unknown.some(word => !/^\p{L}+$/u.test(word)))
        return null;
    const value = weight * (1 + reps / 30);
    const {locale, _} = ctx;
    return reply('rm-estime', {value}, `${plainNumber(value, locale, 1)} ${unit}`,
        fill(_('{weight} {unit} for {reps} reps (Epley)'), {weight: plainNumber(weight, locale), unit, reps: plainNumber(reps, locale)}));
}

// A length of time written at words[at]: {days, used}, a month counted as 30 days.
function daysAt(words, at) {
    if (!isNum(words[at] ?? ''))
        return null;
    const unit = words[at + 1] ?? '';
    const size = ['jour', 'jours', 'day', 'days', 'j'].includes(unit) ? 1 : ['semaine', 'semaines', 'week', 'weeks'].includes(unit) ? 7 : ['mois', 'month', 'months'].includes(unit) ? 30 : null;
    return size === null ? null : {days: num(words[at]) * size, used: 2};
}

const DEFICIT_WORDS = set('sem', 'sems', 'wk', 'wks', 'drop', 'shed', 'perds', 'perd', 'journalier', 'journaliere', 'perdus', 'lost', 'mange', 'moins', 'lose', 'perdre', 'maigrir', 'losing', 'j', 'deficit', 'calorique', 'kcal', 'calorie', 'calories', 'cal', 'par', 'jour', 'per', 'day', 'daily', 'quotidien', 'a', 'de', 'd\'', 'pendant', 'for', 'sur',
    'en', 'in', 'over', 'perdre', 'lose', 'losing', 'maigrir', 'pour', 'combien', 'how', 'many', 'much', 'de', 'kg', 'faut', 'il', 'need', 'needed', 'un', 'my', 'mon', 'quel', 'quelle',
    'what', 'is', 'the', 'of', 'to', 'kilos', 'kilo', 'perte', 'weight', 'poids', 'ce', 'avec', 'with', 'au', 'bout');

function calorieDeficit(words, ctx) {
    if (!hasAny(words, set('deficit', 'perdre', 'lose', 'losing', 'maigrir', 'perdus', 'lost', 'perds', 'perd', 'drop', 'shed')))
        return null;
    let kilos = null;
    let kcal = null;
    let days = null;
    const used = new Set();
    for (let at = 0; at < words.length; at++) {
        if (!isNum(words[at]) || used.has(at))
            continue;
        const span = daysAt(words, at);
        if (span && days === null) {
            days = span.days;
            used.add(at).add(at + 1);
        } else if (['kg', 'kilo', 'kilos'].includes(words[at + 1] ?? '') && kilos === null) {
            kilos = num(words[at]);
            used.add(at).add(at + 1);
        } else if (['kcal', 'cal', 'calories', 'calorie'].includes(words[at + 1] ?? '') && kcal === null) {
            kcal = num(words[at]);
            used.add(at).add(at + 1);
        } else {
            return null;
        }
    }
    if (days === null || !covers(words, used, withCommon(DEFICIT_WORDS)) || !(days > 0))
        return null;
    const {locale, _} = ctx;
    if (kilos !== null && kcal === null && kilos > 0 && hasAny(words, set('perdre', 'lose', 'losing', 'maigrir', 'deficit'))) {
        const perDay = kilos * 7700 / days;
        return reply('deficit-calorique', {kcal_per_day: perDay}, fill(_('{kcal} kcal per day'), {kcal: plainNumber(perDay, locale, 0)}),
            fill(_('{kg} kg in {days} days, 7,700 kcal per kg'), {kg: plainNumber(kilos, locale), days: plainNumber(days, locale)}));
    }
    if (kcal !== null && kilos === null && kcal > 0) {
        const lost = kcal * days / 7700;
        return reply('deficit-calorique', {kg: lost}, `${plainNumber(lost, locale, 2)} kg`,
            fill(_('{kcal} kcal per day for {days} days, 7,700 kcal per kg'), {kcal: plainNumber(kcal, locale), days: plainNumber(days, locale)}));
    }
    return null;
}

// --- Marks and averages --------------------------------------------------------------------------

const COEF_WORDS = set('coef', 'coeff', 'coefficient', 'coefficients', 'coefs', 'weight', 'weights', 'poids', 'x', 'w', 'wt');
const GRADE_FILLER = set('moyenne', 'ponderee', 'pondere', 'average', 'mean', 'weighted', 'notes', 'note', 'grades', 'grade', 'marks', 'mark', 'calcul', 'calculer', 'de', 'd\'', 'et',
    'and', 'avec', 'with', 'mon', 'ma', 'my', 'mes', 'pondérée', 'des', 'les', 'the', 'of', 'a', 'on', 'sur', 'for', 'pour', 'got', 'j\'', 'ai', 'i', 'have', 'had');

// "x2" is a weight written glued.
const unglueCoef = words => words.flatMap((word, at) => (/^[xw]\d+(?:[.,]\d+)?$/.test(word) ? [word[0], word.slice(1)] : /^\d+(?:[.,]\d+)?\/20$/.test(word) ? [word.slice(0, -3)]
    : word === '%' && isNum(words[at - 1] ?? '') ? [] : [word]));
// A word of a subject ("maths 14 coef 3"): a name right before a mark is no problem.
const subjects = (words, pairs, used) => {
    for (const {at} of pairs) {
        if (at > 0 && /^\p{L}{3,}$/u.test(words[at - 1]) && !COEF_WORDS.has(words[at - 1]))
            used.add(at - 1);
    }
};

// The pairs "mark weight": [{mark, coef, at}] for a mark followed by a weight word and a number.
function markPairs(words) {
    const pairs = [];
    for (let at = 0; at + 2 < words.length; at++) {
        if (isNum(words[at]) && COEF_WORDS.has(words[at + 1]) && isNum(words[at + 2]))
            pairs.push({mark: num(words[at]), coef: num(words[at + 2]), at});
    }
    return pairs;
}

function weightedAverage(raw, ctx) {
    const words = unglueCoef(raw);
    const pairs = markPairs(words);
    // The word average, or at least two marks each with its weight and nothing else asked.
    if (!hasAny(words, set('moyenne', 'average', 'mean', 'ponderee', 'weighted', 'moy', 'avg')) && !(pairs.length >= 2 && hasAny(words, set('note', 'notes', 'grades', 'marks', 'scores'))))
        return null;
    if (pairs.length < 2)
        return null;
    const used = new Set(pairs.flatMap(({at}) => [at, at + 1, at + 2]));
    subjects(words, pairs, used);
    if (!covers(words, used, new Set([...GRADE_FILLER, ...FILLER, ...COEF_WORDS, 'moy', 'avg'])))
        return null;
    const total = pairs.reduce((sum, pair) => sum + pair.coef, 0);
    if (!(total > 0) || pairs.some(pair => pair.coef < 0 || pair.mark < 0))
        return null;
    const value = pairs.reduce((sum, pair) => sum + pair.mark * pair.coef, 0) / total;
    const {locale} = ctx;
    return reply('moyenne-ponderee', {value}, plainNumber(value, locale, 2),
        pairs.map(pair => `${plainNumber(pair.mark, locale)}×${plainNumber(pair.coef, locale)}`).join(' + ') + ` ÷ ${plainNumber(total, locale)}`);
}

function neededMark(raw, ctx) {
    const words = unglueCoef(raw);
    if (!hasAny(words, set('note', 'notes', 'mark', 'marks', 'grade', 'grades', 'score', 'scores', 'devoir', 'exam', 'examen', 'controle', 'test', 'bac', 'partiel', 'avg', 'moy', 'moyenne', 'average', 'objectif', 'target', 'dernier', 'derniere', 'last', 'final')))
        return null;
    const pairs = markPairs(words);
    if (pairs.length < 1)
        return null;
    const used = new Set(pairs.flatMap(({at}) => [at, at + 1, at + 2]));
    subjects(words, pairs, used);
    // The mark still to get: a weight word and its number that no mark comes before.
    const open = words.map((word, at) => ({word, at})).filter(({word, at}) => COEF_WORDS.has(word) && word !== 'x' && isNum(words[at + 1] ?? '') && !used.has(at));
    if (open.length !== 1)
        return null;
    used.add(open[0].at).add(open[0].at + 1);
    const lastWeight = num(words[open[0].at + 1]);
    const left = words.map((word, at) => ({word, at})).filter(({word, at}) => isNum(word) && !used.has(at));
    if (left.length !== 1)
        return null;
    used.add(left[0].at);
    const target = num(left[0].word);
    const allowed = new Set([...GRADE_FILLER, ...FILLER, 'coef', 'coeff', 'coefficient', 'weight', 'poids', 'x', 'dernier', 'derniere', 'dernieres', 'last', 'final', 'exam', 'examen', 'devoir',
        'necessaire', 'needed', 'need', 'needs', 'quelle', 'what', 'obtenir', 'avoir', 'get', 'reach', 'atteindre', 'sachant', 'given', 'to', 'average', 'moyenne', 'visee', 'target', 'pour',
        'il', 'faut', 'sur', 'on', 'score', 'what', 'au', 'objectif', 'acquis', 'controle', 'test', 'avg', 'moy', 'actuelle', 'current', 'viser', 'vise', 'deja', 'reste', 'worth', 'overall',
        'assignment', 'scores', 'required', 'requise', 'minimum', 'mini', 'blanc', 'puis', 'got', 'quiz', 'prochain', 'prochaine', 'next', 'partiel', 'partiels', 'bac', 'oral', 'tests', 'already', 'aim', 'goal', 'cible', 'notes', 'coefs', 'coefficients', 'w', 'wt', 'weights', 'weight']);
    if (!covers(words, used, allowed) || !(lastWeight > 0) || !(target >= 0))
        return null;
    const total = pairs.reduce((sum, pair) => sum + pair.coef, 0) + lastWeight;
    const value = (target * total - pairs.reduce((sum, pair) => sum + pair.mark * pair.coef, 0)) / lastWeight;
    if (!Number.isFinite(value))
        return null;
    const {locale, _} = ctx;
    return reply('note-necessaire', {value}, plainNumber(value, locale, 2),
        fill(_('To average {target}, with a weight of {weight} for the last one'), {target: plainNumber(target, locale), weight: plainNumber(lastWeight, locale)}));
}

const PERCENT_WORDS = set('pourcentage', 'pourcent', 'percent', 'percentage', '%', 'pct', 'pourcents');

// "14 sur 20", "12/20", "17 out of 20": [mark, scale, words used] at words[at], or null.
function markOf(words, at) {
    const slash = /^(\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)$/.exec(words[at] ?? '');
    if (slash)
        return [num(slash[1]), num(slash[2]), 1];
    if (isNum(words[at] ?? '') && ['sur', 'on'].includes(words[at + 1] ?? '') && isNum(words[at + 2] ?? ''))
        return [num(words[at]), num(words[at + 2]), 3];
    if (isNum(words[at] ?? '') && words[at + 1] === 'out' && words[at + 2] === 'of' && isNum(words[at + 3] ?? ''))
        return [num(words[at]), num(words[at + 3]), 4];
    if (isNum(words[at] ?? '') && words[at + 1] === 'of' && isNum(words[at + 2] ?? '') && words.some(word => ['note', 'mark', 'grade', 'score'].includes(word)))
        return [num(words[at]), num(words[at + 2]), 3];
    return null;
}

function markOnScale(typed, ctx, percentOnly = null) {
    // "/20" after "en" or "to": the scale asked.
    const words = typed.flatMap(word => (/^\/\d+$/.test(word) ? ['sur', word.slice(1)] : [word]));
    const at = words.findIndex((word, k) => markOf(words, k) !== null);
    if (at < 0)
        return null;
    const [mark, scale, size] = markOf(words, at);
    const used = new Set();
    for (let k = 0; k < size; k++)
        used.add(at + k);
    const rest = words.filter((word, k) => !used.has(k));
    // What is asked: a percentage, or the same mark on another scale ("sur 10", "on a scale of 20", "to 100").
    const asksPercent = hasAny(rest, PERCENT_WORDS);
    // A percentage is also what the amounts read ("45 sur 60 en %"): it is asked for apart (evaluateMarkPercent).
    if (percentOnly !== null && asksPercent !== percentOnly)
        return null;
    let target = null;
    if (!asksPercent) {
        for (let k = 0; k < words.length; k++) {
            if (used.has(k) || !isNum(words[k]))
                continue;
            if (target !== null)
                return null;
            const before = words[k - 1] ?? '';
            if (!['sur', 'on', 'to', 'scale', 'of', 'base', 'vers', 'en', 'sur', 'out'].includes(before))
                return null;
            target = num(words[k]);
            used.add(k);
        }
    }
    const allowed = new Set([...FILLER, ...PERCENT_WORDS, 'ramene', 'ramener', 'ramenee', 'convert', 'convertir', 'note', 'mark', 'grade', 'score', 'scale', 'echelle', 'base', 'a', 'as', 'to', 'vers', 'en',
        'sur', 'on', 'of', 'out', 'what', 'is', 'equivaut', 'equivalent', 'equals', 'ca', 'fait', 'donne', 'give', 'converted', 'rescale', 'rescaled']);
    if (!covers(words, used, allowed) || !(scale > 0) || mark < 0 || (!asksPercent && !(target > 0)))
        return null;
    const {locale} = ctx;
    const percent = mark / scale * 100;
    if (asksPercent)
        return reply('note-sur', {percent, value: percent}, `${plainNumber(percent, locale, 2)} %`, `${plainNumber(mark, locale)} / ${plainNumber(scale, locale)}`);
    const value = mark / scale * target;
    return reply('note-sur', {value, percent}, `${plainNumber(value, locale, 2)} / ${plainNumber(target, locale)}`, `${plainNumber(mark, locale)} / ${plainNumber(scale, locale)}`);
}

// --- Pay and paid leave --------------------------------------------------------------------------

const PERIODS = Object.freeze({
    horaires: 'hourly', mensuels: 'monthly', mensuelles: 'monthly', annuels: 'yearly', annuelles: 'yearly',
    heure: 'hourly', heures: 'hourly', horaire: 'hourly', hour: 'hourly', hourly: 'hourly',
    mois: 'monthly', mensuel: 'monthly', mensuelle: 'monthly', month: 'monthly', monthly: 'monthly',
    an: 'yearly', ans: 'yearly', annee: 'yearly', annuel: 'yearly', annuelle: 'yearly', year: 'yearly', yearly: 'yearly', annual: 'yearly', annually: 'yearly',
});
const CURRENCIES = Object.freeze({'€': '€', euro: '€', euros: '€', eur: '€', $: '$', dollar: '$', dollars: '$', usd: '$'});
const PAY_WORDS = set('pour', 'for', 'salaire', 'salary', 'brut', 'net', 'taux', 'rate', 'en', 'in', 'to', 'vers', 'par', 'per', 'de', 'd\'', 'l\'', 'la', 'le', 'a', 'an', 'the', 'convertir', 'convert',
    'pay', 'paye', 'remuneration', 'revenu', 'income', 'wage', 'gagne', 'earn', 'earns', 'combien', 'what', 'is', 'my', 'mon', 'ca', 'fait', 'gives', 'donne', 'quel', 'quelle', 'equivaut',
    'equals', 'equivalent', 'semaine', 'week', 'h', 'heures', 'hours', 'hour', 'sur', 'on', 'base', 'temps', 'plein', 'full', 'time', 'et', 'and', 'avec', 'with', 'travaille', 'work', 'se');

function pay(typed, ctx) {
    // "35 €/h", "$50", "39 h/sem": the glued forms are set apart.
    const thousands = typed.reduce((out, word) => {
        if (['k€', 'k$'].includes(word) && isNum(out.at(-1) ?? '')) {
            out[out.length - 1] = String(num(out.at(-1)) * 1000);
            out.push(word[1]);
        } else if (word === 'k' && isNum(out.at(-1) ?? ''))
            out[out.length - 1] = String(num(out.at(-1)) * 1000);
        else
            out.push(word);
        return out;
    }, []);
    const words = thousands.flatMap(word => {
        let found = /^([€$])\/(\p{L}+)$/u.exec(word);
        if (found)
            return [found[1], '/', found[2]];
        found = /^([€$])(\d+(?:[.,]\d+)?)$/u.exec(word);
        if (found)
            return [found[2], found[1]];
        found = /^(h|hr|hrs)\/(sem|semaine|week|wk)$/.exec(word);
        return found ? [found[1], '/', found[2]] : [word];
    });
    // The periods named, in the order they come: the first is that of the amount, the other what is asked.
    const periods = [];
    const periodAt = [];
    const used = new Set();
    let sign = '';
    let amount = null;
    let amountAt = -1;
    let weekHours = 35;
    for (let at = 0; at < words.length; at++) {
        const word = words[at];
        if (isNum(word)) {
            // "39 h par semaine": the hours of a week.
            if (['h', 'heures', 'hours', 'hrs'].includes(words[at + 1] ?? '') && ['par', 'per', 'a', '/'].includes(words[at + 2] ?? '') && ['semaine', 'week', 'sem'].includes(words[at + 3] ?? '')) {
                weekHours = num(word);
                for (let k = 0; k < 4; k++)
                    used.add(at + k);
            } else if (amount === null) {
                amount = num(word);
                amountAt = at;
                used.add(at);
                if (Object.hasOwn(CURRENCIES, words[at + 1] ?? '')) {
                    sign = CURRENCIES[words[at + 1]];
                    used.add(at + 1);
                }
            } else {
                return null;
            }
        } else if ((word === 'h' || word === 'hr') && words[at - 1] === '/' && !used.has(at)) {
            // "35 €/h": the hour after a slash.
            if (periods.at(-1) !== 'hourly') {
                periods.push('hourly');
                periodAt.push(at);
            }
            used.add(at);
        } else if (Object.hasOwn(PERIODS, word) && !used.has(at)) {
            // "an hour": the article, not the year.
            if (word === 'an' && ['hour', 'hr'].includes(words[at + 1] ?? ''))
                continue;
            const kind = PERIODS[word];
            if (periods.at(-1) !== kind) {
                periods.push(kind);
                periodAt.push(at);
            }
            used.add(at);
        }
    }
    if (amount === null || periods.length < 2 || periods.length > 3 || new Set(periods).size !== periods.length || !(amount > 0) || !(weekHours > 0 && weekHours <= 80))
        return null;
    // An adjective ("mensuel", "yearly", "hourly", "salaire") or an hour says it is pay, not a price.
    if (!periods.includes('hourly') && !hasAny(words, set('salaire', 'salary', 'mensuel', 'mensuelle', 'annuel', 'annuelle', 'monthly', 'yearly', 'annual', 'annually', 'brut', 'net', 'wage', 'paye')))
        return null;
    if (!covers(words, used, withCommon(PAY_WORDS)))
        return null;
    // The amount is that of the period right after it ("2500 par mois") or of the adjective right before it
    // ("annuel 30000"); the other is asked.
    const after = amountAt + 1 + (Object.hasOwn(CURRENCIES, words[amountAt + 1] ?? '') ? 1 : 0);
    const link = new Set(['brut', 'net', 'gross', 'de', 'd\'', 'l\'', 'par', 'per', 'a', 'an', '/', 'au', 'la', 'le', 'chaque', 'every', 'each']);
    const before = new Set(['brut', 'net', 'gross', 'salaire', 'salary', 'taux', 'rate', 'de', 'd\'']);
    const next = periodAt.findIndex(position => position >= after && words.slice(after, position).every(word => link.has(word)));
    // A period right after "to", "en", "vers", "au"... is the one asked: it is never that of the amount.
    const asking = new Set(['to', 'en', 'vers', 'into', 'au', 'a', 'in']);
    const previous = periodAt.findIndex(position => position < amountAt && !asking.has(words[position - 1] ?? '') && words.slice(position + 1, amountAt).every(word => before.has(word)));
    // "hourly to monthly 15": the order of the conversion is said, whatever the place of the amount.
    const pair = periodAt.findIndex((position, k) => k + 1 < periodAt.length && periodAt[k + 1] - position === 2 && asking.has(words[position + 1]));
    if (pair >= 0 && ((previous >= 0 && previous !== pair) || (next >= 0 && next !== pair)))
        return null;
    const fromIndex = pair >= 0 ? pair : previous >= 0 ? previous : next;
    if (fromIndex < 0)
        return null;
    const from = periods[fromIndex];
    const targets = periods.filter((kind, k) => k !== fromIndex);
    const yearly = {hourly: amount * 52 * weekHours, monthly: amount * 12, yearly: amount}[from];
    const {locale, _} = ctx;
    const values = {};
    const shownAll = targets.map(to => {
        const value = {hourly: yearly / (52 * weekHours), monthly: yearly / 12, yearly}[to];
        values[to] = value;
        return to === 'hourly' ? fill(_('{amount} per hour'), {amount: formatMoney(value, locale, sign)})
            : to === 'monthly' ? fill(_('{amount} per month'), {amount: formatMoney(value, locale, sign)}) : fill(_('{amount} per year'), {amount: formatMoney(value, locale, sign)});
    });
    return reply('salaire', values, shownAll.join(' · '), fill(_('{hours} h per week, 52 weeks'), {hours: plainNumber(weekHours, locale)}));
}

function paidLeave(words, ctx) {
    if (!hasAny(words, set('conges', 'conge', 'leave', 'holiday', 'holidays', 'vacation', 'vacations', 'cp', 'pto', 'ouvrables', 'accrual')) && !(words.includes('time') && words.includes('off')) && !(words.includes('off') && words.includes('days')) && !(hasAny(words, set('acquis', 'acquises')) && hasAny(words, set('jours', 'jour'))))
        return null;
    const at = words.findIndex((word, k) => isNum(word) && ['mois', 'month', 'months'].includes(words[k + 1] ?? ''));
    if (at < 0 || words.filter(isNum).length !== 1)
        return null;
    // "6 mois et demi": half a month more.
    const half = words[at + 2] === 'et' && words[at + 3] === 'demi';
    const months = num(words[at]) + (half ? 0.5 : 0);
    const allowed = new Set([...FILLER, 'conges', 'conge', 'leave', 'holiday', 'holidays', 'vacation', 'vacations', 'droits', 'cdd', 'cdi', 'contrat', 'interim', 'employment', 'job', 'emploi', 'acquis', 'acquise', 'acquires', 'earned', 'accrued', 'accrue', 'apres', 'after',
        'travail', 'work', 'worked', 'working', 'travailles', 'jours', 'jour', 'days', 'day', 'paid', 'payes', 'paye', 'pay', 'de', 'pour', 'mois', 'month', 'months', 'combien', 'ai', 'j\'',
        'droit', 'a', 'entitled', 'entitlement', 'cumule', 'cumules', 'pto', 'accumulated', 'cumulated', 'nombre', 'time', 'paid', 'depuis', 'since', 'for', 'of', 'in', 'on', 'my', 'mes', 'mon', 'cp', 'rtt', 'off', 'ouvrables', 'ouvres', 'accrual', 'employed', 'france', 'bosse', 'bossé', 'et', 'demi', 'acquises', 'hours', 'time', 'been', 'ive', 'im']);
    if (words.includes('rtt') || !covers(words, new Set(half ? [at, at + 1, at + 2, at + 3] : [at, at + 1]), allowed) || !(months > 0 && months <= 120))
        return null;
    const days = months * 2.5;
    const {locale, _} = ctx;
    return reply('conges-acquis', {days}, fill(_('{days} days of leave'), {days: plainNumber(days, locale, 2)}), fill(_('{months} months of work, 2.5 days per month'), {months: plainNumber(months, locale)}));
}

/**
 * Reads a sentence (words, see phrasing.js) as a calculation of the body or the work, or null.
 *
 * @param {string[]} words
 * @param {object} ctx - {locale, _}
 */
export function evaluateBodyWork(words, ctx) {
    return heartRate(words, ctx) ?? metabolism(words, ctx) ?? oneRepMax(words, ctx) ?? calorieDeficit(words, ctx) ?? neededMark(words, ctx) ?? weightedAverage(words, ctx) ??
        markOnScale(words, ctx, false) ?? pay(words, ctx) ?? paidLeave(words, ctx);
}

/** A mark as a percentage ("14 sur 20 en pourcentage"), or null: the amounts read such a sentence as a part of a whole as well. */
export function evaluateMarkPercent(words, ctx) {
    return markOnScale(words, ctx, true);
}
