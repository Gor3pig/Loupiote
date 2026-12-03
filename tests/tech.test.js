// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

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
const near = (found, expected, message = '') => assert(Math.abs(found - expected) <= Math.max(0.0001, Math.abs(expected) * 0.0005), `${message}: ${found} is not ${expected}`);

test('electricity: the energy of a device, its time and its price', () => {
    near(ask('800 W pendant 2 h').answer.kwh, 1.6);
    near(ask('lave-linge 800 W pendant 2 h').answer.kwh, 1.6);
    near(ask('frigo 150 W 24 h').answer.kwh, 3.6);
    near(ask('1,5 kW pendant 30 min').answer.kwh, 0.75);
    near(ask('2000 W pendant 3 h à 0,25 le kWh').answer.cost, 1.5);
    near(ask('2000 W pendant 3 h à 0,25 €/kWh').answer.cost, 1.5);
    near(ask('2000 W pendant 3 h prix 0,25').answer.cost, 1.5);
    near(ask('10 W toute l\'année').answer.kwh, 87.6);
    near(ask('10 W all year').answer.kwh, 87.6);
    near(ask('10 W par an').answer.kwh, 87.6);
    near(ask('10 W for a year').answer.kwh, 87.6);
    near(ask('100 W pendant 2 jours').answer.kwh, 4.8);
    near(ask('100 W pendant 1 semaine').answer.kwh, 16.8);
    near(ask('100 W pendant 1 mois').answer.kwh, 72);
    for (const phrase of ['800 W', 'pendant 2 h', '800 W 2 h 3 h', '0 W pendant 2 h', '800 W pendant 0 h', '800 W pendant 2 h à 0,25 et 3', '800 W pendant 2 h 5 %',
        '800 W 2 h 5 L', 'abc def ghi jkl 800 W pendant 2 h', '800 W toute l\'année pendant 2 h', 'abc def ghi jkl 800 W pendant 2 h', '800 W pendant 2000000 h'])
        assertEquals(ask(phrase), null, phrase);
    assertEquals(said(ask('2000 W pendant 3 h à 0,25 le kWh')), '6 kWh · 1,50 € | 2 000 W pendant 3 h');
    assertEquals(said(ask('15 W toute l\'année')), '131,4 kWh | 15 W pendant 8 760 h');
});

test('ohm: every pair of volts, amps, ohms and watts gives the others', () => {
    const all = (phrase, volts, amps, ohms, watts) => {
        const found = ask(phrase).answer;
        near(found.volts, volts, `${phrase} volts`);
        near(found.amps, amps, `${phrase} amps`);
        near(found.ohms, ohms, `${phrase} ohms`);
        near(found.watts, watts, `${phrase} watts`);
    };
    all('12 V 2 A', 12, 2, 6, 24);
    all('12 V 6 ohms', 12, 2, 6, 24);
    all('2 A 6 ohms', 12, 2, 6, 24);
    all('24 W 12 V', 12, 2, 6, 24);
    all('24 W 2 A', 12, 2, 6, 24);
    all('24 W 6 ohms', 12, 2, 6, 24);
    all('2 A 12 V', 12, 2, 6, 24);
    all('230 V 10 A', 230, 10, 23, 2300);
    all('5 V 500 mA', 5, 0.5, 10, 2.5);
    all('1 kW 230 V', 230, 1000 / 230, 52.9, 1000);
    all('0,5 A 2 kohms', 1000, 0.5, 2000, 500);
    all('puissance 230 V 16 A', 230, 16, 14.375, 3680);
    all('courant pour 1500 W à 120 V', 120, 12.5, 9.6, 1500);
    all('ohm\'s law 5 V 220 ohm', 5, 5 / 220, 220, 5 * 5 / 220);
    for (const phrase of ['12 V', '12 V 24 V', '12 V 2 A 6 ohms', '12 V 2 A 24 W', '0 V 2 A', '12 V 0 A', '12 V 2 A 3', 'chaudière 12 V 2 A', '12 V 2 A 5 L', 'v a', '2 a', '12 V 2 A 50 %'])
        assertEquals(ask(phrase), null, phrase);
    assertEquals(said(ask('12 V 2 A')), '12 V · 2 A · 6 Ω · 24 W | 12 V · 2 A');
    assertEquals(ask('87,50 à 4').answer.calc, 'partage', 'no ampere in a share');
});

