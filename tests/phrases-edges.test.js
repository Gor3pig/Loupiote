// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// The edges of the calculations on hours and dates: each limit on both sides, so that moving it by
// one is noticed.

import {easter, elapsed, isoWeek, mondayOfWeek} from '../src/core/calendar.js';
import {formatDuration} from '../src/core/durations.js';
import {evaluateSentence} from '../src/core/natural.js';
import {tokenize} from '../src/core/phrase.js';
import {CORPUS_NOW} from './phrase-corpus.js';
import {assert, assertEquals, test} from './harness.js';
import {translator} from './po.js';

const FR = translator('fr');
const EN = translator('en');
const ask = (phrase, now = CORPUS_NOW, locale = 'fr-FR') =>
    evaluateSentence(phrase, {now, zone: 'Europe/Paris', locale, gettext: locale.startsWith('fr') ? FR : EN});
const plain = text => text.replace(/[\u00a0\u202f]/g, ' ');
const detail = (phrase, now) => plain(ask(phrase, now).detail);
const kinds = text => tokenize(text).map(token => token.type).join(' ');
const first = text => tokenize(text)[0];
const DAY = 86400000;

test('tokens: the length of a text, days, years, months, times', () => {
    assert(tokenize('a'.repeat(80)) !== null && tokenize('a'.repeat(81)) === null, 'eighty characters at most');
    assertEquals(kinds('31 mars'), 'date');
    assertEquals(kinds('32 mars'), 'num month');
    assertEquals(kinds('0 mars'), 'num month');
    assertEquals(kinds('31 avril'), 'num month');
    assertEquals(kinds('1er mars'), 'date');
    assertEquals(kinds('premier mars'), 'date');
    assertEquals(kinds('1600'), 'year');
    assertEquals(kinds('1599'), 'num');
    assertEquals(kinds('2400'), 'year');
    assertEquals(kinds('2401'), 'num');
    assertEquals(kinds('31/12'), 'date');
    assertEquals(kinds('25/13'), 'word');
    assertEquals(kinds('0/5'), 'word');
    assertEquals(kinds('29/02/2028'), 'date');
    assertEquals(kinds('29/02/2027'), 'word');
    assertEquals(first('25/12/27').y, 2027);
    assertEquals(first('25/12/99').y, 2099);
    assertEquals(first('25/12/2027').y, 2027);
    assertEquals(kinds('25.12.2027'), 'date');
    assertEquals(kinds('march 15'), 'date');
    assertEquals(kinds('march 12 2027'), 'date');
    assertEquals(first('march 12 2027').y, 2027);
    assertEquals(kinds('march 2027'), 'month');
    assertEquals(kinds('mars'), 'month');
    assertEquals(kinds('mar'), 'word');
    assertEquals(kinds('may'), 'word');
    assertEquals(kinds('may 2027'), 'month');
    assertEquals(kinds('aujourd\'hui'), 'date');
    assertEquals(first('demain').offset, 1);
    assertEquals(first('hier').offset, -1);
    assertEquals(first('today').offset, 0);
});

