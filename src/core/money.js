// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Money asked in a sentence, worked out here (no currency is converted):
//   "120 TTC en HT", "50 HT à 5,5 %"              tax added or taken off (20 % by default)
//   "89 moins 15 %", "20% off 59.99"               a price after a discount
//   "45 sur 60 en %", "de 80 à 95"                 a part in percent, a change in percent
//   "87,50 à 4", "pourboire 15 % sur 64"           a bill shared, a tip
//   "prêt 200000 à 3,5 % sur 20 ans"               the monthly payment of a loan (before insurance)
//   "1000 à 3 % pendant 10 ans"                    savings with compound interest
//   "2,49 les 750 g au kg", "3 pour 12, 7 pour ?"  a price per kilo or litre, a rule of three
// The whole sentence must be understood: a word that is not one of these calculations' leaves it to
// the search. Pure: the language is given.

import {hasWord, onlyWords, onlyWordsOr} from './phrase.js';
import {formatMoney, plainNumber, unitOf} from './quantity.js';

const set = (...words) => new Set(words);
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (whole, name) => (Object.hasOwn(values, name) ? values[name] : whole));
const answer = (calc, fields, result, detail) => ({kind: 'calc', calc, answer: {calc, ...fields}, result, detail, full: `${detail} = ${result}`});

const isNumber = token => token?.type === 'num';
const isAmount = token => token?.type === 'num' || token?.type === 'pct';
const valueOf = token => token.v;
const wordOf = token => (token?.type === 'word' ? token.w : null);
const signOf = tokens => (tokens.some(token => token.type === 'cur') ? '€' : '');

// The numbers of a sentence, with where they stand.
const numbers = tokens => tokens.map((token, index) => ({token, index})).filter(({token}) => isNumber(token));

// The word after a token, the currency signs left out ("80 € HT": "ht").
function wordAfter(tokens, index) {
    for (let i = index + 1; i < tokens.length; i++) {
        if (tokens[i].type !== 'cur')
            return wordOf(tokens[i]);
    }
    return null;
}

const wordBefore = (tokens, index) => (index > 0 ? wordOf(tokens[index - 1]) : null);

// --- Tax -------------------------------------------------------------------------------------

const VAT_WORDS = set('remove', 'incl', 'vat', 'price', 'price', 'excluding', 'plus', 'included', 'combien', 'en', 'dans', 'inc', 'ex', 'vers', 'what', 's', 'combien', 'price', 'prix', 'le', 'included', 'inclus', 'comprise', 'compris', 'tax', 'without', 'with', 'add', 'remove', 'from', 'ajouter', 'retirer', 'enlever', 'soustraire', 'deduct', 'ajoute', 'enleve', 'retire', 'tva', 'vat', 'ht', 'ttc', 'hors', 'taxe', 'taxes', 'toutes', 'prix', 'montant', 'fait', 'excl', 'incl',
    'including', 'excluding', 'without', 'with', 'before', 'after', 'price', 'to', 'sur', 'on', 'taux', 'avant', 'sans', 'avec',
    'pour', 'tax', 'net', 'gross', 'brut', 'at', 'a', 'euros', 'taxable', 'convertir', 'convert', 'calcul', 'calculer', 'plus', 'is', 'what', 'quoi');
const VAT_CUES = set('tva', 'vat', 'ht', 'ttc');
const TAX_ASKED = set('without', 'excluding', 'included', 'including', 'incl', 'excl');
const EXCLUDING = set('ht', 'ex', 'excl', 'excluding', 'hors');
const INCLUDING = set('ttc', 'inc', 'incl', 'including');
const WITHOUT = set('sans', 'without', 'before', 'hors', 'excl', 'excluding', 'avant');