test('screens: pixels per inch by size and by name', () => {
    near(ask('27 pouces 2560x1440').answer.ppi, 108.79);
    near(ask('27 pouces 2560 x 1440').answer.ppi, 108.79);
    near(ask('27 pouces 2560 × 1440').answer.ppi, 108.79);
    near(ask('27" 3840x2160').answer.ppi, 163.18);
    near(ask('27 inch 4k').answer.ppi, 163.18);
    near(ask('27 inch 8k').answer.ppi, 7680 * 1.0 / 27 * Math.hypot(1, 4320 / 7680));
    near(ask('24 pouces full hd').answer.ppi, 91.79);
    near(ask('24 pouces fhd').answer.ppi, 91.79);
    near(ask('24 pouces 1080p').answer.ppi, 91.79);
    near(ask('24 pouces 720p').answer.ppi, Math.hypot(1280, 720) / 24);
    near(ask('24 pouces 1440p').answer.ppi, Math.hypot(2560, 1440) / 24);
    near(ask('24 pouces 2160p').answer.ppi, Math.hypot(3840, 2160) / 24);
    near(ask('24 pouces hd').answer.ppi, Math.hypot(1280, 720) / 24);
    near(ask('24 pouces qhd').answer.ppi, Math.hypot(2560, 1440) / 24);
    near(ask('24 pouces wqhd').answer.ppi, Math.hypot(2560, 1440) / 24);
    near(ask('24 pouces uhd').answer.ppi, Math.hypot(3840, 2160) / 24);
    near(ask('ppp 6,1 pouces 2532x1170').answer.ppi, 457.25);
    for (const phrase of ['27 pouces', '2560x1440', '27 pouces 0x1440', '0 pouces 2560x1440', '27 pouces 2560x1440 3840x2160', '27 pouces 3k', '27 pouces 5k',
        '27 pouces 2560x1440 chat', '27 pouces 2560x1440 5 kg', '27 pouces 2560x1440 50 %', '27 pouces 2560x1440 3', '27 pouces 4k 8k'])
        assertEquals(ask(phrase), null, phrase);
    assertEquals(said(ask('27 pouces 2560x1440')), '108,79 ppp | 27 pouces, 2 560 × 1 440');
    assertEquals(said(ask('27 inch 2560x1440', 'en-US')), '108.79 ppi | 27 inches, 2,560 × 1,440');
});

test('raid: the capacity of each level, and the numbers of disks it allows', () => {
    const usable = phrase => ask(phrase).answer.usable_tb;
    const failures = phrase => ask(phrase).answer.failures;
    near(usable('raid 0 3 disques 2 To'), 6);
    near(usable('raid 0 2 x 2 To'), 4);
    near(usable('raid 1 2 disques 2 To'), 2);
    near(usable('raid 5 3 disques 2 To'), 4);
    near(usable('raid 5 8 x 2 To'), 14);
    near(usable('raid 6 4 disques 2 To'), 4);
    near(usable('raid 6 8 x 2 To'), 12);
    near(usable('raid 10 4 disques 2 To'), 4);
    near(usable('raid 10 8 disques 2 To'), 8);
    near(usable('raid10 4x1 To'), 2);
    near(usable('raid5 4x500 Go'), 1.5);
    near(usable('raid 5 4 disks of 4 TB'), 12);
    near(usable('raid 5 4 drives 4 TB'), 12);
    near(usable('raid 5 4 x 4000 Go'), 12);
    near(usable('raid 5 4 x 4000000 Mo'), 12);
    assertEquals(failures('raid 0 3 disques 2 To'), 0);
    assertEquals(failures('raid 1 2 disques 2 To'), 1);
    assertEquals(failures('raid 1 3 disques 2 To'), 2);
    near(usable('raid 1 3 disques 2 To'), 2);
    assertEquals(failures('raid 5 3 disques 2 To'), 1);
    assertEquals(failures('raid 6 4 disques 2 To'), 2);
    assertEquals(failures('raid 10 4 disques 2 To'), 1);
    for (const phrase of ['raid 0 1 disque 2 To', 'raid 1 1 disque 2 To', 'raid 5 2 disques 2 To', 'raid 6 3 disques 2 To', 'raid 10 3 disques 2 To',
        'raid 10 5 disques 2 To', 'raid 10 2 disques 2 To', 'raid 7 4 disques 2 To', 'raid 5', 'raid 5 4 disques', 'raid 5 2 To', 'raid 5 4 disques 0 To', 'raid 5 2,5 disques 2 To',
        'raid 5 4 disques 2 To 3 To', 'raid 5 4 disques 2 To chat', 'raid', 'disques 4 x 2 To', 'raid 5 4 disques 2 kg', 'raid 5 4 x 2'])
        assertEquals(ask(phrase), null, phrase);
    assertEquals(said(ask('raid 5 4 disques de 4 To')), '12 To utiles | RAID 5, 4 disques de 4 To · pannes tolérées : 1');
    assertEquals(plain(ask('raid 5 4 disks of 4 TB', 'en-US').result), '12 TB usable');
});

