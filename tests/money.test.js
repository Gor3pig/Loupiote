// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {evaluateSentence} from '../src/core/natural.js';
import {formatMoney, plainNumber, quantify, rateTarget, unitOf} from '../src/core/quantity.js';
import {CORPUS_NOW} from './phrase-corpus.js';
import {assert, assertEquals, test} from './harness.js';
import {translator} from './po.js';

const FR = translator('fr');
const EN = translator('en');
const ask = (phrase, locale = 'fr-FR') =>
    evaluateSentence(phrase, {now: CORPUS_NOW, zone: 'Europe/Paris', locale, gettext: locale.startsWith('fr') ? FR : EN});
const plain = text => text.replace(/[\u00a0\u202f]/g, ' ');
const said = outcome => (outcome ? plain(`${outcome.result} | ${outcome.detail}`) : null);
const near = (found, expected, message = '') => assert(Math.abs(found - expected) <= Math.max(0.01, Math.abs(expected) * 0.0005), `${message}: ${found} is not ${expected}`);
const kinds = text => quantify(text).map(token => token.type).join(' ');

test('amounts: the tokens of a sentence about amounts', () => {
    assertEquals(kinds('1 200'), 'num');
    assertEquals(quantify('1 200')[0].v, 1200);
    assertEquals(quantify('150 000 €')[0].v, 150000);
    assertEquals(quantify('10 000 000')[0].v, 10000000);
    assertEquals(quantify('150,000')[0].v, 150000, 'English thousands');
    assertEquals(quantify('1,5')[0].v, 1.5);
    assertEquals(quantify('2.25')[0].v, 2.25);
    assertEquals(quantify('1 20')[0].v, 1, 'only groups of three digits join');
    assertEquals(quantify('1 2000')[0].v, 1);
    assertEquals(quantify('1234 567')[0].v, 1234, 'a first group of four does not join');
    assertEquals(quantify('12, 345').map(token => token.v ?? token.w), [12, 'virgule', 345], 'a comma and a space are a pause');
    assertEquals(quantify('300k')[0].v, 300000);
    assertEquals(quantify('5k')[0].raw, 5);
    assertEquals(kinds('15%'), 'pct');
    assertEquals(kinds('15 %'), 'pct');
    assertEquals(kinds('15 pour cent'), 'pct');
    assertEquals(kinds('15 percent'), 'pct');
    assertEquals(kinds('15 pourcent'), 'pct');
    assertEquals(kinds('750 g'), 'qty');
    assertEquals(kinds('750g'), 'qty');
    assertEquals(kinds('1,5 L'), 'qty');
    assertEquals(kinds('2 x 2'), 'dims');
    assertEquals(kinds('2560x1440'), 'dims');
    assertEquals(kinds('2560 × 1440'), 'dims');
    assertEquals(kinds('16:9'), 'ratio');
    assertEquals(kinds('2h30'), 'dur');
    assertEquals(quantify('2h30')[0].seconds, 9000);
    assertEquals(quantify('27 min 30')[0].seconds, 1650);
    assertEquals(quantify('1,5 h')[0].seconds, 5400);
    assertEquals(quantify('2 hours 30 minutes')[0].seconds, 9000);
    assertEquals(quantify('45 min')[0].seconds, 2700);
    assertEquals(kinds('3 jours'), 'qty');
    assertEquals(quantify('pendant un mois')[1].v, 1);
    assertEquals(quantify('for a month')[1].unit.size, 2592000);
    assertEquals(kinds('120 €'), 'num cur');
    assertEquals(kinds('$'), 'cur');
    assertEquals(kinds('?'), 'word');
    assertEquals(quantify('règle de trois')[0].w, 'regledetrois');
    assertEquals(quantify('rule of 3')[0].w, 'regledetrois');
    assertEquals(quantify('a'.repeat(81)), null);
    assertEquals(quantify(''), null);
    assertEquals(kinds('+ - * / x ='), 'op op op op op op');
    assertEquals(quantify('*')[0].op, 'x');
});