function tax(tokens, ctx) {
    if (!(hasWord(tokens, VAT_CUES) || hasWord(tokens, set('tax', 'taxe')) && hasWord(tokens, TAX_ASKED)) || !onlyWords(tokens, VAT_WORDS))
        return null;
    const percents = tokens.filter(token => token.type === 'pct');
    const list = numbers(tokens);
    // The rate: a percentage, or the number after "tva", "vat", "taux".
    let rate = percents.length === 1 ? percents[0].v : null;
    let amounts = list;
    if (rate === null) {
        // ("tva 5,5", "tva à 5.5", "vat at 5.5".)
        // (A rate is a number up to a hundred; "vat 360" is an amount.)
        const mark = list.find(({token: candidate, index}) => candidate.v <= 100 && ['tva', 'vat', 'taux'].includes(wordBefore(tokens, index)) ||
            ['a', 'at'].includes(wordBefore(tokens, index)) && ['tva', 'vat', 'taux'].includes(wordOf(tokens[index - 2])) && tokens[index + 1]?.type !== 'cur');
        if (mark) {
            rate = mark.token.v;
            amounts = list.filter(item => item !== mark);
        }
    }
    if (percents.length > 1 || amounts.length !== 1)
        return null;
    rate ??= 20;
    if (!(rate >= 0 && rate <= 100))
        return null;
    const {token, index} = amounts[0];
    const after = wordAfter(tokens, index);
    const before = wordBefore(tokens, index);
    let tag;
    // "price excluding VAT 80, plus 10% VAT": the plus adds the tax to an amount without it; "included" says the amount has it.
    const addsTax = hasWord(tokens, set('plus', 'add', 'ajouter', 'ajoute')) || tokens.some(other => other.type === 'op' && other.op === '+');
    const includes = hasWord(tokens, set('included', 'inclus', 'comprise', 'compris'));
    // "TTC → HT 330": the first is what the amount is, the second what is asked; "ht 19,99 ttc ?": the one before is the amount's.
    const arrow = tokens.findIndex(other => wordOf(other) === 'vers' || other.type === 'op' && other.op === '>');
    const sides = arrow > 0 ? [wordOf(tokens[arrow - 1]), wordOf(tokens[arrow + 1])] : [];
    if (includes && !EXCLUDING.has(after))
        tag = 'ttc';
    else if (addsTax && !INCLUDING.has(after))
        tag = 'ht';
    else if (INCLUDING.has(sides[0]) && EXCLUDING.has(sides[1]))
        tag = 'ttc';
    else if (EXCLUDING.has(sides[0]) && INCLUDING.has(sides[1]))
        tag = 'ht';
    else if (ctx.marked && (before === 'ht' || before === 'ttc') && (after === 'ht' || after === 'ttc') && before !== after && !['en', 'in', 'to'].includes(wordOf(tokens[index - 2]) ?? ''))
        tag = before;
    else if (EXCLUDING.has(after))
        tag = 'ht';
    else if (INCLUDING.has(after))
        tag = 'ttc';
    else if (before === 'ht')
        tag = 'ht';
    else if (before === 'ttc')
        tag = 'ttc';
    else if (hasWord(tokens, WITHOUT) || hasWord(tokens, set('remove', 'retirer', 'enlever', 'enleve', 'retire', 'soustraire', 'deduct')))
        tag = 'ttc';
    else
        tag = 'ht';
    const {locale, _} = ctx;
    const sign = signOf(tokens);
    const [ht, ttc] = tag === 'ht' ? [token.v, token.v * (1 + rate / 100)] : [token.v / (1 + rate / 100), token.v];
    const detail = fill(_('{ht} excl. VAT + {rate} % VAT = {ttc} incl. VAT'), {ht: formatMoney(ht, locale, sign), rate: plainNumber(rate, locale), ttc: formatMoney(ttc, locale, sign)});
    const result = tag === 'ht' ? fill(_('{amount} incl. VAT'), {amount: formatMoney(ttc, locale, sign)}) : fill(_('{amount} excl. VAT'), {amount: formatMoney(ht, locale, sign)});
    return answer('tva', {ht, ttc}, result, detail);
}

// --- A discount ------------------------------------------------------------------------------

const DISCOUNT_WORDS = set('final', 'finale', 'truc', 'chose', 'article', 'objet', 'produit', 'item', 'si', 'je', 'retire', 'paie', 'paye', 'combien', 'ca', 'fait', 'enleve', 'retirer', 'minus', 'coupe', 'reduc', 'reductions', 'with', 'for', 'at', 'remise', 'reduction', 'solde', 'soldee', 'soldes', 'off', 'discount', 'less', 'apres', 'after', 'prix', 'price',
    'avec', 'sur', 'on', 'a', 'de', 'of', 'minus', 'moins', 'sale', 'rabais', 'promo', 'promotion', 'deduit', 'deduct', 'with', 'for', 'at',
    'get', 'take', 'taken', 'after', 'apres', 'soit', 'cest', 'combien', 'coute', 'cost', 'costs', 'now', 'maintenant');
const DISCOUNT_CUES = set('retire', 'retirer', 'enleve', 'coupe', 'reduc', 'remise', 'reduction', 'solde', 'soldee', 'soldes', 'off', 'discount', 'less', 'minus', 'moins', 'sale', 'rabais', 'promo');

function discount(tokens, ctx) {
    const list = tokens.filter(token => token.type === 'num');
    const percents = tokens.filter(token => token.type === 'pct');
    // The sign before the percentage ("120 - 30 %", "-15 % sur 200") or a word that says it.
    const at = tokens.indexOf(percents[0]);
    const signed = tokens[at - 1]?.type === 'op' && tokens[at - 1].op === '-';
    // (With the sign, a word that names the article is allowed: "jean à 65 euros -25%".)
    if (list.length !== 1 || percents.length !== 1 || !onlyWordsOr(tokens, DISCOUNT_WORDS, signed ? 1 : 0))
        return null;
    if (!signed && !hasWord(tokens, DISCOUNT_CUES))
        return null;
    const amount = list[0].v;
    const value = amount * (1 - percents[0].v / 100);
    if (percents[0].v > 100)
        return null;
    const {locale, _} = ctx;
    const sign = signOf(tokens);
    const detail = fill(_('{amount} − {rate} %'), {amount: formatMoney(amount, locale, sign), rate: plainNumber(percents[0].v, locale)});
    return answer('remise', {value}, formatMoney(value, locale, sign), detail);
}

// --- A part in percent, a change in percent --------------------------------------------------

// The numbers of a sentence; a percentage that is the second one is one too ("from 60 to 48 percent").
function numbersOrLastPercent(tokens) {
    const list = tokens.filter(token => token.type === 'num');
    const percents = tokens.filter(token => token.type === 'pct');
    return percents.length === 1 && list.length === 1 && tokens.indexOf(percents[0]) > tokens.indexOf(list[0]) ? [list[0], percents[0]] : list;
}