test('tokens: times of day and hours', () => {
    const at = text => [first(text).h, first(text).m];
    assertEquals(at('12pm'), [12, 0]);
    assertEquals(at('12am'), [0, 0]);
    assertEquals(at('1pm'), [13, 0]);
    assertEquals(kinds('13pm'), 'word');
    assertEquals(kinds('0am'), 'word');
    assertEquals(at('9:59am'), [9, 59]);
    assertEquals(kinds('9:60am'), 'word');
    assertEquals(at('9 pm'), [21, 0]);
    assertEquals(at('9:59'), [9, 59]);
    assertEquals(kinds('9:60'), 'word');
    assertEquals(at('9h59'), [9, 59]);
    assertEquals(kinds('9h60'), 'word');
    assertEquals(at('9h5'), [9, 5]);
    assertEquals(at('9 moins quart'.replace(' ', 'h ')), [8, 45]);
    assertEquals(at('9h moins le quart'), [8, 45]);
    assertEquals(kinds('9h moins le'), 'hm op word');
    assertEquals(at('9h et demi'), [9, 30]);
    assertEquals(at('9h et quart'), [9, 15]);
    assertEquals(at('0h et demie'), [0, 30]);
    assertEquals(kinds('24h et demie'), 'hm word word', 'no half past 24');
    assertEquals(at('4 h 20'), [4, 20]);
    assertEquals(at('2 hours 15'), [2, 15]);
    assertEquals(at('1h 20 min'), [1, 20]);
    assertEquals(kinds('1h 20 jours'), 'hm cal');
    assertEquals(kinds('1h 20 %'), 'hm pct');
    assertEquals(kinds('3 h 200'), 'hm num');
    assertEquals(kinds('3 h 20 3 h'), 'hm num hm', 'a number before another is no minutes');
    assertEquals(first('10 heures').spelled, true);
    assertEquals(first('10 h').spelled, false);
    assertEquals(first('10h').spelled, undefined);
    assertEquals(first('37h30').h, 37);
    assertEquals(first('1,5h').minutes, 90);
    assertEquals(first('1,5 h').minutes, 90);
    assertEquals(kinds('1.5 hours'), 'dec');
    assertEquals(at('8h du soir'), [20, 0]);
    assertEquals(at('8h du matin'), [8, 0]);
    assertEquals(at('12h du matin'), [0, 0]);
    assertEquals(at('8h de l\'après-midi'), [20, 0]);
    assertEquals(at('8 in the evening'.replace(' in', 'h in')), [20, 0]);
    assertEquals(kinds('20h du soir'), 'hm word word');
    assertEquals(kinds('9am du soir'), 'hm word word');
    assertEquals(first('3h divisé par 4').type, 'hm');
    assertEquals(kinds('3h divisé par 4'), 'hm op num');
    assertEquals(kinds('3h divise 4'), 'hm word num');
    assertEquals(kinds('3h multiplied by 4'), 'hm op num');
});

test('tokens: spans of days and working days', () => {
    assertEquals(kinds('du 3 au 25 décembre'), 'word date word date');
    assertEquals(tokenize('du 3 au 25 décembre')[1], {type: 'date', y: null, m: 12, d: 3});
    assertEquals(tokenize('entre le 3 et le 25 décembre 2027')[2].y, 2027);
    assertEquals(kinds('31 au 15 avril'), 'num word date');
    assertEquals(kinds('3 au 25/12'), 'num word date');
    assertEquals(kinds('3 au 25'), 'num word num');
    assertEquals(kinds('10 jours ouvrés'), 'biz');
    assertEquals(kinds('10 jours ouvrables'), 'biz');
    assertEquals(kinds('10 jours de travail'), 'biz');
    assertEquals(kinds('10 working days'), 'biz');
    assertEquals(kinds('10 business day'), 'biz');
    assertEquals(kinds('10 jours'), 'cal');
    assertEquals(kinds('10 d'), 'num word', 'a lone "d" is the one of "d\'heures"');
    assertEquals(kinds('10d'), 'cal');
    assertEquals(kinds('10j'), 'cal');
    assertEquals(kinds('45mn'), 'min');
    assertEquals(first('10 jours ouvrés').n, 10);
});

test('durations: the clock and the day of an answer', () => {
    assertEquals(formatDuration(-0.4, 'fr-FR'), '0 min');
    assertEquals(formatDuration(-1, 'fr-FR'), '−1 min');
    assertEquals(formatDuration(59.6, 'fr-FR'), '1 h');
    assertEquals(formatDuration(125, 'fr-FR'), '2 h 05 min');
    assertEquals(ask('24h + 1h').answer, {calc: 'somme-durees', minutes: 1500}, '24h is no time of day');
    assertEquals(ask('23h + 1h').answer, {calc: 'heure-plus-duree', time: '00:00', day_offset: 1});
    assertEquals(detail('23h + 1h'), '23:00 + 1 h · le lendemain · en durée : 24 h');
    assertEquals(detail('23h + 59 min'), '23:00 + 59 min');
    assertEquals(detail('22h + 30h'), '22:00 + 30 h · 2 jours plus tard · en durée : 52 h');
    assertEquals(detail('1h - 50h'), '01:00 − 50 h · 3 jours avant');
    assertEquals(ask('1h - 50h').answer.day_offset, -3);
    assertEquals(detail('1h10 - 2h'), '01:10 − 2 h · la veille');
    assertEquals(detail('6h + 20h'), '6 h + 20 h · 1 560 min · en heure : 02:00');
    assertEquals(detail('5h + 18h50'), '5 h + 18 h 50 min · 1 430 min');
    assertEquals(detail('5h + 19h'), '5 h + 19 h · 1 440 min · en heure : 00:00');
    assertEquals(ask('7h + 1h').answer.calc, 'heure-plus-duree');
    assertEquals(ask('6h + 1h').answer.calc, 'somme-durees');
    assertEquals(ask('6:00 + 1h').answer.calc, 'heure-plus-duree', 'a colon says it is a time');
    assertEquals(ask('8h + 1h + 30 min').answer, {calc: 'somme-durees', minutes: 570}, 'three terms are a sum');
    assertEquals(ask('midi + 2h').answer, {calc: 'heure-plus-duree', time: '14:00', day_offset: 0});
    assertEquals(ask('midi + 2h').also, []);
    assertEquals(ask('quelle heure 3h15 + 2h50').answer, {calc: 'heure-plus-duree', time: '06:05', day_offset: 0});
    assertEquals(ask('quelle heure 3h15 + 2h50').also, []);
    assertEquals(ask('somme 3h15 + 2h50').answer, {calc: 'somme-durees', minutes: 365});
    assertEquals(ask('somme 3h15 + 2h50').also, []);
    assertEquals(ask('3h15 + 2h50').also, [{calc: 'heure-plus-duree', time: '06:05', day_offset: 0}]);
    assertEquals(ask('total 2h 3h').answer.minutes, 300);
    assertEquals(ask('total 2h 3h - 1h').answer.minutes, 240);
    for (const text of ['2h 3h', '+ 2h', '2h +', '2h + + 3h', '2h + 3h +', '2h', '2h + chat', 'total 2h'])
        assertEquals(ask(text), null, text);
});