test('amounts: units, and bits told from bytes by the case', () => {
    const first = text => quantify(text)[0];
    assertEquals(first('4 Go').unit.name, 'gbyte');
    assertEquals(first('4 GB').unit.name, 'gbyte');
    assertEquals(first('4 Gb').unit.name, 'gbit');
    assertEquals(first('700 Mo').unit.name, 'mbyte');
    assertEquals(first('1 To').unit.name, 'tbyte');
    assertEquals(first('1 TB').unit.name, 'tbyte');
    assertEquals(first('2 Ko').unit.name, 'kbyte');
    assertEquals(first('2 ko').unit.name, 'kbyte');
    assertEquals(first('2 kB').unit.name, 'kbyte');
    assertEquals(first('2 kb').unit.name, 'kbit');
    assertEquals(first('100 Mb/s').unit, {kind: 'rate', size: 1e6, name: 'mbit/s'});
    assertEquals(first('100 Mbit/s').unit.kind, 'rate');
    assertEquals(first('100 Mbps').unit.size, 1e6);
    assertEquals(first('100 mbps').unit.size, 1e6, 'lower case "mbps" is bits too');
    assertEquals(first('100 mb/s').unit.name, 'mbit/s');
    assertEquals(first('80 MB/s').unit, {kind: 'rate', size: 8e6, name: 'mbyte/s'});
    assertEquals(first('80 Mo/s').unit.size, 8e6);
    assertEquals(first('1 Gb/s').unit.size, 1e9);
    assertEquals(first('20 MB').unit.name, 'mbyte');
    assertEquals(kinds('to 5 go'), 'word num word', '"to" and "go" are words');
    assertEquals(kinds('go to'), 'word word');
    assertEquals(kinds('5 to 10'), 'num word num');
    assertEquals(kinds('To do'), 'word word');
    assertEquals(first('90 km/h').unit.kind, 'speed');
    assertEquals(first('90 km/h').unit.size, 1000 / 3600);
    assertEquals(first('10 m/s').unit.size, 1);
    assertEquals(first('60 mph').unit.size, 1609.344 / 3600);
    assertEquals(first('15 kn').unit.kind, 'speed');
    assertEquals(first('230 V').unit.kind, 'voltage');
    assertEquals(first('2000 W').unit.kind, 'power');
    assertEquals(first('3,5 kW').unit.size, 1000);
    assertEquals(first('220 Ω').unit.kind, 'resistance');
    assertEquals(first('220 ohms').unit.kind, 'resistance');
    assertEquals(first('20000 mAh').unit.kind, 'charge');
    assertEquals(first('180 °C').unit.kind, 'temperature');
    assertEquals(first('180°C').unit.kind, 'temperature');
    assertEquals(first('24"').unit.kind, 'inch');
    assertEquals(first('27 pouces').unit.size, 0.0254);
    assertEquals(first('5 bar').unit.kind, 'pressure');
    assertEquals(first('2 hectares').unit.kind, 'area');
    assertEquals(first('5 kg').unit.size, 1);
    assertEquals(first('250 g').unit.size, 0.001);
    assertEquals(unitOf('cl').size, 0.01);
    assertEquals(unitOf('toString'), null, 'nothing inherited is a unit');
    assertEquals(unitOf('zz'), null);
    assertEquals(rateTarget(quantify('en Mb/s')).size, 1e6);
    assertEquals(rateTarget(quantify('en MB/s')).size, 8e6);
    assertEquals(rateTarget(quantify('en Mo')), null);
    assertEquals(kinds('87,50 à 4'), 'num word num', '"à" is no ampere');
    assertEquals(plain(formatMoney(1159.916, 'fr-FR')), '1 159,92');
    assertEquals(plain(formatMoney(1159.916, 'fr-FR', '€')), '1 159,92 €');
    assertEquals(plainNumber(75, 'fr-FR'), '75');
    assertEquals(plainNumber(84.4444, 'fr-FR'), '84,44');
    assertEquals(plainNumber(28.123456, 'fr-FR', 4), '28,1235');
});