const PERCENT_ASKED = set('cent', 'pourcents', '%', 'pourcentage', 'pourcent', 'percent', 'percentage', 'pct', 'part', 'proportion');
const PART_WORDS = set('eu', 'ai', 'est', 'quel', 'quelle', 'combien', 'correspond', 'correspondent', 'quoi', 'rapport', 'par', 'a', 'combien', 'de', 'pourcents', 'pourcentages', 'is', 'what', 'of', 'sur', 'de', 'dans', 'of', 'out', 'quel', 'quelle', 'what', 'is', 'as', 'en', 'in', 'combien', 'fait', 'part', 'proportion',
    '%', 'pourcentage', 'pourcent', 'percent', 'percentage', 'pct', 'pourcents', 'cent', 'pour', 'represente', 'represent');

function part(tokens, ctx) {
    // "18 out of 24 percent": the last number is followed by the word, which the cutting made a percentage.
    const list = numbersOrLastPercent(tokens);
    const asked = hasWord(tokens, PERCENT_ASKED) || tokens.some(token => token.type === 'pct');
    if (list.length !== 2 || !asked || !onlyWords(tokens, PART_WORDS) || tokens.filter(token => token.type === 'pct').length > 1)
        return null;
    // The word that joins the two numbers: "45 sur 60", "30 of 120", "12 est quel pourcentage de 80" ("de 80 à 95" is a change).
    const between = tokens.slice(tokens.indexOf(list[0]) + 1, tokens.indexOf(list[1])).filter(token => token.type === 'word').map(token => token.w);
    // "par rapport à" joins them like "sur".
    if (between.includes('rapport'))
        between.push('sur');
    const askedWhole = (between.includes('is') || between.includes('est') || between.includes('represente')) && tokens.some(token => token.type === 'word' && ['of', 'de'].includes(token.w) && tokens.indexOf(token) < tokens.indexOf(list[0]));
    if (!(between.some(word => ['sur', 'dans', 'of', 'out', 'de'].includes(word)) || askedWhole) || between.some(word => ['a', 'to', 'et', 'and'].includes(word) && !between.includes('rapport')) || list[1].v === 0)
        return null;
    // "what percent of 80 is 20": the whole comes first.
    const reversed = (between.includes('is') || between.includes('est') || between.includes('represente')) && tokens.findIndex(token => token.type === 'word' && ['of', 'de'].includes(token.w)) < tokens.indexOf(list[0]) && tokens.findIndex(token => token.type === 'word' && ['of', 'de'].includes(token.w)) >= 0;
    if (reversed)
        list.reverse();
    const percent = list[0].v / list[1].v * 100;
    const {locale, _} = ctx;
    const detail = fill(_('{part} of {whole}'), {part: plainNumber(list[0].v, locale), whole: plainNumber(list[1].v, locale)});
    return answer('part-pourcentage', {percent}, `${plainNumber(percent, locale)} %`, detail);
}

const CHANGE_WORDS = set('puis', 'then', 'mon', 'ma', 'mes', 'loyer', 'salaire', 'rent', 'salary', 'est', 'suis', 'tarif', 'facture', 'quoi', 'pourcentage', 'evolution', 'en', 'de', 'a', 'passer', 'passe', 'passage', 'vers', 'prix', 'price', 'went', 'goes', 'combien', 'augmente', 'diminue', 'monte', 'baisse', 'in', 'evolution', 'variation', 'hausse', 'baisse', 'augmentation', 'diminution', 'increase', 'decrease', 'change',
    'percent', 'percentage', 'pourcentage', '%', 'taux', 'entre', 'between', 'from', 'to', 'et', 'and', 'combien', 'en', 'de', 'a',
    'pct', 'pourcent', 'rise', 'drop', 'growth', 'croissance', 'reduction');
const CHANGE_ASKED = set('passe', 'passer', 'puis', 'then', 'evolution', 'variation', 'hausse', 'baisse', 'augmentation', 'diminution', 'increase', 'decrease', 'change',
    'percent', 'percentage', 'pourcentage', '%', 'taux', 'rise', 'drop', 'growth', 'croissance', 'pct', 'pourcent');

function change(tokens, ctx) {
    const list = numbersOrLastPercent(tokens);
    if (list.length !== 2 || !onlyWords(tokens.filter(token => !(token.type === 'op' && ['-', '>'].includes(token.op))), CHANGE_WORDS) || hasWord(tokens, set('of', 'sur', 'out', 'is')))
        return null;
    const first = tokens.find(token => token.type !== 'cur');
    const opening = first?.type === 'word' && ['de', 'from', 'entre', 'between'].includes(first.w);
    const arrow = tokens.some(token => token.type === 'op' && token.op === '>');
    if (!(opening || arrow || hasWord(tokens, CHANGE_ASKED)) || list[0].v === 0)
        return null;
    // Percent signs of the last number only: "from 60 to 48 percent".
    if (tokens.some(token => token.type === 'pct' && token !== list[1]))
        return null;
    const percent = (list[1].v - list[0].v) / list[0].v * 100;
    const {locale, _} = ctx;
    const detail = fill(_('from {from} to {to}'), {from: plainNumber(list[0].v, locale), to: plainNumber(list[1].v, locale)});
    return answer('evolution', {percent}, `${percent > 0 ? '+' : ''}${plainNumber(percent, locale)} %`, detail);
}

