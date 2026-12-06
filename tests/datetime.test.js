// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {evaluateDateQuery, offsetMinutes, parseDate, parseOffset, parseTime, systemZones, zoneOfCity} from '../src/core/datetime.js';
import {assert, assertEquals, test} from './harness.js';

// Sunday 29 November 2026, 12:46 in Paris (11:46 UTC), as in the mock-up.
const NOW = Date.UTC(2026, 10, 29, 11, 46);
const ZONES = systemZones();
const FR = {
    '{time} in {city}': '{time} à {city}', '{time} here ({city})': '{time} ici ({city})', '{hours} ahead of here': '{hours} de plus qu’ici',
    '{hours} behind here': '{hours} de moins qu’ici', 'same time as here': 'même heure qu’ici', '{hours} apart': '{hours} d’écart',
    'same time': 'même heure', 'until {date}': 'jusqu’au {date}',
};
const fr = query => evaluateDateQuery(query, {now: NOW, zone: 'Europe/Paris', locale: 'fr-FR', zones: ZONES, gettext: text => FR[text] ?? text});
const en = query => evaluateDateQuery(query, {now: NOW, zone: 'Europe/Paris', locale: 'en-US', zones: ZONES});
const said = outcome => (outcome ? `${outcome.result} | ${outcome.detail}` : null);

test('the system knows the time zones, by city', () => {
    assert(ZONES.length > 300, `only ${ZONES.length} time zones`);
    assertEquals(zoneOfCity('tokyo', ZONES), ['Asia/Tokyo', 'Tokyo']);
    assertEquals(zoneOfCity('new york', ZONES), ['America/New_York', 'New York']);
    assertEquals(zoneOfCity('londres', ZONES), ['Europe/London', 'Londres'], 'the French name of a city');
    assertEquals(zoneOfCity('atlantis', ZONES), null);
    assertEquals(zoneOfCity('', ZONES), null);
    assertEquals(zoneOfCity('toString', ZONES), null, 'nothing inherited is a city');
    assertEquals(offsetMinutes('Asia/Kolkata', NOW), 330);
    assertEquals(offsetMinutes('Europe/Paris', Date.UTC(2026, 6, 1)), 120, 'summer time');
    assertEquals(offsetMinutes('UTC', NOW), 0);
    assertEquals(offsetMinutes('Nowhere/Else', NOW), null);
    assertEquals(parseOffset('GMT'), 0, 'UTC itself, as some versions write it');
    assertEquals(parseOffset('GMT-03:30'), -210);
    assertEquals(parseOffset('UTC+01:00'), 60);
    for (const odd of ['GMT+1', 'CET', '', undefined])
        assertEquals(parseOffset(odd), null, String(odd));
});

test('a time there, here: "15h Tokyo" as in the mock-up', () => {
    assertEquals(said(fr('15h Tokyo')), '07:00 ici (Paris) | 15:00 à Tokyo, dimanche 29 novembre · 8 h d’écart');
    assertEquals(said(fr('15h à Tokyo')), said(fr('15h Tokyo')));
    assertEquals(said(en('3pm Tokyo')), '7:00 AM here (Paris) | 3:00 PM in Tokyo, Sunday, November 29 · 8 h apart');
    assertEquals(fr('15:30 tokyo').result, '07:30 ici (Paris)');
    assertEquals(fr('15 h 30 Tokyo').result, '07:30 ici (Paris)');
    assertEquals(said(fr('23h Paris')), '23:00 ici (Paris) | 23:00 à Paris, dimanche 29 novembre · même heure');
});

test('on the day the clocks change, a time is read with the offset of that moment', () => {
    // 29 March 2026: Paris goes from UTC+1 to UTC+2 at 2:00 (1:00 UTC). 1:00 in Paris is still
    // UTC+1, that is midnight in London; the offset of 1:00 UTC (already +2) would make it 23:00.
    const morning = Date.UTC(2026, 2, 29, 10, 0);
    const outcome = evaluateDateQuery('1h Paris en Londres', {now: morning, zone: 'Europe/Paris', locale: 'fr-FR', zones: ZONES, gettext: text => FR[text] ?? text});
    assertEquals(outcome.result, '00:00 à Londres');
});