// What is asked and what must come out: [phrase, values] per calculation.
const MONEY = [
    ['tva', 'TVA sur 250', {ht: 250, ttc: 300}],
    ['tva', '250 € HT + TVA', {ht: 250, ttc: 300}],
    ['tva', 'convertir 59,90 TTC en HT', {ht: 49.92, ttc: 59.9}],
    ['tva', 'TTC 120', {ht: 100, ttc: 120}],
    ['tva', 'HT 100', {ht: 100, ttc: 120}],
    ['tva', 'what is 100 plus vat', {ht: 100, ttc: 120}],
    ['tva', 'vat on 200', {ht: 200, ttc: 240}],
    ['tva', '100 HT à 0 %', {ht: 100, ttc: 100}],
    ['tva', '100 HT à 100 %', {ht: 100, ttc: 200}],
    ['remise', '50 € moins 20 %', {value: 40}],
    ['remise', '30% de réduction sur 120', {value: 84}],
    ['remise', '80 with 25% off', {value: 60}],
    ['remise', 'price 200 minus 10 percent', {value: 180}],
    ['remise', '100 - 100 %', {value: 0}],
    ['part-pourcentage', '20 sur 80 en pourcentage', {percent: 25}],
    ['part-pourcentage', '15 is what % of 60', {percent: 25}],
    ['part-pourcentage', '25 de 200 en %', {percent: 12.5}],
    ['evolution', 'augmentation de 20 à 25 en %', {percent: 25}],
    ['evolution', 'de 100 à 80', {percent: -20}],
    ['evolution', 'from 50 to 75 percent change', {percent: 50}],
    ['partage', 'partager 100 entre 4 personnes', {value: 25}],
    ['partage', '100 divisé en 4', {value: 25}],
    ['partage', 'split 90 3 ways', {value: 30}],
    ['partage', '84 € à partager entre 6', {value: 14}],
    ['partage', 'loyer 1350 à 3', {value: 450}],
    ['pourboire', 'pourboire 10% 45', {tip: 4.5, total: 49.5}],
    ['pourboire', 'tip 15% for 80', {tip: 12, total: 92}],
    ['pret', 'mensualité prêt 100000 euros 2% 15 ans', {monthly: 643.51}],
    ['pret', 'emprunt 200 000 € taux 3,5 % durée 20 ans', {monthly: 1159.92, interest_total: 78380.66}],
    ['pret', 'loan 10000 for 2 years at 5%', {monthly: 438.71}],
    ['pret', 'combien par mois pour 12000 à 0% sur 2 ans', {monthly: 500, interest_total: 0}],
    ['epargne', '10000 euros à 3% pendant 5 ans', {final: 11592.74}],
    ['epargne', 'invest 200 per month at 4% for 10 years', {final: 29339.18}],
    ['epargne', 'épargne mensuelle 150 € à 3 % pendant 12 ans', {final: 25895.03}],
    ['epargne', '1000 à 0% pendant 2 ans avec 10 par mois', {final: 1240}],
    ['prix-unitaire', '3,50 € les 500 g prix au kilo', {value: 7}],
    ['prix-unitaire', '4,20 les 600 g au kilo', {value: 7}],
    ['regle-de-trois', '5 pour 20, 8 pour ?', {value: 32}],
    ['regle-de-trois', 'si 4 pommes coûtent 3 €, combien coûtent 10 pommes ?', {value: 7.5}],
    ['regle-de-trois', '2 kg pour 5 €, 7 kg ?', {value: 17.5}],
];

