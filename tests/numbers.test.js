// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {evaluateConversions} from '../src/core/conversions.js';
import {easter} from '../src/core/calendar.js';
import {frenchWords, englishWords, fromRoman, toRoman} from '../src/core/numbers.js';
import {evaluateSentence} from '../src/core/natural.js';
import {illumination, nextPhase, phaseOfDay, phaseTime} from '../src/core/moon.js';
import {QueryHistory} from '../src/core/query-history.js';
import {quantify} from '../src/core/quantity.js';
import {CORPUS_NOW} from './phrase-corpus.js';
import {assert, assertEquals, test} from './harness.js';
import {translator} from './po.js';

const FR = translator('fr');
const EN = translator('en');
const ask = (phrase, locale = 'fr-FR', now = CORPUS_NOW) =>
    evaluateSentence(phrase, {now, zone: 'Europe/Paris', locale, gettext: locale.startsWith('fr') ? FR : EN});
const plain = text => text.replace(/[\u00a0\u202f]/g, ' ');
const said = outcome => (outcome ? plain(`${outcome.result} | ${outcome.detail}`) : null);
const near = (found, expected, message = '') => assert(Math.abs(found - expected) <= Math.max(0.0001, Math.abs(expected) * 0.0005), `${message}: ${found} is not ${expected}`);

test('words: French numbers in the spelling of 1990', () => {
    const table = {
        0: 'zéro', 1: 'un', 11: 'onze', 16: 'seize', 17: 'dix-sept', 20: 'vingt', 21: 'vingt-et-un', 22: 'vingt-deux', 30: 'trente', 31: 'trente-et-un', 60: 'soixante',
        61: 'soixante-et-un', 70: 'soixante-dix', 71: 'soixante-et-onze', 72: 'soixante-douze', 79: 'soixante-dix-neuf', 80: 'quatre-vingts', 81: 'quatre-vingt-un',
        90: 'quatre-vingt-dix', 91: 'quatre-vingt-onze', 99: 'quatre-vingt-dix-neuf', 100: 'cent', 101: 'cent-un', 200: 'deux-cents', 201: 'deux-cent-un',
        280: 'deux-cent-quatre-vingts', 281: 'deux-cent-quatre-vingt-un', 1000: 'mille', 1001: 'mille-un', 1100: 'mille-cent', 2000: 'deux-mille', 2027: 'deux-mille-vingt-sept',
        80000: 'quatre-vingt-mille', 80080: 'quatre-vingt-mille-quatre-vingts', 200000: 'deux-cent-mille', 1000000: 'un-million', 2000000: 'deux-millions',
        200000000: 'deux-cents-millions', 1000000000: 'un-milliard', 3000000000: 'trois-milliards', 80000000: 'quatre-vingts-millions',
        1234567: 'un-million-deux-cent-trente-quatre-mille-cinq-cent-soixante-sept', 999999999999:
            'neuf-cent-quatre-vingt-dix-neuf-milliards-neuf-cent-quatre-vingt-dix-neuf-millions-neuf-cent-quatre-vingt-dix-neuf-mille-neuf-cent-quatre-vingt-dix-neuf',
    };
    for (const [number, words] of Object.entries(table))
        assertEquals(frenchWords(Number(number)), words, number);
});

test('words: English numbers, American style', () => {
    const table = {
        0: 'zero', 13: 'thirteen', 20: 'twenty', 21: 'twenty-one', 99: 'ninety-nine', 100: 'one hundred', 101: 'one hundred one', 115: 'one hundred fifteen', 1000: 'one thousand',
        1001: 'one thousand one', 10000: 'ten thousand', 45000: 'forty-five thousand', 1000000: 'one million', 1000000000: 'one billion',
        1234567: 'one million two hundred thirty-four thousand five hundred sixty-seven',
        999999999999: 'nine hundred ninety-nine billion nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine',
    };
    for (const [number, words] of Object.entries(table))
        assertEquals(englishWords(Number(number)), words, number);
});