// --- A bill shared, a tip --------------------------------------------------------------------

const SHARE_WORDS = set('sur', 'repartir', 'copains', 'amis', 'potes', 'collegues', 'friends', 'coloc', 'colocation', 'coloc', 'on', 'est', 'shared', 'how', 'much', 'if', 'on', 'est', 'fait', 'chacun', 'chacune', 'each', 'paie', 'paye', 'pay', 'pays', 'combien', 'ca', 'l', 'lorsque', 'when', 'les', 'tous', 'by', 'partager', 'partage', 'diviser', 'divise', 'divisee', 'par', 'entre', 'pour', 'a', 'en', 'between', 'among', 'split',
    'divide', 'share', 'bill', 'addition', 'of', 'ways', 'personnes', 'personne', 'people', 'persons', 'each', 'chacun', 'pers', 'for',
    'facture', 'note', 'total', 'per', 'person', 'partageons', 'diviser', 'divided', 'by', 'repartir', 'groupe');
// What is shared when nothing else says so: "loyer 1350 à 3". An amount with decimals or a currency sign needs none.
const MONEY_LABELS = set('coloc', 'colocation', 'charges', 'loyers', 'pot', 'cagnotte', 'courses', 'loyer', 'cadeau', 'addition', 'note', 'facture', 'courses', 'resto', 'restaurant', 'repas', 'voyage', 'location', 'gift',
    'rent', 'bill', 'dinner', 'lunch', 'trip', 'pizza', 'taxi', 'essence', 'hotel', 'vacances', 'soiree', 'anniversaire', 'mariage', 'budget', 'depense',
    'depenses', 'charges', 'cout', 'cost', 'total', 'montant', 'sejour', 'weekend', 'cagnotte', 'apero', 'barbecue', 'gateau', 'cadeaux', 'billets',
    'tickets', 'petit-dejeuner', 'breakfast', 'cafe', 'courses');
const SHARE_CUES = set('copains', 'amis', 'potes', 'collegues', 'friends', 'coloc', 'colocation', 'chacun', 'chacune', 'paie', 'paye', 'shared', 'sharing', 'partager', 'partage', 'diviser', 'divise', 'divisee', 'split', 'divide', 'share', 'bill', 'addition', 'personnes',
    'personne', 'people', 'persons', 'ways', 'divided', 'repartir', 'pers', 'person', 'among', 'between', 'entre', 'facture');

function shareBill(tokens, ctx) {
    const list = tokens.filter(token => token.type === 'num');
    if (list.length !== 2 || tokens.some(token => token.type === 'pct' || token.type === 'qty' || token.type === 'dur'))
        return null;
    const cued = hasWord(tokens, SHARE_CUES) || tokens.some((token, i) => token.w === 'on' && tokens[i + 1]?.w === 'est');
    // The amount first, the people after; with a word that says it, the larger is the amount ("on est 9, l'addition fait 423").
    const [first, second] = list.map(token => token.v);
    const [amount, people] = cued && first < second && Number.isInteger(first) && first >= 2 ? [second, first] : [first, second];
    if (!Number.isInteger(people) || people < 2 || people > 1000 || !(amount > 0))
        return null;
    const words = tokens.filter(token => token.type === 'word').map(token => token.w);
    // Without a word that says it: "87,50 à 4", "loyer 1350 à 3", "coloc 1 450 de loyer à 3": the amount is the larger, the last
    // number follows "à", and every word is the name of what is shared.
    const plain = tokens.filter(token => token.type !== 'cur');
    const last = plain.indexOf(list[1]);
    const named = words.some(word => MONEY_LABELS.has(word)) || tokens.some(token => token.type === 'cur') || !Number.isInteger(amount);
    const bare = last >= 2 && wordOf(plain[last - 1]) === 'a' && plain.indexOf(list[0]) < last - 1 && amount >= people * 2 && named &&
        words.length <= 5 && onlyWords(tokens, new Set([...MONEY_LABELS, 'a']));
    if (!(cued && onlyWords(tokens, new Set([...SHARE_WORDS, ...MONEY_LABELS])) || bare))
        return null;
    const value = amount / people;
    const {locale, _} = ctx;
    const sign = signOf(tokens);
    return answer('partage', {value}, fill(_('{amount} each'), {amount: formatMoney(value, locale, sign)}),
        fill(_('{amount} for {people} people'), {amount: formatMoney(amount, locale, sign), people}));
}

const TIP_WORDS = set('service', 'plus', 'for', 'at', 'tip', 'on', 'je', 'laisse', 'to', 'mets', 'donne', 'give', 'leave', 'how', 'much', 'ajouter', 'add', 'ajoute', 'pourboire', 'tip', 'gratuity', 'laisser', 'de', 'sur', 'pour', 'addition', 'avec', 'on', 'of', 'with', 'how', 'much', 'is',
    'a', 'combien', 'restaurant', 'bill', 'note', 'resto', 'total', 'montant', 'facture', 'leave', 'cent', 'percent', 'check', 'meal', 'repas');