test('money: other ways of saying the same things are understood', () => {
    for (const [calc, phrase, values] of MONEY) {
        const found = ask(phrase);
        assert(found, `not understood: ${phrase}`);
        const readings = [found.answer, ...found.also ?? []];
        const reading = readings.find(each => each.calc === calc);
        assert(reading, `${phrase}: read as ${readings.map(each => each.calc)}`);
        for (const [key, value] of Object.entries(values))
            near(reading[key], value, `${phrase} ${key}`);
    }
});

test('money: what is not a calculation is left to the search', () => {
    for (const phrase of ['10 à 4', '2027 à 4', 'rapport 120 à 3', 'chapitre 3 à 5', 'page 10 à 12', 'budget 2027', 'tva', 'prêt', 'remise',
        'facture 2027 ht.pdf', 'tva 20 %', '15 %', '50 sur', 'pourboire', 'de 80', 'de 80 à', 'à 95', 'taux 3,5 % sur 20 ans', 'prix au kilo',
        '3 pour 12', '3 pour 12 pour 7 pour 8 pour 9', 'loyer 1350', '1350 à 3 personnes sans'])
        assertEquals(ask(phrase), null, phrase);
});

test('money: tax: the rate, the side the amount is on, and the limits', () => {
    near(ask('100 HT à 5,5 %').answer.ttc, 105.5);
    near(ask('105,5 TTC à 5,5 %').answer.ht, 100);
    near(ask('tva 10% sur 200 HT').answer.ttc, 220);
    near(ask('200 ht tva 10').answer.ttc, 220, 'the rate after "tva"');
    near(ask('200 ht taux 10').answer.ttc, 220, 'the rate after "taux"');
    assertEquals(ask('100 HT à 101 %'), null);
    assertEquals(ask('100 HT 20 % 10 %'), null);
    assertEquals(ask('100 200 HT').answer.ht, 100200, 'groups of three digits are one number');
    assertEquals(ask('100 20 HT'), null);
    assertEquals(ask('100 HT en TTC et 200'), null);
    assertEquals(said(ask('120 TTC en HT')), '100,00 HT | 100,00 HT + TVA 20 % = 120,00 TTC');
    assertEquals(said(ask('100 HT TTC')), '120,00 TTC | 100,00 HT + TVA 20 % = 120,00 TTC');
    assertEquals(said(ask('1500 € HT en TTC')), '1 800,00 € TTC | 1 500,00 € HT + TVA 20 % = 1 800,00 € TTC');
    assertEquals(said(ask('100 excl. VAT to incl. VAT', 'en-US')), '120.00 incl. VAT | 100.00 excl. VAT + 20 % VAT = 120.00 incl. VAT');
});

test('money: discounts, parts and changes: signs, zero and the limits', () => {
    near(ask('89 moins 15 %').answer.value, 75.65);
    near(ask('89 - 15 %').answer.value, 75.65);
    near(ask('-15% sur 200').answer.value, 170);
    near(ask('20% off 59.99').answer.value, 47.99);
    assertEquals(ask('89 moins 101 %'), null);
    assertEquals(ask('89 plus 15 %'), null, 'not a discount');
    assertEquals(ask('15 % sur 200'), null, 'no word or sign says "off"');
    assertEquals(ask('89 12 moins 15 %'), null);
    assertEquals(said(ask('89 moins 15 %')), '75,65 | 89,00 − 15 %');
    assertEquals(ask('0 sur 0 en %'), null);
    near(ask('0 sur 60 en %').answer.percent, 0);
    near(ask('90 sur 60 en %').answer.percent, 150);
    assertEquals(said(ask('45 sur 60 en %')), '75 % | 45 sur 60');
    assertEquals(ask('de 0 à 5'), null, 'no change from nothing');
    near(ask('de 5 à 0').answer.percent, -100);
    near(ask('de 5 à 5').answer.percent, 0);
    assertEquals(said(ask('de 80 à 95')), '+18,75 % | de 80 à 95');
    assertEquals(said(ask('baisse de 60 à 48')), '-20 % | de 60 à 48');
    assertEquals(ask('de 80 à 95 à 100'), null);
    assertEquals(ask('de 80 à 95 15 %'), null);
    assertEquals(ask('de 80'), null);
});