test('words: asked in a sentence, in the language of the question', () => {
    assertEquals(ask('1990 en lettres').answer.words, 'mille-neuf-cent-quatre-vingt-dix');
    assertEquals(ask('1990 in words').answer.words, 'one thousand nine hundred ninety');
    assertEquals(ask('1990 in letters').answer.words, 'one thousand nine hundred ninety');
    assertEquals(ask('spell 45000').answer.words, 'forty-five thousand');
    assertEquals(ask('chèque 1580 en lettres').answer.words, 'mille-cinq-cent-quatre-vingts');
    assertEquals(ask('1 234 567 en lettres').answer.words, 'un-million-deux-cent-trente-quatre-mille-cinq-cent-soixante-sept');
    assertEquals(ask('écrire 2027 en toutes lettres').answer.words, 'deux-mille-vingt-sept');
    assertEquals(ask('0 en lettres').answer.words, 'zéro');
    assertEquals(ask('999999999999 en lettres').answer.words.startsWith('neuf-cent'), true);
    for (const phrase of ['1000000000000 en lettres', '1,5 en lettres', '-5 en lettres', '1990', 'en lettres', '12 13 en lettres', '12 en lettres in words', '12 kg en lettres',
        'a b c d e f g h 12 en lettres', 'un deux trois 12 en lettres', '12 % en lettres'])
        assertEquals(ask(phrase), null, phrase);
    assertEquals(said(ask('1990 en lettres')), 'mille-neuf-cent-quatre-vingt-dix | 1 990 en lettres');
    assertEquals(said(ask('1990 in words', 'en-US')), 'one thousand nine hundred ninety | 1,990 in words');
});

test('statistics: the five of them on a list', () => {
    near(ask('moyenne 12 15 9 18').answer.value, 13.5);
    near(ask('somme 120 45 67,5 230').answer.value, 462.5);
    near(ask('médiane 3 9 4 12 7').answer.value, 7);
    near(ask('médiane 10 2 8 6').answer.value, 7);
    near(ask('max 45 12 78 33').answer.value, 78);
    near(ask('min 5,2 3,8 7,1').answer.value, 3.8);
    near(ask('total 19,99 + 5,50 + 12').answer.value, 37.49);
    near(ask('moyenne de 14,5 ; 12 ; 16,5').answer.value, 14.3333);
    near(ask('moyenne des notes 12, 8, 15, 17, 10').answer.value, 12.4);
    near(ask('mean of 4, 8, 15, 16, 23, 42').answer.value, 18);
    near(ask('average 10 20').answer.value, 15);
    near(ask('moyenne 120 450 780').answer.value, 450, 'groups of three digits are numbers of a list');
    near(ask('maximum 3 9').answer.value, 9);
    near(ask('minimum 3 9').answer.value, 3);
    near(ask('sum 1 2 3').answer.value, 6);
    near(ask('moyenne -5 5'.replace('-5', '5')).answer.value, 5);
    for (const phrase of ['moyenne', 'moyenne 12', 'moyenne.ods', 'moyenne 12 kg 15', 'moyenne 12 % 15', 'moyenne 12 - 15', 'moyenne 12 * 15', 'moyenne 12 15 chat', '12 15 18',
        'moyenne 12 15 2h30'])
        assertEquals(ask(phrase), null, phrase);
    assertEquals(said(ask('moyenne 12 15 9 18')), '13,5 | moyenne de 4 nombres');
    assertEquals(said(ask('médiane 3 9 4 12 7')), '7 | médiane de 5 nombres');
    assertEquals(said(ask('mean 1 2 3', 'en-US')), '2 | mean of 3 numbers');
});