const TIP_CUES = set('service', 'pourboire', 'tip', 'gratuity', 'laisser', 'leave');

function tip(tokens, ctx) {
    const list = tokens.filter(token => token.type === 'num');
    const percents = tokens.filter(token => token.type === 'pct');
    if (list.length !== 1 || percents.length !== 1 || !hasWord(tokens, TIP_CUES) || !onlyWords(tokens, TIP_WORDS))
        return null;
    const amount = list[0].v;
    const rate = percents[0].v;
    const {locale, _} = ctx;
    const sign = signOf(tokens);
    const tipValue = amount * rate / 100;
    return answer('pourboire', {tip: tipValue, total: amount + tipValue}, formatMoney(tipValue, locale, sign),
        fill(_('tip {rate} % on {amount} · total {total}'), {rate: plainNumber(rate, locale), amount: formatMoney(amount, locale, sign), total: formatMoney(amount + tipValue, locale, sign)}));
}

// --- A loan, savings -------------------------------------------------------------------------

const LOAN_WORDS = set('paie', 'paye', 'immo', 'prêt', 'pret', 'je', 'veux', 'pendant', 'immo', 'immobilier', 'conso', 'duree', 'capital', 'mensualite', 'sur', 'taux', 'pour', 'a', 'de', 'rembourse', 'remboursement', 'mensuel', 'mensuels', 'car', 'je', 'j', 'vais', 'dois', 'payer', 'repay', 'faire', 'pret', 'mensualite', 'mensualites', 'emprunt', 'emprunter', 'credit', 'loan', 'mortgage', 'borrow', 'monthly', 'payment',
    'payments', 'taux', 'duree', 'par', 'mois', 'combien', 'a', 'sur', 'pour', 'de', 'over', 'for', 'at', 'rate', 'term', 'of', 'month', 'per',
    'immobilier', 'conso', 'auto', 'rembourser', 'pay', 'much', 'how', 'interest', 'interets', 'euros', 'montant', 'capital', 'k');
const LOAN_CUES = set('rembourse', 'remboursement', 'repay', 'pret', 'mensualite', 'mensualites', 'emprunt', 'emprunter', 'credit', 'loan', 'mortgage', 'borrow', 'payment',
    'payments', 'rembourser');
// A rate and a term, and nothing about putting money aside: "taux 1,9% durée 84 mois capital 22 500 €".
const SAVING_CUES = set('versement', 'versements', 'epargne', 'epargner', 'placer', 'place', 'placement', 'livret', 'savings', 'save', 'invest', 'invested', 'compound', 'interets', 'composes', 'mets', 'mettre');
const rateAndTerm = tokens => hasWord(tokens, set('taux', 'rate')) && hasWord(tokens, set('duree', 'term')) && !hasWord(tokens, SAVING_CUES);
// "combien par mois pour 10000 à 0 % sur 2 ans".
const askedPerMonth = tokens => tokens.some((token, i) => token.w === 'combien' && tokens[i + 1]?.w === 'par' && tokens[i + 2]?.w === 'mois');

// The term of a loan or of savings, in months: a quantity of years or months.
function termOf(tokens) {
    // (A deposit "300 a month" is a quantity of one month right after a number: not the term.)
    const found = tokens.filter((token, index) => token.type === 'qty' && token.unit.kind === 'time' && [31536000, 2592000].includes(token.unit.size) &&
        !(token.v === 1 && token.unit.size === 2592000 && isNumber(tokens[index - 1])));
    return found.length === 1 ? found[0].v * (found[0].unit.size === 31536000 ? 12 : 1) : null;
}

// The rate: a percentage, or the number after "taux", "rate", "at".
function rateOf(tokens) {
    const percents = tokens.filter(token => token.type === 'pct');
    if (percents.length === 1)
        return percents[0].v;
    const at = tokens.findIndex(token => token.type === 'word' && ['taux', 'rate'].includes(token.w));
    return at >= 0 && isNumber(tokens[at + 1]) ? tokens[at + 1].v : null;
}

function loan(tokens, ctx) {
    if (!(hasWord(tokens, LOAN_CUES) || askedPerMonth(tokens) || rateAndTerm(tokens)) || !onlyWords(tokens, LOAN_WORDS))
        return null;
    const months = termOf(tokens);
    const rate = rateOf(tokens);
    const rateAt = tokens.findIndex(token => token.type === 'word' && ['taux', 'rate'].includes(token.w));
    const amounts = tokens.filter((token, index) => token.type === 'num' && !(rateAt >= 0 && index === rateAt + 1));
    if (months === null || rate === null || amounts.length !== 1 || months <= 0 || months > 1200 || !(rate >= 0 && rate < 100) || amounts[0].v <= 0)
        return null;
    const principal = amounts[0].v;
    const monthlyRate = rate / 1200;
    const monthly = monthlyRate === 0 ? principal / months : principal * monthlyRate / (1 - (1 + monthlyRate) ** -months);
    const interest = monthly * months - principal;
    const {locale, _} = ctx;
    const sign = signOf(tokens);
    // "capital 25000 taux 2,5 % durée 12 ans" is a loan or savings: nothing says which, so both are said.
    const unsure = !(hasWord(tokens, LOAN_CUES) || askedPerMonth(tokens));
    const saved = unsure ? savings(tokens, ctx, true) : null;
    return {...answer('pret', {monthly, interest_total: interest}, fill(_('{amount} a month'), {amount: formatMoney(monthly, locale, sign)}),
        fill(_('interest {interest} over {months} months, before insurance'), {interest: formatMoney(interest, locale, sign), months: plainNumber(months, locale, 1)})),
        ...saved ? {also: [saved.answer]} : {}};
}