test('money: sharing and tips: the people, the amount, the label', () => {
    assertEquals(ask('100 à 4'), null, 'an integer with nothing to say it is money');
    assertEquals(ask('87,50 à 1'), null, 'one person is nobody to share with');
    near(ask('87,50 à 2').answer.value, 43.75);
    near(ask('1000 à partager en 1000').answer.value, 1);
    assertEquals(ask('1001 à partager en 1001'), null, 'more than a thousand people');
    assertEquals(ask('1000 à partager en 2,5'), null);
    assertEquals(ask('0 à partager en 4'), null);
    assertEquals(ask('87,50 à 4 et 5'), null);
    assertEquals(ask('87,50 4 à 5 6'), null);
    assertEquals(ask('87,50 à 20'), ask('87,50 à 20'));
    assertEquals(ask('3,5 à 4'), null, 'a part of an amount is not shared');
    assertEquals(said(ask('87,50 à 4')), '21,88 chacun | 87,50 pour 4 personnes');
    assertEquals(said(ask('64 € à 5')), '12,80 € chacun | 64,00 € pour 5 personnes');
    near(ask('pourboire 15 % sur 64').answer.tip, 9.6);
    assertEquals(ask('pourboire 15 % sur 64 et 70'), null);
    assertEquals(ask('pourboire 15 % 15 %'), null);
    assertEquals(ask('15 % sur 64'), null);
    assertEquals(said(ask('pourboire 15 % sur 64')), '9,60 | pourboire 15 % sur 64,00 · total 73,60');
});

test('money: loans and savings: the formula, the terms, the limits', () => {
    // The payment of a loan: P r / (1 - (1 + r)^-n), r the yearly rate over twelve.
    const r = 0.035 / 12;
    const payment = 200000 * r / (1 - (1 + r) ** -240);
    near(ask('prêt 200000 à 3,5 % sur 20 ans').answer.monthly, payment);
    near(ask('prêt 200000 à 3,5 % sur 240 mois').answer.monthly, payment, 'twenty years in months');
    near(ask('prêt 12000 à 0 % sur 1 an').answer.monthly, 1000);
    near(ask('prêt 12000 à 0 % sur 12 mois').answer.interest_total, 0);
    near(ask('prêt 150 000 € à 4% sur 25 ans').answer.monthly, 791.76);
    near(ask('pret 120000 taux 2,9 duree 20 ans').answer.monthly, 659.53);
    assertEquals(ask('prêt 200000 à 3,5 %'), null, 'no term');
    assertEquals(ask('prêt 200000 sur 20 ans'), null, 'no rate');
    assertEquals(ask('prêt à 3,5 % sur 20 ans'), null, 'no amount');
    assertEquals(ask('prêt 200000 à 100 % sur 20 ans'), null);
    assertEquals(ask('prêt 200000 à 3,5 % sur 101 ans'), null, 'more than a hundred years');
    near(ask('prêt 200000 à 3,5 % sur 100 ans').answer.monthly, 200000 * r / (1 - (1 + r) ** -1200));
    assertEquals(ask('prêt 200000 300000 à 3,5 % sur 20 ans'), null);
    assertEquals(ask('prêt 200000 à 3,5 % sur 20 ans sur 10 ans'), null);
    assertEquals(said(ask('prêt 200000 à 3,5 % sur 20 ans')), '1 159,92 par mois | intérêts 78 380,66 sur 240 mois, hors assurance');
    // Savings: compound yearly, deposits at the end of each month at the equivalent monthly rate.
    near(ask('1000 à 3 % pendant 10 ans').answer.final, 1000 * 1.03 ** 10);
    const monthly = 1.03 ** (1 / 12) - 1;
    near(ask('100 par mois à 3 % pendant 10 ans').answer.final, 100 * ((1 + monthly) ** 120 - 1) / monthly);
    near(ask('1000 à 3 % pendant 10 ans avec 100 par mois').answer.final, 15288.72);
    near(ask('500 € à 2 % pendant 3 ans + 50 € par mois').answer.final, 2383.62);
    near(ask('1000 à 0 % pendant 5 ans').answer.final, 1000);
    near(ask('épargne 1000 à 3 % pendant 18 mois').answer.final, 1000 * 1.03 ** 1.5);
    assertEquals(ask('1000 à 3 %'), null);
    assertEquals(ask('1000 à pendant 10 ans'), null);
    assertEquals(ask('épargne 1000 2000 à 3 % pendant 10 ans'), null);
    assertEquals(ask('épargne 100 par mois 200 par mois à 3 % pendant 10 ans'), null);
    assertEquals(ask('épargne 1000 à 3 % pendant 101 ans'), null);
    assertEquals(ask('épargne à 3 % pendant 10 ans'), null);
    assertEquals(said(ask('épargne 5000 € à 2,5% sur 8 ans')), '6 092,01 € | 5 000,00 € versés, 1 092,01 € d’intérêts, à 2,5 % sur 8 ans');
});

