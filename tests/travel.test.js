// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {formatBytes, formatRate, formatSeconds} from '../src/core/answers.js';
import {evaluateSentence} from '../src/core/natural.js';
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
const calcOf = (phrase, calc) => [ask(phrase)?.answer, ...ask(phrase)?.also ?? []].find(reading => reading?.calc === calc);

test('travel: seconds, rates and bytes are written short', () => {
    assertEquals(formatSeconds(45, 'fr-FR'), '45 s');
    assertEquals(formatSeconds(320, 'fr-FR'), '5 min 20 s');
    assertEquals(formatSeconds(300, 'fr-FR'), '5 min 00 s');
    assertEquals(formatSeconds(3600, 'fr-FR'), '1 h');
    assertEquals(formatSeconds(7200, 'fr-FR'), '2 h');
    assertEquals(formatSeconds(3660, 'fr-FR'), '1 h 01 min');
    assertEquals(formatSeconds(4000, 'fr-FR'), '1 h 06 min 40 s');
    assertEquals(formatSeconds(59.6, 'fr-FR'), '1 min 00 s');
    assertEquals(formatRate(999, 'fr-FR'), '999 b/s');
    assertEquals(formatRate(1000, 'fr-FR'), '1 kb/s');
    assertEquals(formatRate(88888888.9, 'fr-FR'), '88,89 Mb/s');
    assertEquals(formatRate(2.5e9, 'fr-FR'), '2,5 Gb/s');
    assertEquals(formatRate(3e12, 'fr-FR'), '3 Tb/s');
    const symbols = {B: 'o', kB: 'Ko', MB: 'Mo', GB: 'Go', TB: 'To'};
    assertEquals(formatBytes(999, 'fr-FR', symbols), '999 o');
    assertEquals(formatBytes(1500, 'fr-FR', symbols), '1,5 Ko');
    assertEquals(formatBytes(2.5e6, 'fr-FR', symbols), '2,5 Mo');
    assertEquals(formatBytes(3.24e12, 'fr-FR', symbols), '3,24 To');
});

const TRAVEL = [
    ['transfert', 'combien de temps pour télécharger 8 Go à 50 Mbit/s', {seconds: 1280}],
    ['transfert', 'temps de téléchargement 2 Go à 10 Mo/s', {seconds: 200}],
    ['transfert', 'download 500 MB at 20 Mbps', {seconds: 200}],
    ['transfert', '50 Go sur 1 Gb/s', {seconds: 400}],
    ['transfert', 'téléchargement de 4,7 Go avec 25 Mb/s', {seconds: 1504}],
    ['transfert', 'transférer 1 To en 3 heures débit', {bits_per_second: 740740740.74}],
    ['transfert', '100 Go en 2 h quel débit', {bits_per_second: 111111111.1}],
    ['transfert', 'how long to upload 2 GB at 5 Mb/s', {seconds: 3200}],
    ['trajet', 'vitesse 200 km en 2h', {kmh: 100}],
    ['trajet', 'à 80 km/h pendant 3 h distance', {km: 240}],
    ['trajet', 'temps 450 km 90 km/h', {minutes: 300}],
    ['trajet', 'combien de temps pour 100 km à 50 km/h', {minutes: 120}],
    ['trajet', 'how far in 2 hours at 60 mph', {km: 193.12}],
    ['trajet', '100 miles at 50 mph', {minutes: 120}],
    ['trajet', '100 km à 30 miles par heure'.replace('miles par heure', 'mph'), {minutes: 124.27}],
    ['allure', 'allure 5 km en 25 min', {seconds_per_km: 300, kmh: 12}],
    ['allure', '10 km en 50 minutes allure', {seconds_per_km: 300, kmh: 12}],
    ['allure', 'marathon en 3h30 allure', {seconds_per_km: 298.6, kmh: 12.05}],
    ['allure', 'semi en 2h', {seconds_per_km: 341.3, kmh: 10.55}],
    ['allure', '10k in 50 min pace', {seconds_per_km: 300, kmh: 12}],
    ['allure', 'semi marathon à 5:00 au km', {seconds: 6329.25}],
    ['allure', 'half marathon at 5:00 pace', {seconds: 6329.25}],
    ['allure', '5k à 4min45 au km', {seconds: 1425}],
    ['carburant', 'consommation 200 km 7 L/100 km', {liters: 14}],
    ['carburant', 'carburant 100 km à 6 L/100 à 1,9 € le litre', {liters: 6, cost: 11.4}],
    ['carburant', 'combien de litres pour 80 km à 5 l/100', {liters: 4}],
    ['volume-donnees', '1 Gb/s pendant 1 heure quel volume', {bytes: 450e9}],
    ['volume-donnees', '5 Mbps pendant 1 jour', {bytes: 54e9}],
    ['volume-donnees', '1 To par jour débit', {bits_per_second: 92592592.6}],
    ['volume-donnees', 'transfert 20 Go par heure en Mb/s', {bits_per_second: 44444444.4}],
];