test('roman numerals: both ways, every number, and what is not a numeral', () => {
    for (let n = 1; n <= 3999; n++) {
        const text = toRoman(n);
        if (fromRoman(text) !== n)
            throw new Error(`${n} -> ${text} -> ${fromRoman(text)}`);
    }
    assertEquals(toRoman(1990), 'MCMXC');
    assertEquals(toRoman(2027), 'MMXXVII');
    assertEquals(toRoman(3999), 'MMMCMXCIX');
    assertEquals(toRoman(4), 'IV');
    assertEquals(toRoman(9), 'IX');
    assertEquals(toRoman(444), 'CDXLIV');
    for (const bad of ['IIII', 'VX', 'IC', 'MMMM', 'XIIX', 'ABC', '', 'iv', 'VV', 'LL', 'DD', 'CMC', 'IXI'])
        assertEquals(fromRoman(bad), null, bad);
    assertEquals(ask('MCMXC').answer.value, 1990);
    assertEquals(ask('MMXXVII').answer.value, 2027);
    assertEquals(ask('MMXXVII ?').answer.value, 2027);
    assertEquals(ask('2027 en chiffres romains').answer.value, 'MMXXVII');
    assertEquals(ask('chiffre romain 49').answer.value, 'XLIX');
    assertEquals(ask('1515 en romain').answer.value, 'MDXV');
    assertEquals(ask('roman numeral 44').answer.value, 'XLIV');
    assertEquals(ask('1666 to roman').answer.value, 'MDCLXVI');
    assertEquals(ask('XIV en chiffres arabes').answer.value, 14);
    assertEquals(ask('convertir XLII').answer.value, 42);
    assertEquals(ask('what is XLIX').answer.value, 49);
    assertEquals(ask('que vaut DCCCLXXXVIII').answer.value, 888);
    assertEquals(ask('xiv en chiffres arabes').answer.value, 14, 'in lower case, with a word that says it');
    assertEquals(ask('romain 3999').answer.value, 'MMMCMXCIX');
    assertEquals(ask('romain 4000'), null);
    assertEquals(ask('romain 0'), null);
    for (const phrase of ['MIX', 'XIV', 'XXL', 'Louis XIV', 'chapitre XII', 'Final Fantasy VII', 'civil', 'mix', 'dim', 'MCMXC 2027', 'romain', 'MCMXCC', 'XIV en', 'XIV XV en chiffres arabes',
        'convertir', 'IIII en chiffres arabes', '12 en chiffres arabes', 'a b c d e f g h i XIV', 'romain 12 13', 'MMXXVII en chiffres romains'])
        assertEquals(ask(phrase), null, phrase);
    assertEquals(said(ask('MCMXC')), '1 990 | MCMXC en chiffres arabes');
    assertEquals(said(ask('2027 en chiffres romains')), 'MMXXVII | 2027 en chiffres romains');
});

test('ratios: a size to its format, a side from the other', () => {
    assertEquals(ask('1920x1080 ratio').answer.ratio, '16:9');
    assertEquals(ask('ratio 1280 x 1024').answer.ratio, '5:4');
    assertEquals(ask('rapport 1440 900').answer.ratio, '8:5');
    assertEquals(ask('format de 2560x1080').answer.ratio, '64:27');
    assertEquals(ask('aspect ratio 1366x768').answer.ratio, '683:384');
    assertEquals(ask('ratio 1000x1000').answer.ratio, '1:1');
    assertEquals(ask('ratio 7x7').answer.ratio, '1:1');
    near(ask('16:9 de 1280 de large').answer.value, 720);
    near(ask('hauteur en 4:3 pour 1024 de large').answer.value, 768);
    near(ask('largeur en 16:9 pour 1080 de haut').answer.value, 1920);
    near(ask('21:9 hauteur pour 3440').answer.value, 1474.29);
    near(ask('16:9 at 1280 wide').answer.value, 720);
    near(ask('4:3 height for 1600 width').answer.value, 1200);
    near(ask('4:3 width for 1200 high').answer.value, 1600);
    near(ask('4:3 largeur pour 1200').answer.value, 1600);
    for (const phrase of ['ratio', '1920x1080', 'ratio 1920', 'ratio 0x1080', 'ratio 1920.5x1080', 'ratio 1920x1080 3', 'rapport 120 à 3', 'ratio 1920 à 1080', '16:9 de 1280', '16:9 1280 1000 large',
        '16:0 de 1280 de large', '0:9 de 1280 de large', 'ratio 16:9 4:3 1280 large', 'a b c d e f g ratio 1920x1080'])
        assertEquals(ask(phrase), null, phrase);
    assertEquals(said(ask('1920x1080 ratio')), '16:9 | 1920 × 1080');
    assertEquals(said(ask('16:9 de 1280 de large')), '720 | hauteur pour une largeur de 1 280');
});