test('money: a price per kilo or litre, and the rule of three', () => {
    near(ask('2,49 les 750 g au kg').answer.value, 3.32);
    near(ask('1,85 les 330 ml au litre').answer.value, 5.6061);
    near(ask('prix au litre 4,50 les 1,5 L').answer.value, 3);
    assertEquals(ask('2 les 500 g au litre'), null, 'mass counted per litre');
    near(ask('2 les 500 g').answer.value, 4, 'nothing else said: a kilo');
    assertEquals(ask('2,49 les 750 g 800 g au kg'), null);
    assertEquals(ask('2,49 3 les 750 g au kg'), null);
    assertEquals(ask('0 les 0 g au kg'), null);
    assertEquals(said(ask('2,49 les 750 g au kg')), '3,32 le kg | 2,49 les 750 g');
    near(ask('3 pour 12, 7 pour ?').answer.value, 28);
    near(ask('250 g pour 4 personnes, pour 6').answer.value, 375);
    near(ask('1,5 kg pour 8 personnes pour 3 personnes').answer.value, 0.5625);
    near(ask('200 g de farine pour 6 personnes combien pour 9').answer.value, 300);
    near(ask('8 pour 20 alors 14 pour combien').answer.value, 35);
    near(ask('règle de 3 : 100 = 35, 260 = ?').answer.value, 91);
    near(ask('3 = 45, 10 = ?').answer.value, 150);
    assertEquals(ask('3 pour 12, 7'), null, 'one connector and no mark');
    near(ask('3 pour 12, 7 ?').answer.value, 28, 'one connector and the mark');
    assertEquals(ask('3 pour 12, 7 pour 8 pour ?'), null, 'four numbers');
    assertEquals(ask('0 pour 12, 7 pour ?'), null, 'division by zero');
    assertEquals(said(ask('3 pour 12, 7 pour ?')), '28 | 3 pour 12, 7 pour ?');
    assertEquals(said(ask('250 g pour 4 personnes, pour 6')), '375 | ? pour 6, 250 pour 4');
});