test('travel: other ways of saying the same things are understood', () => {
    for (const [calc, phrase, values] of TRAVEL) {
        const reading = calcOf(phrase, calc);
        assert(reading, `${phrase}: ${JSON.stringify(ask(phrase)?.answer)}`);
        for (const [key, value] of Object.entries(values))
            near(reading[key], value, `${phrase} ${key}`);
    }
});

test('travel: what is not one is left to the search', () => {
    for (const phrase of ['10 km', '5 km en', 'marathon', '100 km à', '2 Go', '2 Go à', 'à 100 Mb/s', 'en 2 h', '4 Go 100 Mb/s 5 Go', '100 km 90 km/h 2h',
        'marathon semi', 'photos 2 Go à trier', 'carnet 100 km à 6 L', 'vacances 450 km', '120 km à vélo.pdf', '12 Mo/s', '1 To par', 'par mois en Mb/s', '1 To par mois et 2 Go par jour'])
        assertEquals(ask(phrase), null, phrase);
});

test('travel: a transfer, its limits and its words', () => {
    near(ask('1 Go à 8 Mb/s').answer.seconds, 1000);
    near(ask('1 Go à 8 Mbit/s').answer.seconds, 1000);
    near(ask('1 Go à 1 Mo/s').answer.seconds, 1000);
    near(ask('1 Go à 1 Mb/s').answer.seconds, 8000, 'bits, not bytes');
    near(ask('8 Gb à 8 Mb/s').answer.seconds, 1000, 'a size in bits');
    near(ask('1 Go en 1000 s').answer.bits_per_second, 8e6);
    near(ask('1 Go en 1 min').answer.bits_per_second, 8e9 / 60);
    assertEquals(ask('1 Go à 0 Mb/s'), null);
    assertEquals(ask('1 Go en 0 s'), null);
    assertEquals(ask('1 Go par 2 h'), null, '"par" is the per of the volume of data');
    assertEquals(ask('1 Go à 8 Mb/s en 2 h'), null);
    assertEquals(ask('1 Go 2 Go à 8 Mb/s'), null);
    assertEquals(said(ask('4 Go à 100 Mb/s')), '5 min 20 s | 4 Go à 100 Mb/s');
    assertEquals(said(ask('4 GB at 100 Mb/s', 'en-US')), '5 min 20 s | 4 GB at 100 Mb/s');
    assertEquals(said(ask('1 To en 2 h')), '1,11 Gb/s | 1 To en 2 h');
    near(ask('10 Mb/s pendant 1 mois').answer.bytes, 3.24e12);
    near(ask('10 Mb/s pendant un mois').answer.bytes, 3.24e12);
    near(ask('10 Mb/s pendant 2 semaines').answer.bytes, 1.512e12);
    near(ask('10 Mb/s pendant 1 an').answer.bytes, 10e6 * 31536000 / 8);
    near(ask('10 Mb/s pendant 90 min').answer.bytes, 10e6 * 5400 / 8);
    near(ask('10 MB/s pendant 1 h').answer.bytes, 36e9);
    assertEquals(ask('10 Mb/s pendant 1 h et 2 h'), null);
    assertEquals(ask('10 Mb/s'), null);
    near(ask('2 To par mois').answer.bits_per_second, 6172839.5);
    near(ask('2 To a month').answer.bits_per_second, 6172839.5);
    near(ask('2 To per week').answer.bits_per_second, 2e12 * 8 / 604800);
    near(ask('2 To chaque jour').answer.bits_per_second, 2e12 * 8 / 86400);
    assertEquals(plain(ask('2 To par mois en Mb/s').result), '6,17 Mb/s');
    assertEquals(plain(ask('2 To par mois en MB/s').result), '0,77 MB/s');
    assertEquals(plain(ask('2 To par mois').result), '6,17 Mb/s');
    assertEquals(plain(ask('10 Mb/s pendant un mois').result), '3,24 To');
    assertEquals(plain(ask('10 Mb/s pendant un mois', 'en-US').result), '3.24 TB');
});