test('durations: between two times, in a while, until a time', () => {
    assertEquals(ask('de 24h à 6h').answer.minutes, 360);
    assertEquals(ask('de 25h à 6h'), null);
    assertEquals(ask('de 9h à 9h').answer.minutes, 0);
    assertEquals(plain(ask('de 9h à 9h').detail), 'de 09:00 à 09:00 · 0 min');
    assertEquals(ask('entre 9h - 17h').answer.minutes, 480);
    for (const text of ['entre - 9h 17h', 'entre 9h - - 17h', 'entre 9h + 17h', '9h 17h', 'à 9h 17h', 'entre 9h et 17h le 3/12 le 4/12', 'entre 9h et 17h et 18h'])
        assertEquals(ask(text), null, text);
    assertEquals(ask('9h et 17h').answer.minutes, 480);
    assertEquals(ask('de 9h 17h').answer.minutes, 480);
    assertEquals(ask('de 22h à 6h le 3/12').answer.minutes, 480);
    assertEquals(detail('de 22h à 6h le 3/12'), 'de 22:00 à 06:00 le lendemain · vendredi 3 décembre · 480 min');
    assertEquals(detail('de 22h à 6h demain'), 'de 22:00 à 06:00 le lendemain · mercredi 10 mars · 480 min');
    assertEquals(detail('de 22h à 6h aujourd\'hui'), 'de 22:00 à 06:00 le lendemain · mardi 9 mars · 480 min');
    assertEquals(ask('de 9h à 9h le 3/12').answer.minutes, 0);
    assert(!ask('de 9h à 9h le 3/12').detail.includes('lendemain'), 'the same minute is not the next day');
    assert(!ask('de 1h à 4h le 29/03').detail.includes('changement'), 'an ordinary night');
    assertEquals(ask('dans 0 min'), null);
    assertEquals(ask('dans 1 min').answer.time, '14:21');
    assertEquals(ask('dans 2400 h').answer.minutes === undefined && ask('dans 2400 h').answer.day_offset, 100);
    assertEquals(ask('dans 2401 h'), null, 'a hundred days at most');
    assertEquals(ask('3h dans'), null, 'the time comes after "dans"');
    assertEquals(ask('3h de plus'), null);
    assertEquals(ask('dans 30 min').answer, {calc: 'heure-plus-duree', time: '14:50', day_offset: 0});
    assertEquals(ask('dans 10 h').answer, {calc: 'heure-plus-duree', time: '00:20', day_offset: 1});
    assertEquals(ask('dans 9 h 40').answer, {calc: 'heure-plus-duree', time: '00:00', day_offset: 1});
    assertEquals(ask('dans 9 h 39').answer, {calc: 'heure-plus-duree', time: '23:59', day_offset: 0});
    assertEquals(ask('jusqu\'à 24h'), null);
    assertEquals(ask('jusqu\'à 14h20').answer.minutes, 0);
    assertEquals(plain(ask('jusqu\'à 14h20').detail), 'jusqu’à 14:20, aujourd’hui · 0 min');
    assertEquals(ask('jusqu\'à 14h19').answer.minutes, 1439);
    assertEquals(plain(ask('jusqu\'à 14h19').detail), 'jusqu’à 14:19, demain · 1 439 min');
    assertEquals(ask('jusqu\'à 14h21').answer.minutes, 1);
    assertEquals(ask('jusqu\'à 18h 19h'), null);
    assertEquals(ask('45 min avant 18h').answer.time, '17:15');
    assertEquals(ask('3 h après 23h').answer, {calc: 'heure-plus-duree', time: '02:00', day_offset: 1});
    assertEquals(ask('18h avant 45 min'), null);
    assertEquals(ask('45 min 18h'), null);
    assertEquals(ask('45 min avant 24h'), null);
    assertEquals(plain(ask('45 min avant 18h').detail), '18:00 − 45 min');
    assertEquals(plain(ask('1 h après 23h30').detail), '23:30 + 1 h · le lendemain');
});