const SAVINGS_WORDS = set('depart', 'au', 'start', 'initial', 'initialement', 'assurance', 'vie', 'plus', 'rendement', 'pour', 'ca', 'quoi', 'plus', 'monthly', 'rapporte', 'si', 'je', 'mets', 'mettre', 'verse', 'verser', 'depose', 'deposer', 'duree', 'versements', 'mensuel', 'aurai', 'aurais', 'j', 'invested', 'invests', 'have', 'get', 'ill', 'got', 'avoir', 'obtenir', 'obtiens', 'recevrai', 'toucher', 'epargne', 'epargner', 'placer', 'place', 'places', 'placement', 'livret', 'capital', 'interets', 'composes', 'savings',
    'save', 'invest', 'compound', 'interest', 'pendant', 'sur', 'for', 'over', 'a', 'par', 'mois', 'month', 'per', 'avec', 'with', 'de', 'at',
    'combien', 'vaut', 'worth', 'become', 'devient', 'apres', 'after', 'ans', 'years', 'monthly', 'mensuel', 'mensuels', 'versements', 'versement',
    'deposit', 'deposits', 'taux', 'rate', 'and', 'plus', 'en', 'euros', 'investissement', 'investi', 'investis', 'investir', 'an', 'year', 'sans',
    'chaque', 'each', 'every', 'sera', 'will', 'mensuelle', 'mensuelles', 'rapporte', 'earn', 'earns', 'gain', 'gagne', 'bank', 'banque');

function savings(tokens, ctx, ambiguous = false) {
    if (!onlyWords(tokens, SAVINGS_WORDS) || !ambiguous && (hasWord(tokens, LOAN_CUES) || askedPerMonth(tokens) || rateAndTerm(tokens)))
        return null;
    const months = termOf(tokens);
    const rate = rateOf(tokens);
    if (months === null || rate === null || months <= 0 || months > 1200 || !(rate >= 0 && rate < 100))
        return null;
    // The numbers that are not the term, not the rate: a deposit "par mois" or "a month", or the capital.
    let capital = 0;
    let monthly = 0;
    let capitals = 0;
    let deposits = 0;
    tokens.forEach((token, index) => {
        if (token.type !== 'num')
            return;
        // (A currency sign after the number does not count.)
        const rest = tokens.slice(index + 1).filter(other => other.type !== 'cur');
        const next = rest[0];
        const monthWord = wordOf(next) === 'par' && wordOf(rest[1]) === 'mois' || wordOf(next) === 'per' && wordOf(rest[1]) === 'month' ||
            next?.type === 'qty' && next.v === 1 && next.unit.size === 2592000 || wordOf(next) === 'a' && wordOf(rest[1]) === 'month' ||
            wordOf(next) === 'chaque' && wordOf(rest[1]) === 'mois' || ['monthly', 'mensuel'].includes(wordOf(next)) || next?.type === 'op' && next.op === '/' && ['mois', 'month'].includes(wordOf(rest[1]));
        if (monthWord) {
            monthly = token.v;
            deposits++;
        } else {
            capital = token.v;
            capitals++;
        }
    });
    // "épargne mensuelle 150 €": the only number is what is put aside each month.
    if (deposits === 0 && capitals === 1 && hasWord(tokens, set('mensuelle', 'mensuel', 'mensuels', 'monthly', 'mensuelles'))) {
        monthly = capital;
        capital = 0;
        capitals = 0;
        deposits = 1;
    }
    if (capitals > 1 || deposits > 1 || capitals + deposits === 0)
        return null;
    // Deposits at the end of each month, at the monthly rate equivalent to the yearly one.
    const years = months / 12;
    const monthlyRate = (1 + rate / 100) ** (1 / 12) - 1;
    const grown = capital * (1 + rate / 100) ** years;
    const deposited = monthly === 0 ? 0 : monthlyRate === 0 ? monthly * months : monthly * (((1 + monthlyRate) ** months - 1) / monthlyRate);
    const final = grown + deposited;
    const {locale, _} = ctx;
    const sign = signOf(tokens);
    const paid = capital + monthly * months;
    return answer('epargne', {final}, formatMoney(final, locale, sign),
        fill(_('{paid} paid in, {interest} of interest, at {rate} % over {years} years'), {paid: formatMoney(paid, locale, sign), interest: formatMoney(final - paid, locale, sign),
            rate: plainNumber(rate, locale), years: plainNumber(years, locale, 1)}));
}

// --- A price per kilo or litre, a rule of three ----------------------------------------------