test('a time that falls on another day here says which', () => {
    // Sunday 19:32 in Paris: it is already Monday in Tokyo, whose 15:00 is Monday 7:00 here.
    const evening = Date.UTC(2026, 10, 29, 18, 32);
    const outcome = evaluateDateQuery('15h Tokyo', {now: evening, zone: 'Europe/Paris', locale: 'fr-FR', zones: ZONES, gettext: text => FR[text] ?? text});
    assertEquals(outcome.result, '07:00 ici (Paris), lundi 30 novembre');
});

test('a time from one city to another, the day said when it changes', () => {
    assertEquals(said(fr('9h Tokyo en New York')), '19:00 à New York, samedi 28 novembre | 09:00 à Tokyo, dimanche 29 novembre · 14 h d’écart');
    assertEquals(en('3pm New York to London').result, '8:00 PM in London');
    assertEquals(fr('3pm New York -> London').result, '20:00 à London');
});

test('the time in a city now, and how far from here', () => {
    assertEquals(said(fr('heure à New York')), '06:46 à New York | 6 h de moins qu’ici (12:46)');
    assertEquals(said(en('time in Tokyo')), '8:46 PM in Tokyo | 8 h ahead of here (12:46 PM)');
    assertEquals(fr('londres heure').result, '11:46 à Londres');
    assertEquals(fr('heure Mumbai').detail, '4,5 h de plus qu’ici (12:46)', 'half hours');
    assertEquals(fr('heure Paris').detail, 'même heure qu’ici (12:46)');
    assertEquals(fr('heure à Auckland').detail, '12 h de plus qu’ici (12:46) · lundi 30 novembre', 'already tomorrow there');
});

test('a date some days, weeks, months or years away, or ago', () => {
    assertEquals(said(fr('dans 45 jours')), 'mercredi 13 janvier 2027 | dans 45 jours');
    assertEquals(said(en('in 2 weeks')), 'Sunday, December 13, 2026 | in 2 weeks');
    assertEquals(said(fr('il y a 3 jours')), 'jeudi 26 novembre 2026 | il y a 3 jours');
    assertEquals(en('3 days ago').result, 'Thursday, November 26, 2026');
    assertEquals(fr('dans 3 mois').result, 'dimanche 28 février 2027', 'the last day of a shorter month');
    assertEquals(fr('dans 1 an').result, 'lundi 29 novembre 2027');
    assertEquals(fr('dans 99999 jours'), null, 'too far');
    assertEquals(fr('dans 3 lunes'), null);
});

test('how many days until a date, this year or the next', () => {
    assertEquals(said(fr('jours jusqu\'au 25/12')), '26\u00a0jours | jusqu’au vendredi 25 décembre 2026');
    assertEquals(said(fr('jours jusqu’au 25 décembre')), said(fr('jours jusqu\'au 25/12')), 'the typographic apostrophe');
    assertEquals(said(en('days until Dec 25')), '26 days | until Friday, December 25, 2026');
    assertEquals(en('days until 12/25').result, '26 days', 'month first in American English');
    assertEquals(en('days until 25/12').result, '26 days', 'else the only order that makes a date');
    assertEquals(fr('jours jusqu\'au 1er mars 2027').result, '92\u00a0jours');
    assertEquals(fr('jours jusqu\'au 15 janvier').result, '47\u00a0jours', 'past this year: the next one');
    assertEquals(fr('jours jusqu\'au 2027-01-13').result, '45\u00a0jours');
    assertEquals(fr('jours jusqu\'au 29/11').result, '0\u00a0jour');
    // 29 February without a year: the next one that exists, in 2028, not 1 March 2027.
    assertEquals(said(fr('jours jusqu\'au 29/02')), '457\u00a0jours | jusqu’au mardi 29 février 2028');
    assertEquals(en('days until feb 29').result, '457 days');
    assertEquals(en('days until feb 28').result, '91 days', 'other days stay in the next year');
    assertEquals(fr('jours jusqu\'au 1/1/2020'), null, 'in the past');
    assertEquals(fr('jours jusqu\'au 31/02'), null, 'no such day');
});