test('body mass index: the formula, the classes, the units and the limits', () => {
    near(ask('imc 75 kg 1,80 m').answer.bmi, 23.148);
    near(ask('IMC 62 kg 1m65').answer.bmi, 22.77);
    near(ask('imc 1m72 68kg').answer.bmi, 22.99);
    near(ask('imc pour 80 kilos et 1 m 78').answer.bmi, 25.25);
    near(ask('calcul imc 55 kg 160 cm').answer.bmi, 21.48);
    near(ask('bmi 100kg 1.85m').answer.bmi, 29.22);
    near(ask('imc 90 kg 175 cm').answer.bmi, 29.39);
    near(ask('imc 90 kg 1,75').answer.bmi, 29.39);
    near(ask('imc 90 kg 175').answer.bmi, 29.39);
    assertEquals(ask('imc 55 kg 1,70').answer.category, 'normal');
    // The edges of the classes (WHO): under 18.5, under 25, under 30.
    assertEquals(ask('imc 53,4 kg 1,70').answer.category, 'maigreur');
    assertEquals(ask('imc 53,5 kg 1,70').answer.category, 'normal');
    assertEquals(ask('imc 72,2 kg 1,70').answer.category, 'normal');
    assertEquals(ask('imc 72,3 kg 1,70').answer.category, 'surpoids');
    assertEquals(ask('imc 86,6 kg 1,70').answer.category, 'surpoids');
    assertEquals(ask('imc 86,8 kg 1,70').answer.category, 'obesite');
    for (const phrase of ['imc', 'imc 75 kg', 'imc 1,80 m', 'imc 75 kg 3 m', 'imc 75 kg 0,4 m', 'imc 75 kg 1,80 m 1,70 m', 'imc 9 kg 1,80 m', 'imc 501 kg 1,80 m', 'imc 75 kg 1,80 m chat',
        '75 kg 1,80 m', 'imc 75 kg 1,80 m 5 g', 'imc 75 kg 300', 'imc 75 kg 79', 'imc 75 kg 50 cm', 'imc 75 kg 261 cm', 'imc 75 kg 2 m 10 cm 3'])
        assertEquals(ask(phrase), null, phrase);
    assertEquals(said(ask('imc 75 kg 1,80 m')), '23,15 · poids normal | 75 kg, 1,8 m');
    assertEquals(said(ask('imc 105 kg 1,82 m')).split(' | ')[0], '31,7 · obésité');
    assertEquals(said(ask('bmi 48 kg 1,70', 'en-US')).split(' | ')[0], '16.61 · underweight');
});

test('the history never keeps a body mass index', () => {
    const history = new QueryHistory([]);
    history.record('imc 75 kg 1,80 m');
    history.record('IMC 62 kg 1m65');
    history.record('bmi 75 kg 1.80 m');
    history.record('indice de masse corporelle 90 kg 1,75');
    history.record('body mass index 90 kg 1.75');
    assertEquals(history.serialize().queries, []);
    assertEquals(history.dirty, false);
    history.record('imc');
    history.record('imc.ods');
    history.record('mon imc plan');
    history.record('prêt 200000 à 3,5 % sur 20 ans');
    assertEquals(history.serialize().queries, ['prêt 200000 à 3,5 % sur 20 ans', 'mon imc plan', 'imc.ods', 'imc']);
});