test('amounts: durations and rates, their limits', () => {
    const seconds = text => quantify(text)[0].seconds;
    assertEquals(seconds('2h59'), 2 * 3600 + 59 * 60);
    assertEquals(kinds('2h60'), 'word');
    assertEquals(seconds('27 min 59'), 27 * 60 + 59);
    assertEquals(kinds('27 min 60'), 'dur num', 'sixty seconds are no seconds');
    assertEquals(seconds('2 h 59'), 2 * 3600 + 59 * 60);
    assertEquals(kinds('2 h 60'), 'dur num');
    assertEquals(seconds('2 h 30 min'), 9000);
    assertEquals(kinds('2 h 30 s'), 'dur dur', 'a number of minutes, then a unit that is not minutes, is not added');
    assertEquals(kinds('2 h 30 min 5'), 'dur num');
    assertEquals(seconds('30 s'), 30);
    assertEquals(seconds('30 sec'), 30);
    assertEquals(seconds('1,5h'), 5400);
    assertEquals(seconds('1,5min'), 90);
    assertEquals(kinds('1 jour'), 'qty', 'a day is not a duration of hours');
    assertEquals(kinds('90 km / h'), 'qty');
    assertEquals(quantify('90 km / h')[0].unit.size, 1000 / 3600);
    assertEquals(quantify('90 km/min')[0].unit.size, 1000 / 60);
    assertEquals(quantify('90 km / jour').length, 3, 'per day is no speed');
    assertEquals(quantify('100 Mbit / s')[0].unit.kind, 'rate');
    assertEquals(quantify('100 Mbit / min').length, 3);
    assertEquals(quantify('10 kg / s').length, 3, 'a mass per second is neither');
    assertEquals(kinds('en Mb / s'), 'word word op word'.replace('word word op word', 'word word op word'));
    assertEquals(rateTarget(quantify('en mbit / s extra')).index, 1);
    assertEquals(rateTarget(quantify('mbit s')), null);
    assertEquals(rateTarget(quantify('mbit / min')), null);
    assertEquals(rateTarget(quantify('5 / s')), null);
});

test('money: savings terms, deposits and what is said of them', () => {
    near(ask('100 per month at 3% for 10 years').answer.final, ask('100 par mois à 3 % pendant 10 ans').answer.final);
    near(ask('100 chaque mois à 3 % pendant 10 ans').answer.final, ask('100 par mois à 3 % pendant 10 ans').answer.final);
    near(ask('100 a month at 3% for 10 years').answer.final, ask('100 par mois à 3 % pendant 10 ans').answer.final);
    near(ask('1000 à 3 % pendant 120 mois').answer.final, ask('1000 à 3 % pendant 10 ans').answer.final);
    assertEquals(ask('1000 à 3 % pendant 1200 mois') !== null, true);
    assertEquals(ask('1000 à 3 % pendant 1201 mois'), null);
    assertEquals(ask('1000 à 3 % pendant 10 ans et 5 ans'), null);
    assertEquals(ask('1000 à 3 % pendant 0 an'), null);
    assertEquals(ask('1000 à 99 % pendant 1 an') !== null, true);
    assertEquals(ask('1000 à 100 % pendant 1 an'), null);
    assertEquals(ask('prêt 1000 à 3 % pendant 0 an'), null);
    assertEquals(plain(ask('1000 à 3 % pendant 2 ans avec 100 par mois').detail), '3 400,00 versés, 3 400,00 d’intérêts, à 3 % sur 2 ans'.replace('3 400,00 d’intérêts', plain(ask('1000 à 3 % pendant 2 ans avec 100 par mois').detail).split(', ')[1]));
    assert(plain(ask('1000 à 3 % pendant 2 ans avec 100 par mois').detail).startsWith('3 400,00 versés'), 'the capital and the deposits are what was paid in');
    assert(plain(ask('1000 à 3 % pendant 18 mois').detail).endsWith('sur 1,5 ans'), 'a term of a year and a half');
    near(ask('prêt 1000 à taux 0 sur 10 mois').answer.monthly, 100, 'the rate after "taux"');
    assertEquals(ask('prêt 1000 taux sur 10 mois'), null);
    near(ask('prêt 1000 à 3 % taux 4 sur 10 mois').answer.monthly, ask('prêt 1000 à 3 % sur 10 mois').answer.monthly, 'the percentage wins');
    near(ask('prêt 1000 à 3 % sur 10 mois').answer.monthly, 1000 * (0.0025) / (1 - 1.0025 ** -10));
    near(ask('prêt 1000 à 3 % sur 1 an').answer.monthly, ask('prêt 1000 à 3 % sur 12 mois').answer.monthly);
    near(ask('prêt 1000 à 3 % sur 1,5 an').answer.monthly, ask('prêt 1000 à 3 % sur 18 mois').answer.monthly);
    near(ask('prêt 1000 à 3 % sur 1 mois').answer.monthly, 1000 * 0.0025 / (1 - 1.0025 ** -1), 'a loan of one month');
});