test('durations: decimal hours and parts of a duration', () => {
    assertEquals(ask('2,5 h 3 h'), null);
    assertEquals(ask('1,75 h').answer.minutes, 105);
    assertEquals(ask('4h45 en décimal').answer.minutes, 285);
    assertEquals(ask('4h45'), null, 'without a word that asks for it, a time is not converted');
    assertEquals(ask('1,75 h en décimal').answer.minutes, 105, 'already decimal: said as hours and minutes');
    assertEquals(ask('5 x 7h30').answer.minutes, 2250);
    assertEquals(ask('5 / 7h30'), null);
    assertEquals(ask('9999999 h x 9'), null, 'too long a duration');
    assertEquals(ask('50 pourcent de 2h').answer.minutes, 60);
    assertEquals(ask('2h x 3 x 4'), null);
    assertEquals(ask('2h x 3 x'), null);
    assertEquals(ask('la moitié de 3h').answer.minutes, 90);
    assertEquals(ask('un quart de 2h').answer.minutes, 30);
    assertEquals(ask('trois quarts de 2h').answer.minutes, 90);
    assertEquals(ask('deux tiers de 3h').answer.minutes, 120);
    assertEquals(ask('un tiers de 3h').answer.minutes, 60);
    assertEquals(ask('half of 3h').answer.minutes, 90);
    assertEquals(ask('a quarter of 2h').answer.minutes, 30);
    assertEquals(ask('three quarters of 2h').answer.minutes, 90);
    assertEquals(ask('two thirds of 3h').answer.minutes, 120);
    assertEquals(ask('moitié 2h 3h'), null);
    assertEquals(ask('37h30 / 5').answer.minutes, 450);
    assertEquals(ask('37h30 / 0'), null);
    assertEquals(ask('3h partagé en 4').answer.minutes, 45);
    assertEquals(plain(ask('7h30 x 5').detail), '7 h 30 min × 5 · 2 250 min');
    assertEquals(plain(ask('5 x 7h30').detail), '5 × 7 h 30 min · 2 250 min');
    assertEquals(plain(ask('25 % de 8 h').detail), '25 % × 8 h · 120 min');
    assertEquals(plain(ask('37h30 / 5').detail), '37 h 30 min ÷ 5 · 450 min');
    assertEquals(plain(ask('la moitié de 3h').detail), '0,5 × 3 h · 90 min');
    assertEquals(plain(ask('4h45 en décimal').detail), '4 h 45 min · 285 min');
});