test('conversions: speed, area, pressure and energy', () => {
    near(ask('90 km/h en m/s').answer.value, 25);
    assertEquals(ask('90 km/h en m/s').answer.unit, 'm/s');
    near(ask('60 mph to km/h').answer.value, 96.56064);
    near(ask('20 nœuds en km/h').answer.value, 37.04);
    near(ask('130 km/h en miles par heure').answer.value, 80.778255);
    near(ask('130 km/h in miles per hour').answer.value, 80.778255);
    assertEquals(ask('130 km/h en miles par heure').answer.unit, 'mph');
    near(ask('50 km/h = ? mph').answer.value, 31.06856);
    near(ask('2 hectares en m²').answer.value, 20000);
    assertEquals(ask('2 hectares en m²').answer.unit, 'm²');
    near(ask('1 acre en m²').answer.value, 4046.856);
    near(ask('300 pieds carrés en m²').answer.value, 27.870912);
    near(ask('80 m² en pieds carrés').answer.value, 861.112833);
    near(ask('1000 sq ft in m2').answer.value, 92.90304);
    near(ask('3 square miles in km2').answer.value, 7.769964);
    near(ask('surface 1 mile carré en km²').answer.value, 2.589988);
    near(ask('12 ares en m²').answer.value, 1200);
    near(ask('2,2 bar en psi').answer.value, 31.908302);
    near(ask('1 atm in pascals').answer.value, 101325);
    assertEquals(ask('1 atm in pascals').answer.unit, 'Pa');
    near(ask('1013 hPa en atm').answer.value, 0.999753);
    near(ask('2000 kcal en kJ').answer.value, 8368);
    near(ask('1 kWh en joules').answer.value, 3600000);
    near(ask('500 calories in joules').answer.value, 2092);
    near(ask('combien de kcal dans 1 kWh').answer.value, 860.42065);
    near(ask('50 Wh en kJ').answer.value, 180);
    for (const phrase of ['90 km/h', 'en m/s', '90 km/h en kg', '90 km/h en psi', '90 en m/s', '2 hectares en', '2 hectares en m² et 3 ares', '2 hectares 3 ares en m²', '90 km/h en m/s chat',
        '90 km/h en m/s 5', '2 bar en bar en psi', 'a b c d e f g h 2 bar en psi'])
        assertEquals(ask(phrase), null, phrase);
    assertEquals(said(ask('90 km/h en m/s')), '25 m/s | 90 km/h');
    assertEquals(evaluateConversions(quantify('1 bar en psi'), {locale: 'fr-FR'}).answer.value > 14, true);
});

test('the Moon: the phases of reference, within the minute asked ("to the hour")', () => {
    const near30 = (found, iso) => assert(Math.abs(found - Date.parse(iso)) <= 30 * 60000, `${new Date(found).toISOString()} is not near ${iso}`);
    near30(phaseTime(0), '2000-01-06T18:14:00Z');
    near30(phaseTime(0.5), '2000-01-21T04:40:00Z');
    const lunation = ms => Math.round((ms / 86400000 + 2440587.5 - 2451550.09766) / 29.530588861);
    // (A phase after the new Moon belongs to the lunation below it.)
    const lunationBelow = ms => Math.floor((ms / 86400000 + 2440587.5 - 2451550.09766) / 29.530588861);
    near30(phaseTime(lunation(Date.parse('2017-08-21T18:30:00Z'))), '2017-08-21T18:30:00Z');
    near30(phaseTime(lunation(Date.parse('2024-04-08T18:21:00Z'))), '2024-04-08T18:21:00Z');
    near30(phaseTime(lunationBelow(Date.parse('2023-08-31T01:35:00Z')) + 0.5), '2023-08-31T01:35:00Z');
    near30(phaseTime(lunationBelow(Date.parse('2019-01-21T05:16:00Z')) + 0.5), '2019-01-21T05:16:00Z');
    near30(phaseTime(lunationBelow(Date.parse('2015-09-28T02:47:00Z')) + 0.5), '2015-09-28T02:47:00Z');
    // First and last quarter: 2019 January 14 06:46 and 2019 January 27 21:10 (UTC).
    near30(phaseTime(lunationBelow(Date.parse('2019-01-14T06:46:00Z')) + 0.25), '2019-01-14T06:46:00Z');
    near30(phaseTime(lunationBelow(Date.parse('2019-01-27T21:10:00Z')) + 0.75), '2019-01-27T21:10:00Z');
    // The following phases come in order, a quarter of a lunation apart.
    const now = CORPUS_NOW;
    const full = nextPhase(now, 0.5);
    const newMoon = nextPhase(now, 0);
    assert(full >= now && newMoon >= now);
    near30(full, '2027-03-22T10:43:00Z');
    near30(newMoon, '2027-04-06T23:51:00Z');
    for (const phase of [0, 0.25, 0.5, 0.75]) {
        const when = nextPhase(now, phase);
        assert(when - now < 30 * 86400000 && when >= now, `${phase}`);
        assertEquals(nextPhase(when, phase), when, 'a phase that is now is the next one');
        assert(nextPhase(when + 1, phase) - when > 29 * 86400000, 'the one after is a lunation later');
    }
    assert(illumination(newMoon) < 0.001, 'dark at the new Moon');
    assert(illumination(full) > 0.999, 'lit at the full Moon');
    assert(Math.abs(illumination(nextPhase(now, 0.25)) - 0.5) < 0.03 && Math.abs(illumination(nextPhase(now, 0.75)) - 0.5) < 0.03, 'half lit at a quarter');
    assertEquals(phaseOfDay(full - 3600000, full + 3600000)[0], 'full');
    assertEquals(phaseOfDay(newMoon - 3600000, newMoon + 3600000)[0], 'new');
    assertEquals(phaseOfDay(nextPhase(now, 0.25) - 3600000, nextPhase(now, 0.25) + 3600000)[0], 'first-quarter');
    assertEquals(phaseOfDay(nextPhase(now, 0.75) - 3600000, nextPhase(now, 0.75) + 3600000)[0], 'last-quarter');
    assertEquals(phaseOfDay(newMoon + 3 * 86400000, newMoon + 4 * 86400000)[0], 'waxing-crescent');
    assertEquals(phaseOfDay(nextPhase(now, 0.25) + 3 * 86400000, nextPhase(now, 0.25) + 4 * 86400000)[0], 'waxing-gibbous');
    assertEquals(phaseOfDay(full + 3 * 86400000, full + 4 * 86400000)[0], 'waning-gibbous');
    assertEquals(phaseOfDay(nextPhase(now, 0.75) + 3 * 86400000, nextPhase(now, 0.75) + 4 * 86400000)[0], 'waning-crescent');
    assertEquals(easter(2027), Date.UTC(2027, 2, 28));
});