const UNIT_PRICE_WORDS = set('ca', 'fait', 'prend', 'les', 'pour', 'au', 'le', 'prix', 'du', 'per', 'for', 'price', 'kilo', 'kilos', 'kg', 'litre', 'litres', 'l', 'liter',
    'liters', 'de', 'la', 'the', 'a', 'combien', 'coute', 'cost', 'costs', 'unitaire', 'unit', 'each', 'chaque', 'one', 'un', 'une', 'is', 'what');
const UNIT_PRICE_ASKED = set('au', 'le', 'per', 'prix', 'price', 'du', 'unitaire', 'unit', 'les');

function unitPrice(tokens, ctx) {
    const list = tokens.filter(token => token.type === 'num');
    const sizes = tokens.filter(token => token.type === 'qty' && ['mass', 'volume'].includes(token.unit.kind));
    // A word or two that name the article ("bouteille", "paquet") are allowed.
    const labels = tokens.filter(token => token.type === 'word' && !UNIT_PRICE_WORDS.has(token.w) && onlyWords([token], set()) === false);
    if (list.length !== 1 || sizes.length !== 1 || tokens.some(token => token.type === 'pct' || token.type === 'dur') || labels.length > 2 ||
        labels.some(token => !/^\p{L}/u.test(token.w)) || !(hasWord(tokens, UNIT_PRICE_ASKED) || tokens.some(sign => sign.type === 'cur') || tokens.some(token => token.type === 'op' && ['/', '>'].includes(token.op))))
        return null;
    const quantity = sizes[0].v * sizes[0].unit.size;
    // What it is counted per: the unit named by a word ("au kg", "per litre"), of the same kind as the quantity.
    const target = tokens.map(token => (token.type === 'word' ? unitOf(token.w) : null)).find(unit => unit?.kind === sizes[0].unit.kind);
    // "2,40 les 1,5 L": with nothing else said, the price of a kilo or of a litre.
    // (A unit of another kind named in the sentence is a mistake: a mass counted per litre.)
    const other = tokens.some(token => token.type === 'word' && ['mass', 'volume'].includes(unitOf(token.w)?.kind) && unitOf(token.w).kind !== sizes[0].unit.kind);
    const named = other ? null : target ?? (hasWord(tokens, set('les')) || tokens.some(token => token.type === 'cur') ? {size: 1} : null);
    if (!named || !(quantity > 0))
        return null;
    const value = list[0].v / quantity * named.size;
    const {locale, _} = ctx;
    const sign = signOf(tokens);
    const per = sizes[0].unit.kind === 'mass' ? _('kg') : _('litre');
    return answer('prix-unitaire', {value}, fill(_('{amount} per {unit}'), {amount: formatMoney(value, locale, sign), unit: per}),
        fill(_('{price} for {quantity}'), {price: formatMoney(list[0].v, locale, sign), quantity: `${plainNumber(sizes[0].v, locale)} ${sizes[0].unit.name}`}));
}