test('the calendar: the year of an Easter, the weeks of a year, the days of an age', () => {
    // Oudin's way of reckoning Easter, apart from the one in the code.
    const oudin = year => {
        const c = Math.floor(year / 100);
        const n = year - 19 * Math.floor(year / 19);
        const k = Math.floor((c - 17) / 25);
        let i = c - Math.floor(c / 4) - Math.floor((c - k) / 3) + 19 * n + 15;
        i -= 30 * Math.floor(i / 30);
        i -= Math.floor(i / 28) * (1 - Math.floor(i / 28) * Math.floor(29 / (i + 1)) * Math.floor((21 - n) / 11));
        let j = year + Math.floor(year / 4) + i + 2 - c + Math.floor(c / 4);
        j -= 7 * Math.floor(j / 7);
        const l = i - j;
        const month = 3 + Math.floor((l + 40) / 44);
        return Date.UTC(year, month - 1, l + 28 - 31 * Math.floor(month / 4));
    };
    for (let year = 1583; year <= 2600; year++)
        assertEquals(easter(year), oudin(year), `Easter ${year}`);
    assertEquals(mondayOfWeek(2020, 53), Date.UTC(2020, 11, 28));
    assertEquals(mondayOfWeek(2021, 53), null);
    assertEquals(mondayOfWeek(2027, 52), Date.UTC(2027, 11, 27));
    assertEquals(mondayOfWeek(2027, 0), null);
    assertEquals(mondayOfWeek(2027, 1), Date.UTC(2027, 0, 4));
    assertEquals(isoWeek(Date.UTC(2020, 11, 31)), [2020, 53]);
    assertEquals(isoWeek(Date.UTC(2021, 0, 3)), [2020, 53]);
    assertEquals(isoWeek(Date.UTC(2021, 0, 4)), [2021, 1]);
    assertEquals(elapsed(Date.UTC(2027, 0, 31), Date.UTC(2027, 2, 1)), {years: 0, months: 0, days: 29});
    assertEquals(elapsed(Date.UTC(2027, 0, 31), Date.UTC(2027, 2, 3)), {years: 0, months: 1, days: 0}, 'a month from the 31st runs on into March');
    assertEquals(elapsed(Date.UTC(2026, 2, 9), Date.UTC(2027, 2, 9)), {years: 1, months: 0, days: 0});
    assertEquals(elapsed(Date.UTC(2026, 2, 10), Date.UTC(2027, 2, 9)), {years: 0, months: 11, days: 27});
});

test('dates: how far a date may be, and which year it takes', () => {
    const today = Date.UTC(2027, 2, 9);
    const text = ms => `${new Date(ms).getUTCDate()}/${new Date(ms).getUTCMonth() + 1}/${new Date(ms).getUTCFullYear()}`;
    assert(ask(`quel jour le ${text(today + 146000 * DAY)}`), 'a little less than 400 years ahead');
    assertEquals(ask(`quel jour le ${text(today + 146001 * DAY)}`), null);
    assert(ask(`quel jour le ${text(today - 146000 * DAY)}`), 'and as far back');
    assertEquals(ask(`quel jour le ${text(today - 146001 * DAY)}`), null);
    assertEquals(ask('jours entre le 25/12 et le 3/1').answer.days, 9);
    assertEquals(ask('jours entre le 20/12 et le 5/1/2027').answer.days, 16);
    assertEquals(ask('jours entre le 15/03 et le 20/05/2027').answer.days, 66);
    assertEquals(ask('jours entre le 3/12 et aujourd\'hui').answer.days, 269);
    assertEquals(ask('jours entre aujourd\'hui et le 3/12').answer.days, 269);
    assertEquals(ask('jours entre le 1/3'), null);
    assertEquals(plain(ask('jours entre le 1/3/2027 et le 7/3/2027').detail).includes('semaine'), false);
    assert(plain(ask('jours entre le 1/3/2027 et le 8/3/2027').detail).endsWith('1 semaine'), 'a week');
    assert(plain(ask('jours entre le 1/3/2027 et le 15/3/2027').detail).endsWith('2 semaines'), 'two weeks, no days');
    assert(plain(ask('jours entre le 1/3/2027 et le 16/3/2027').detail).endsWith('2 semaines et 1 jour'), 'two weeks and a day');
    assertEquals(ask('jours entre le 8/3/2027 et le 1/3/2027').answer.days, 7);
    assertEquals(ask('jours jusqu\'au 14/7').answer.days, 127);
    assertEquals(ask('jours avant le 14/7').answer.days, 127);
    assertEquals(ask('combien de semaines avant le 14/7').answer.days, 127);
    assertEquals(plain(ask('quel jour le 9/03/2027').detail), 'aujourd’hui · semaine 10');
    assertEquals(plain(ask('quel jour le 8/03/2027').detail), 'il y a 1 jour · semaine 10');
    assertEquals(plain(ask('quel jour le 10/03/2027').detail), 'dans 1 jour · semaine 10');
    assertEquals(ask('quel jour le 4/12', CORPUS_NOW, 'fr-FR').answer.weekday, 6);
    assertEquals(ask('quel jour le 4/12', CORPUS_NOW, 'en-US').answer.weekday, 1, 'April 12th where the month comes first');
});