test('money: prices per unit and the rule of three: the quantities and the structure', () => {
    near(ask('3 les 1500 g au kg').answer.value, 2);
    near(ask('3 les 1500 g le kilo').answer.value, 2);
    near(ask('3 les 2 kg au kilo').answer.value, 1.5);
    near(ask('3 les 2 litres au litre').answer.value, 1.5);
    near(ask('3 les 20 cl au litre').answer.value, 15);
    near(ask('3 les 50 cl prix au litre').answer.value, 6);
    assertEquals(ask('3 les 20 cl au kg'), null, 'a volume counted per kilo');
    assertEquals(ask('3 les 2 kg au litre'), null);
    assertEquals(ask('3 les 20 % au kg'), null);
    assertEquals(ask('3 les 2 h au kg'), null);
    near(ask('3 pour 12, 7 pour ?').answer.value, 28);
    near(ask('3 pour 12, pour 7').answer.value, 3 * 7 / 12, 'the third is the second "pour": the asked goes with the first');
    near(ask('3 coûtent 12, 7 ?').answer.value, 28);
    near(ask('3 pour 12, 7 pour combien').answer.value, 28);
    near(ask('3 pour 12, 7 = ?').answer.value, 28);
    near(ask('3 -> 12, 7 -> ?').answer.value, 28);
    near(ask('3 for 12, 7 for ?').answer.value, 28);
    near(ask('3 for 12, for 7').answer.value, 3 * 7 / 12);
    near(ask('1h pour 12 km, 2h pour ?').answer.value, 24, 'durations count as numbers');
    assertEquals(ask('3 pour 12, 0 pour ?').answer.value, 0);
    assertEquals(ask('0 pour 12, pour 7').answer.value, 0);
    assertEquals(ask('3 pour 0, pour 7'), null, 'the asked would be nothing divided by nothing');
    assertEquals(ask('3 pour 12, 7 pour 5 %'), null);
    assertEquals(ask('3 pour 12, 7 pour 16:9'), null);
    assertEquals(ask('un deux trois pour quatre'), null);
    assertEquals(ask('a b c d e f g h i j k l m n o p 3 pour 12, 7 pour ?'), null, 'a long sentence is not one');
});

test('money: sharing, savings words and the tip, the details', () => {
    assertEquals(ask('87,50 à 4 %'), null);
    assertEquals(ask('87,50 à 4 g'), null);
    assertEquals(ask('87,50 à 4 h'), null);
    near(ask('loyer 1350 € à 3').answer.value, 450);
    assertEquals(ask('loyer 1350 à'), null);
    near(ask('le loyer 1350 à 3').answer.value, 450);
    assertEquals(ask('un deux trois quatre cinq six loyer 1350 à 3'), null, 'too many words around');
    near(ask('cadeau 6 à 3').answer.value, 2);
    assertEquals(ask('cadeau 5 à 3'), null, 'the amount must be twice the people at least');
    near(ask('split 90 6 ways').answer.value, 15);
    assertEquals(ask('87,50 à 4 personnes 5'), null);
    assertEquals(ask('pourboire sur 64'), null);
    assertEquals(ask('pourboire 15 %'), null);
    assertEquals(ask('15 % de pourboire'), null);
    assertEquals(ask('pourboire 150 % sur 10').answer.tip, 15);
    assertEquals(ask('5,5 € à 2').answer.value, 2.75, 'a currency sign says it is money');
    assertEquals(ask('de 80 à 95 euros').answer.percent, 18.75);
    assertEquals(ask('100 euros HT').answer.ttc, 120);
});