test('travel: a trip, a pace and a race', () => {
    near(calcOf('120 km à 90 km/h', 'trajet').minutes, 80);
    near(calcOf('120 km à 90 km/h', 'trajet').kmh, 90);
    near(calcOf('120 km à 90 km/h', 'trajet').km, 120);
    near(calcOf('120 miles at 60 mph', 'trajet').minutes, 120);
    near(calcOf('100 km à 10 m/s'.replace('10 m/s', '36 km/h'), 'trajet').minutes, 166.67);
    assertEquals(ask('120 km à 0 km/h'), null);
    assertEquals(ask('0 km en 2h'), null);
    assertEquals(ask('120 km en 0 min'), null);
    assertEquals(ask('120 km à 90 km/h en 2 h'), null);
    assertEquals(ask('120 km 5 km'), null);
    assertEquals(ask('90 km/h 80 km/h 2 h'), null);
    assertEquals(ask('120 km à 90 km/h avec 5 L'), null);
    assertEquals(ask('120 km en 3 jours') ?? 1, 1, 'days are not a trip of hours');
    assertEquals(said(ask('120 km à 90 km/h')), '1 h 20 min | 120 km à 90 km/h · 1 h 20 min');
    assertEquals(said(ask('how far in 2 hours at 60 mph', 'en-US')), '120 mi | 120 mi at 60 mph · 2 h');
    assertEquals(said(ask('250 km en 2h30')), '100 km/h | 250 km à 100 km/h · 2 h 30 min · 0 min 36 s/km'.replace('0 min 36 s', '36 s'));
    // A distance and a time: the speed and the pace, the one a runner or a driver asks for first.
    assertEquals(ask('10 km en 52 min').answer.calc, 'allure');
    assertEquals(ask('10 km en 52 min').also.map(reading => reading.calc), ['trajet']);
    assertEquals(ask('250 km en 2h30').answer.calc, 'trajet');
    assertEquals(ask('250 km en 2h30').also.map(reading => reading.calc), ['allure']);
    assertEquals(ask('50 km en 2h30').answer.calc, 'allure', 'a distance a runner may do, at a pace a runner may keep');
    assertEquals(ask('50 km en 30 min').answer.calc, 'trajet', 'too fast for a runner');
    assertEquals(ask('50 km en 12 h').answer.calc, 'trajet', 'too slow for a runner');
    assertEquals(ask('51 km en 4 h').answer.calc, 'trajet');
    assertEquals(ask('10 km en 52 min vitesse moyenne').answer.calc, 'trajet');
    assertEquals(ask('10 km en 52 min voiture').answer.calc, 'trajet');
    assertEquals(ask('250 km en 2h30 allure').answer.calc, 'allure');
    near(calcOf('10 km en 52 min', 'allure').seconds_per_km, 312);
    near(calcOf('10 km en 52 min', 'allure').kmh, 11.538);
    near(ask('semi à 5:30').answer.seconds, 330 * 21.0975);
    near(ask('semi-marathon à 5:30').answer.seconds, 330 * 21.0975);
    near(ask('semi marathon à 5:30').answer.seconds, 330 * 21.0975);
    near(ask('half marathon at 5:30').answer.seconds, 330 * 21.0975);
    near(ask('marathon à 5:00').answer.seconds, 300 * 42.195);
    near(ask('10 km à 6\'15 au km').answer.seconds, 3750);
    near(ask('10 km à 4min45 au km').answer.seconds, 2850);
    near(ask('marathon en 3:30').answer.seconds_per_km, 12600 / 42.195);
    near(ask('half marathon in 1:50').answer.seconds_per_km, 6600 / 21.0975);
    near(ask('semi en 1h45').answer.seconds_per_km, 6300 / 21.0975);
    near(ask('5k at 4:30 pace').answer.seconds, 1350);
    near(ask('10k à 5:00').answer.seconds, 3000);
    assertEquals(ask('7k à 5:00'), null, 'only the usual runs');
    assertEquals(ask('marathon à 5:60'), null);
    assertEquals(ask('marathon à 5:00 et 4:00'), null);
    assertEquals(ask('marathon à'), null);
    assertEquals(plain(ask('semi à 5:30').result), '1 h 56 min 02 s');
    assertEquals(plain(ask('semi à 5:30').detail), '21,0975 km à 5 min 30 s/km');
});

test('travel: fuel, its distance, its consumption and its price', () => {
    near(ask('450 km à 6,5 L/100').answer.liters, 29.25);
    near(ask('450 km à 6,5 L/100 km').answer.liters, 29.25);
    near(ask('450 km à 6,5 L aux 100').answer.liters, 29.25);
    near(ask('450 km à 6,5 L per 100 km').answer.liters, 29.25);
    near(ask('450 km à 6,5 L/100 à 1,85 le litre').answer.cost, 54.1125);
    near(ask('450 km à 6,5 L/100 à 1,85 €/l').answer.cost, 54.1125);
    near(ask('450 km 6,5 L/100 gazole 1,85').answer.cost, 54.1125);
    near(ask('100 miles at 10 L/100 km').answer.liters, 16.09344);
    assertEquals(ask('450 km à 6,5 L'), null, 'a consumption is counted per 100 km');
    assertEquals(ask('450 km à 6,5 L/50'), null);
    assertEquals(ask('6,5 L/100'), null, 'no distance');
    assertEquals(ask('450 km à 6,5 L/100 à 1,85 et 2'), null);
    assertEquals(ask('450 km 120 km à 6,5 L/100 km 1'), null);
    assertEquals(ask('450 km à 0 L/100'), null);
    assertEquals(ask('450 km à 6,5 L/100 et 5 L/100'), null);
    assertEquals(plain(ask('450 km à 6,5 L/100').result), '29,25 L');
    assertEquals(plain(ask('450 km à 6,5 L/100 à 1,85 le litre').result), '29,25 L · 54,11 €');
    assertEquals(plain(ask('450 km à 6,5 L/100 à 1,85 le litre').detail), '450 km à 6,5 L/100 km');
});