test('weeks: the number, the Monday, the span', () => {
    for (const text of ['semaine 12 2027 5', 'semaine 12,5', 'semaine 12 13', 'semaine 12 1/3/2027', 'semaine 0', 'semaine 53', 'semaine 54'])
        assertEquals(ask(text), null, text);
    assertEquals(ask('semaine 53 2026').answer.monday, '2026-12-28');
    assertEquals(ask('semaine 12 2028').answer.monday, '2028-03-20');
    assertEquals(ask('semaine 52').answer.monday, '2027-12-27');
    assertEquals(plain(ask('semaine 12').detail), 'semaine 12 de 2027');
    assertEquals(plain(ask('semaine 1/01/2027').detail), 'du lundi 28 décembre 2026 au dimanche 3 janvier 2027 · semaine 53 de 2026');
    assertEquals(plain(ask('semaine du 29/03/2027').detail), 'du lundi 29 mars au dimanche 4 avril 2027');
    assertEquals(plain(ask('semaine du 8/03/2027').detail), 'du lundi 8 au dimanche 14 mars 2027');
    assertEquals(plain(ask('semaine du 14/03/2027').detail), 'du lundi 8 au dimanche 14 mars 2027');
    assertEquals(ask('semaine du 15/03/2027').answer.week, 11);
    assertEquals(plain(ask('week 12', CORPUS_NOW, 'en-US').detail), 'week 12 of 2027');
});

test('dates: plus and minus a while, ages, working days, holidays', () => {
    for (const text of ['25/12 +', '25/12 + 45', '25/12 45 jours', '25/12 + + 3 jours', '+ 3 jours', '45 jours après avant le 25/12',         'date dans 3 jours 5h', '25/12 + 3 jours +', '31/02 + 3 jours'])
        assertEquals(ask(text), null, text);
    assertEquals(ask('25/12 + 1 an et 2 mois').answer.date, '2029-02-25');
    assertEquals(ask('25/12 + 1 an - 2 mois').answer.date, '2028-10-25');
    assertEquals(ask('quel jour dans 2 mois et 3 jours').answer.date, '2027-05-12');
    assertEquals(ask('10 jours après le 31/12/2027').answer.date, '2028-01-10');
    assertEquals(ask('10 jours avant le 31/12/2027').answer.date, '2027-12-21');
    assertEquals(ask('25/12 - 45 jours').answer.date, '2027-11-10');
    assertEquals(ask('25/12/2027 + 400 ans'), null, 'four hundred years is too far');
    assertEquals(ask('25/12/2027 + 398 ans').answer.date, '2425-12-25');
    assertEquals(plain(ask('25/12 + 45 jours').detail), 'samedi 25 décembre 2027 + 45 jours');
    assertEquals(plain(ask('quelle date dans 6 semaines').detail), 'aujourd’hui + 6 semaines');
    assertEquals(ask('25/12 + 45 jours').also, [{calc: 'jour-semaine', weekday: 2}]);

    assertEquals(plain(ask('depuis aujourd\'hui').result), '0 an');
    assertEquals(plain(ask('depuis le 9/03/2027').result), '0 an');
    assertEquals(ask('depuis le 10/03/2027'), null);
    assertEquals(plain(ask('depuis le 9/02/2027').result), '1 mois');
    assertEquals(plain(ask('depuis le 8/03/2027').result), '1 jour');
    assertEquals(plain(ask('depuis le 9/03/2026').result), '1 an');
    assertEquals(plain(ask('depuis le 9/02/2027').detail), 'depuis le mardi 9 février 2027 · 28 jours');
    assertEquals(plain(ask('âge 9/03/2000').detail), '27 ans · anniversaire aujourd’hui');
    assertEquals(plain(ask('âge 12/03/1980').detail), '46 ans, 11 mois et 25 jours · anniversaire dans 3 jours');
    assertEquals(ask('âge 9 mars').answer, {calc: 'anciennete', years: 0, months: 0, days: 0});
    assertEquals(ask('âge 10 mars').answer, {calc: 'anciennete', years: 0, months: 11, days: 27});

    assertEquals(ask('0 jours ouvrés après le 3/12'), null);
    assertEquals(ask('5001 jours ouvrés après le 3/12'), null);
    assertEquals(ask('1 jour ouvré après le 3/12').answer.date, '2027-12-06');
    assertEquals(ask('jours ouvrés en mars').answer.days, 22);
    assertEquals(ask('jours ouvrés en février').answer.days, 21);
    assertEquals(ask('jours ouvrés en février 2027').answer.days, 20);
    assertEquals(ask('jours ouvrés entre le 31/03/2027 et le 1/03/2027'), null);
    assertEquals(ask('jours ouvrés du 29/03/2027 au 30/03/2027').answer.days, 1);
    assertEquals(ask('jours ouvrés du 26/03/2027 au 29/03/2027').answer.days, 1);
    assertEquals(ask('jours ouvrés du 23/12/2026 au 4/01/2027').answer.days, 7);
    assert(detail('jours ouvrés du 23/12/2026 au 4/01/2027').endsWith('2 fériés déduits'), detail('jours ouvrés du 23/12/2026 au 4/01/2027'));
    assert(detail('jours ouvrés en mars').endsWith('1 férié déduit'), detail('jours ouvrés en mars'));
    assert(detail('jours ouvrés du 1/12 au 31/12').endsWith('aucun férié'), detail('jours ouvrés du 1/12 au 31/12'));
    assert(detail('jours ouvrés du 1/12 au 31/12').includes('inclus'), 'both ends counted');
    assertEquals(ask('jours ouvrés en 2027').answer.days, 254);
    assertEquals(ask('1 jour ouvré en 2027'), null);
    assertEquals(ask('jours ouvrés'), null, 'nothing to count');
});