test('batteries: the energy of a cell and the life of a battery', () => {
    near(ask('3000 mAh 3,7 V').answer.wh, 11.1);
    near(ask('3 Ah 12 V').answer.wh, 36);
    near(ask('batterie 100 Ah 12 V').answer.wh, 1200);
    near(ask('50 Wh à 10 W').answer.hours, 5);
    near(ask('1,2 kWh à 300 W').answer.hours, 4);
    near(ask('autonomie 40 Wh 8 W').answer.hours, 5);
    near(ask('battery life 99 Wh at 20 W').answer.hours, 4.95);
    for (const phrase of ['3000 mAh', '12 V', '50 Wh', '10 W', '3000 mAh 3,7 V 2 W', '50 Wh à 0 W', '50 Wh 10 W 5 W', '3000 mAh 3,7 V chat', '3000 mAh 3,7 V 5 kg', '50 Wh à 10 W 20 %',
        '3000 mAh 5 Ah 12 V'])
        assertEquals(ask(phrase), null, phrase);
    assertEquals(said(ask('50 Wh à 10 W')), '5 h | 50 Wh à 10 W');
    assertEquals(said(ask('20000 mAh 3,7 V')), '74 Wh | 20 000 mAh sous 3,7 V');
    assertEquals(plain(ask('99 Wh à 15 W').result), '6 h 36 min');
});

test('thermostat: degrees to marks and marks to degrees', () => {
    near(ask('180 °C en thermostat').answer.thermostat, 6);
    near(ask('180°C thermostat').answer.thermostat, 6);
    near(ask('210 degrés thermostat').answer.thermostat, 7);
    near(ask('200 °C thermostat').answer.thermostat, 20 / 3);
    near(ask('180 C to gas mark').answer.thermostat, 6);
    near(ask('th 7').answer.celsius, 210);
    near(ask('th7').answer.celsius, 210);
    near(ask('thermostat6 en °C').answer.celsius, 180);
    near(ask('four thermostat 8').answer.celsius, 240);
    near(ask('thermostat 6/7').answer.celsius, 195);
    near(ask('thermostat 15').answer.celsius, 450);
    near(ask('thermostat 0,5').answer.celsius, 15);
    for (const phrase of ['thermostat 16', 'thermostat 0', 'thermostat', 'th', '180 °C', 'thermostat 6 7', 'thermostat 6 et 7 chat', '0 °C thermostat', '180 °C 200 °C thermostat', 'th 6 5 kg', 'th 6/7/8'])
        assertEquals(ask(phrase), null, phrase);
    assertEquals(said(ask('180 °C en thermostat')), 'thermostat 6 | 180 °C');
    assertEquals(said(ask('th 7')), '210 °C | thermostat 7');
    assertEquals(plain(ask('200 °C thermostat').result), 'thermostat 6,67');
});