test('the Moon asked in a sentence', () => {
    assertEquals(ask('prochaine pleine lune').answer, {calc: 'lune', kind: 'next-full'});
    assertEquals(ask('quand est la nouvelle lune').answer.kind, 'next-new');
    assertEquals(ask('nouvelle lune'), null, 'a name alone is a name to look for');
    assertEquals(ask('pleine lune'), null);
    assertEquals(ask('new moon', 'en-US'), null);
    assertEquals(ask('prochain premier quartier').answer.kind, 'next-first-quarter');
    assertEquals(ask('dernier quartier de lune').answer.kind, 'next-last-quarter');
    assertEquals(ask('next full moon').answer.kind, 'next-full');
    assertEquals(ask('when is the next first quarter moon').answer.kind, 'next-first-quarter');
    assertEquals(ask('lune le 24/12').answer, {calc: 'lune', kind: 'phase-on', on: '2027-12-24'});
    assertEquals(ask('lune aujourd\'hui').answer.on, '2027-03-09');
    assertEquals(ask('moon today').answer.on, '2027-03-09');
    assertEquals(ask('phase de la lune').answer.on, '2027-03-09');
    assertEquals(ask('moon phase on 31 October 2027').answer.on, '2027-10-31');
    assertEquals(ask('phase de la lune le 14 juillet 2027').answer.on, '2027-07-14');
    assertEquals(said(ask('prochaine pleine lune')), 'lundi 22 mars 2027 11:43 | Pleine lune · dans 13 jours');
    assertEquals(said(ask('next new moon', 'en-US')).split(' | ')[1], 'New moon · in 29 days');
    assertEquals(plain(ask('lune le 22/03/2027').result), 'Pleine lune · 11:43');
    assertEquals(plain(ask('lune le 23/03/2027').result).startsWith('Lune gibbeuse décroissante'), true);
    for (const phrase of ['lune', 'pleine', 'nouvelle', 'pleine lune le 24/12', 'lune le 24/12 le 25/12', 'lune 5 kg', 'lune le 31/02', 'lune chat', 'a b c d e f g h lune le 24/12', 'quartier', 'lune le 1/1/9999'])
        assertEquals(ask(phrase), null, phrase);
});