test('holidays: names, years, the next one', () => {
    assertEquals(ask('pentecôte 2027').answer.date, '2027-05-16');
    assertEquals(ask('pentecôte 2027').also, [{calc: 'jour-semaine', weekday: 7}, {calc: 'feries', date: '2027-05-17'}]);
    assertEquals(ask('lundi de pentecôte 2027').answer.date, '2027-05-17');
    assertEquals(ask('quand est noël').answer.date, '2027-12-25');
    assertEquals(ask('noël'), null, 'a name alone is a name to look for');
    assertEquals(ask('noël 2027'), null);
    assertEquals(ask('date du nouvel an').answer.date, '2028-01-01', 'a holiday gone by: the next one');
    assertEquals(ask('date du nouvel an 2027').answer.date, '2027-01-01');
    assertEquals(ask('pâques').answer.date, '2027-03-28');
    assertEquals(plain(ask('pâques').detail), 'Pâques · lundi de Pâques le 29 mars');
    assertEquals(plain(ask('pentecôte 2027').detail), 'Pentecôte · lundi de Pentecôte le 17 mai');
    assertEquals(plain(ask('ascension 2027').detail), 'Ascension');
    assertEquals(ask('pâques 2027 2028'), null);
    assertEquals(ask('pâques 12'), null);
    assertEquals(ask('fériés 2027 12'), null);
    assertEquals(ask('fériés 12'), null);
    assertEquals(ask('quand est pâques').answer.date, '2027-03-28');
    assertEquals(ask('pâques vacances'), null);
    for (const [phrase, date] of [['date de toussaint 2027', '2027-11-01'], ['date de l\'armistice 2027', '2027-11-11'], ['date assomption 2027', '2027-08-15'],
        ['date fête nationale 2027', '2027-07-14'], ['date fête du travail 2027', '2027-05-01'], ['date victoire 2027', '2027-05-08'], ['ascension 2027', '2027-05-06'],
        ['when is christmas 2027', '2027-12-25'], ['easter monday 2027', '2027-03-29'], ['whit monday 2027', '2027-05-17'], ['when is bastille day 2027', '2027-07-14']])
        assertEquals(ask(phrase).answer.date, date, phrase);
    assertEquals(ask('prochain jour férié').answer.date, '2027-03-29');
    assertEquals(plain(ask('prochain jour férié').detail), 'lundi de Pâques · dans 20 jours');
    const late = Date.UTC(2027, 11, 26, 12);
    assertEquals(ask('prochain jour férié', late).answer.date, '2028-01-01');
    assertEquals(plain(ask('prochain jour férié', late).detail), 'jour de l’An · dans 6 jours');
    assertEquals(plain(ask('next public holiday', Date.UTC(2027, 11, 25, 12), 'en-US').detail), 'Christmas · today');
    assertEquals(plain(ask('prochain jour férié', Date.UTC(2027, 11, 25, 12)).detail), 'Noël · aujourd’hui');
    assertEquals(ask('fériés 2027').answer.count, 7);
    assertEquals(plain(ask('fériés 2027').result), '7 fériés en semaine');
    assertEquals(ask('fériés 2024').answer.count, 10);
});