test('only a clear date or time question is one', () => {
    for (const ordinary of ['facture', 'heure', '15h', '15h Atlantis', 'tokyo', 'dans 3', 'jours', '2 + 2', '', ' ', 'x'.repeat(200)])
        assertEquals(fr(ordinary), null, ordinary);
    assertEquals(evaluateDateQuery(5, {now: NOW, zone: 'Europe/Paris', locale: 'fr-FR'}), null);
    assertEquals(evaluateDateQuery('15h Tokyo', {now: NaN, zone: 'Europe/Paris', locale: 'fr-FR'}), null);
    assertEquals(evaluateDateQuery('15h Tokyo', {now: NOW, zone: 'Nowhere/Else', locale: 'fr-FR', zones: ZONES}), null, 'a time zone unknown here');
});

test('times and dates as typed', () => {
    assertEquals(parseTime('15h'), [15, 0]);
    assertEquals(parseTime('9h05'), [9, 5]);
    assertEquals(parseTime('12am'), [0, 0]);
    assertEquals(parseTime('12 pm'), [12, 0]);
    assertEquals(parseTime('3:30pm'), [15, 30]);
    for (const odd of ['24h', '15h60', '13pm', '0am', 'h', '1530'])
        assertEquals(parseTime(odd), null, odd);
    assertEquals(parseDate('25/12'), [null, 12, 25]);
    assertEquals(parseDate('12/25', true), [null, 12, 25]);
    assertEquals(parseDate('3/4', true), [null, 3, 4]);
    assertEquals(parseDate('3/4'), [null, 4, 3]);
    assertEquals(parseDate('25 decembre 2027'), [2027, 12, 25]);
    assertEquals(parseDate('dec. 25'), [null, 12, 25]);
    assertEquals(parseDate('29/02'), [null, 2, 29], 'a day of leap years');
    assertEquals(parseDate('29/02/2027'), null);
    assertEquals(parseDate('25 decembre noel'), null);
});

test('a day of the week, next or last: "lundi prochain", "last friday" (today is Sunday 29 November 2026)', () => {
    assertEquals(said(fr('lundi prochain')), 'lundi 30 novembre 2026 | dans 1 jour');
    assertEquals(said(fr('vendredi dernier')), 'vendredi 27 novembre 2026 | il y a 2 jours');
    assertEquals(said(en('next friday')), 'Friday, December 4, 2026 | in 5 days');
    assertEquals(said(en('last monday')), 'Monday, November 23, 2026 | 6 days ago');
    // Today's own day is a week away, never today.
    assertEquals(said(fr('dimanche prochain')), 'dimanche 6 décembre 2026 | dans 7 jours');
    assertEquals(said(fr('dimanche dernier')), 'dimanche 22 novembre 2026 | il y a 7 jours');
    // Either language, whatever the session's, with accents and capitals as typed.
    assertEquals(said(fr('Next Monday')), 'lundi 30 novembre 2026 | dans 1 jour');
    assertEquals(fr('lundi prochain').kind, 'date');
});

test('only a day of the week with "prochain/dernier" or "next/last" is read as one', () => {
    for (const other of ['lundi', 'next', 'lundi prochain 3', 'prochain lundi', 'lundis prochain', 'fevrier prochain', 'next lundiii', 'last week', 'dernier', 'toString prochain', 'next toString'])
        assertEquals(fr(other), null, other);
});