function ruleOfThree(tokens, ctx) {
    // Three numbers (what they are measured in does not matter) and the unknown, "?" or "combien".
    // "6:9 = 14:?": a ratio is two numbers.
    const ratio = tokens.filter(token => token.type === 'ratio');
    const plain = tokens.filter(token => token.type === 'num' || token.type === 'qty' || token.type === 'dur');
    if (ratio.length > 0 && plain.length !== 1)
        return null;
    const list = ratio.length === 1 && plain.length === 1 ? [{type: 'num', v: ratio[0].a}, {type: 'num', v: ratio[0].b}, plain[0]] : plain;
    if (list.length !== 3 || tokens.some(token => token.type === 'pct' || token.type === 'dims' || token.type === 'date') || ratio.length > 1)
        return null;
    const connectors = tokens.filter((token, i) => token.type === 'word' && ['pour', 'for', 'coutent', 'coute', 'cost', 'costs', 'covers', 'cover', 'couvre', 'parcourt', 'makes', 'sur', 'donc'].includes(token.w) ||
        token.type === 'word' && ['est', 'is'].includes(token.w) && ['a', 'to'].includes(wordOf(tokens[i + 1])) ||
        token.type === 'word' && token.w === 'is' && wordOf(tokens[i + 1]) === 'to' || token.type === 'op' && ['=', '>'].includes(token.op) || token.type === 'word' && token.w === 'vers').length;
    // "pour 6 personnes si 250 g pour 4": what follows "si" is what is known, the question came first.
    const condition = tokens.findIndex(token => token.type === 'word' && ['si', 'if', 'sachant', 'given'].includes(token.w));
    if (condition > tokens.indexOf(list[0]))
        return null;
    // "pour 6 personnes ... 200 g pour 4": a pair of counts with a quantity between is the business of the recipe, which reads the order.
    const peopleWords = set('personnes', 'personne', 'people', 'persons', 'person', 'servings', 'serving', 'portions', 'portion', 'convives', 'guests', 'pers', 'ppl');
    const recipeWordAfter = tokens.slice(tokens.indexOf(list[0])).some(token => token.type === 'word' && ['recette', 'recettes', 'recipe', 'recipes', 'uses', 'utilise'].includes(token.w));
    if (recipeWordAfter && tokens.some(token => token.type === 'word' && peopleWords.has(token.w)) && ['pour', 'for'].includes(wordOf(tokens[tokens.indexOf(list[0]) - 1]) ?? '') && ['pour', 'for'].includes(wordOf(tokens[tokens.indexOf(list[2]) - 1]) ?? ''))
        return null;
    const asked = hasWord(tokens, set('inconnue', 'combien', 'how', 'regledetrois'));
    const kindOf = token => (token.type === 'qty' ? token.unit.kind + token.unit.name : token.type === 'dur' ? 'time' : null);
    const sameKind = kindOf(list[0]) !== null && kindOf(list[0]) === kindOf(list[2]) && kindOf(list[0]) !== kindOf(list[1]);
    if (connectors < 2 && !(connectors >= 1 && asked) && !(hasWord(tokens, set('coutent', 'coute', 'cost', 'costs')) && list.length === 3) && !(asked && sameKind) || tokens.length > 16)
        return null;
    // (A duration asked or given on its own is in minutes: "7 pages in 14 minutes, how long for 30 pages" is 60.)
    const alone = list[1].type === 'dur' && list[0].type !== 'dur' && list[2].type !== 'dur';
    const [a, b, c] = list.map(token => (token.type === 'dur' ? token.seconds / (alone ? 60 : 1) : token.v));
    // "3 pour 12, 7 pour ?": the third number starts a pair, whose other half is asked. "250 g pour 4
    // personnes, pour 6": the third follows its own "pour", and the asked one goes with the first.
    const before = tokens[tokens.indexOf(list[2]) - 1];
    const joined = before?.type === 'word' && ['pour', 'for', 'vers'].includes(before.w) || before?.type === 'op' && ['=', '>'].includes(before.op);
    const costs = hasWord(tokens, set('coutent', 'coute', 'cost', 'costs'));
    // What the first number is measured in: when the third is in the same unit, the asked one goes with the second.
    // (A number may carry a noun instead of a unit: "6 œufs pour 4 personnes, combien pour 10".)
    const nounAfter = token => {
        const at = tokens.indexOf(token);
        const next = at >= 0 ? tokens[at + 1] : null;
        return next?.type === 'word' && !['pour', 'for', 'vers', 'est', 'is', 'a', 'to', 'alors', 'then', 'coutent', 'coute', 'cost', 'costs', 'inconnue', 'combien', 'how', 'virgule', 'comme', 'as', 'de', 'in', 'en', 'si', 'if'].includes(next.w) ? next.w : null;
    };
    // ("pour 4 personnes ... pour 6": two numbers that follow a "pour" are of the same kind.)
    const afterFor = token => ['pour', 'for'].includes(wordOf(tokens[tokens.indexOf(token) - 1]) ?? '') ? 'pour' : null;
    const unitOfToken = token => (token.type === 'qty' ? token.unit.kind + token.unit.name : token.type === 'dur' ? 'time' : nounAfter(token) ?? afterFor(token));
    const marked = hasWord(tokens, set('inconnue', 'combien', 'how', 'much'));
    let withThird;
    if (costs)
        withThird = true;
    else if (afterFor(list[0]) && afterFor(list[2]))
        withThird = true;
    else if (unitOfToken(list[0]) !== null)
        withThird = unitOfToken(list[0]) === unitOfToken(list[2]);
    else
        withThird = marked || !joined;
    const value = withThird ? b * c / a : a * c / b;
    if (!Number.isFinite(value) || a === 0 && withThird || b === 0 && !withThird)
        return null;
    const {locale, _} = ctx;
    return answer('regle-de-trois', {value}, plainNumber(value, locale, 4),
        withThird ? fill(_('{a} for {b}, {c} for ?'), {a: plainNumber(a, locale), b: plainNumber(b, locale), c: plainNumber(c, locale)})
            : fill(_('? for {c}, {a} for {b}'), {a: plainNumber(a, locale), b: plainNumber(b, locale), c: plainNumber(c, locale)}));
}

/**
 * Reads tokens (quantity.js) as one of the calculations on money, or null.
 *
 * @param {object[]} tokens
 * @param {object} ctx - {locale, _}
 */
export function evaluateMoney(tokens, context) {
    const ctx = {...context, marked: tokens.some(token => token.type === 'word' && token.w === 'inconnue')};
    // A "?" or a pause says nothing, except to a rule of three.
    // "18/24" next to a word that asks for a percentage is two numbers joined by "sur".
    const fraction = tokens.some(token => token.type === 'word' && /^\d+\/\d+$/.test(token.w)) && hasWord(tokens, PERCENT_ASKED);
    const bare = tokens.filter(token => !(token.type === 'word' && ['inconnue', 'virgule'].includes(token.w))).flatMap(token => {
        const parts = fraction && token.type === 'word' ? /^(\d+)\/(\d+)$/.exec(token.w) : null;
        return parts ? [{type: 'num', v: Number(parts[1]), parts: [parts[1]]}, {type: 'word', w: 'sur'}, {type: 'num', v: Number(parts[2]), parts: [parts[2]]}] : [token];
    });
    return tax(bare, ctx) ?? loan(bare, ctx) ?? tip(bare, ctx) ?? discount(bare, ctx) ?? savings(bare, ctx) ??
        unitPrice(bare, ctx) ?? ruleOfThree(tokens, ctx) ?? shareBill(bare, ctx) ?? part(bare, ctx) ?? change(bare, ctx);
}

export {isAmount, valueOf};