test('more edges: minutes after hours, quarters, equal times, named days, far dates', () => {
    const at = text => [first(text).h, first(text).m];
    assertEquals(kinds('3 h 59'), 'hm');
    assertEquals(kinds('3 h 60'), 'hm num');
    assertEquals(at('3 h 59'), [3, 59]);
    assertEquals(at('23h et demie'), [23, 30]);
    assertEquals(at('23h moins le quart'), [22, 45]);
    assertEquals(at('9h15 et demie'), [9, 45]);
    assertEquals(at('11h du soir'), [23, 0]);
    assertEquals(at('12h du soir'), [12, 0]);
    assertEquals(ask('9h59 + 1 min').answer.time, '10:00');
    assertEquals(ask('23h59 + 1 min').answer, {calc: 'heure-plus-duree', time: '00:00', day_offset: 1});
    assertEquals(ask('2h - 2h').answer, {calc: 'somme-durees', minutes: 0});
    assertEquals(plain(ask('2h - 2h').detail), '2 h − 2 h · 0 min');
    assertEquals(plain(ask('7h - 7h').detail), '07:00 − 7 h');
    // Dates named by a word, and the day they are.
    assertEquals(ask('quel jour demain').answer.weekday, 3);
    assertEquals(ask('quel jour hier').answer.weekday, 1);
    assertEquals(ask('depuis hier').answer, {calc: 'anciennete', years: 0, months: 0, days: 1});
    assertEquals(detail('de 22h à 6h hier'), 'de 22:00 à 06:00 le lendemain · lundi 8 mars · 480 min');
    assertEquals(ask('jours du 25/12 au 25/12/2027').answer.days, 0);
    // A year-less date as far as eight years away (the leap day after 2096), and as far back.
    const far = Date.UTC(2096, 5, 1, 12);
    assertEquals(ask('quel jour le 29/02', far).result.includes('2104'), true);
    assertEquals(ask('âge 29/02', Date.UTC(2104, 0, 15, 12)).answer.years, 7);
    assertEquals(ask('jours ouvrés du 1/12/2027 au 1/12/2027').answer.days, 1);
    assertEquals(ask('5000 jours ouvrés après le 3/12') !== null, true);
    assertEquals(ask('4999 jours ouvrés après le 3/12') !== null, true);
    assertEquals(plain(ask('jours ouvrés du 29/03/2027 au 30/03/2027').detail).endsWith('1 férié déduit'), true);
    assertEquals(plain(ask('jours ouvrés du 26/03/2027 au 29/03/2027').detail).endsWith('1 férié déduit'), true);
    assertEquals(plain(ask('jours ouvrés du 30/03/2027 au 31/03/2027').detail).endsWith('aucun férié'), true);
    assertEquals(ask('date de noël', Date.UTC(2027, 11, 25, 12)).answer.date, '2027-12-25', 'today is that day');
    assertEquals(ask('date de noël', Date.UTC(2027, 11, 26, 12)).answer.date, '2028-12-25');
    assertEquals(ask('fériés 2027', Date.UTC(2027, 2, 29, 12)).rows[0].result, 'lundi 29 mars');
    assertEquals(ask('fériés 2027', Date.UTC(2026, 11, 1, 12)).rows[0].result, 'vendredi 1 janvier');
    assertEquals(ask('fériés 2027', Date.UTC(2026, 11, 1, 12)).rows.length, 3);
    assertEquals(plain(ask('jours entre le 1/3/2027 et le 7/3/2027').detail).includes('·'), false);
    assertEquals(elapsed(Date.UTC(2026, 0, 31), Date.UTC(2027, 2, 1)), {years: 1, months: 0, days: 29});
    assert(ask('âge 2/03/2000').detail.includes('anniversaire dans'), 'a month gone by, not a birthday today');
    assert(!ask('âge 2/03/2000').detail.includes('aujourd’hui'), 'not today');
});

test('a span of the same month in two years says both years', () => {
    assertEquals(plain(ask('jours ouvrés du 1/03/2026 au 31/03/2027').detail).startsWith('du lundi 2 mars 2026 au'), false, 'the first day is not told from its month alone');
    assert(plain(ask('jours ouvrés du 1/03/2026 au 31/03/2027').detail).includes('2026'), 'the year of the first day');
});

test('two days of a span without their year are of this year, even when the first has gone by', () => {
    const now = Date.UTC(2026, 11, 2, 9);
    const said = phrase => evaluateSentence(phrase, {now, zone: 'Europe/Paris', locale: 'fr-FR'})?.result.replace(/[\u00a0\u202f]/g, ' ');
    assertEquals(said('du 1/11 au 15/12'), '44 jours');
    assertEquals(said('jours entre le 20/11 et le 5/12'), '15 jours');
    assertEquals(said('du 15/12 au 10/01'), '26 jours');
    assert(evaluateSentence('du 1/11 au 15/12', {now, zone: 'Europe/Paris', locale: 'fr-FR'}).detail.includes('2026'), 'this year');
});
