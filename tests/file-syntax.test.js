// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {dateRange, hasSyntax, matchTextOf, readFileSyntax, withoutTime} from '../src/core/file-syntax.js';
import {assert, assertEquals, test} from './harness.js';

// Tuesday 9 March 2027, 14:20 in Paris (the clocks were at UTC+1; they go forward on the 28th).
const NOW = Date.UTC(2027, 2, 9, 13, 20);
const ZONE = 'Europe/Paris';
const iso = ms => new Date(ms).toISOString().slice(0, 16);
const range = text => {
    const result = dateRange(readFileSyntax(`x ${text}`).time, NOW, ZONE);
    return result && [iso(result.from), iso(result.to)];
};
const timeOf = text => readFileSyntax(text).time;

test('phrases, exclusions and the rest are told apart', () => {
    const syntax = readFileSyntax('budget "annual rep" -draft -"first jet" notes');
    assertEquals(syntax.phrases, [{words: ['annual', 'rep'], closed: true}]);
    assertEquals(syntax.exclude, ['draft', 'first jet']);
    assertEquals(syntax.rest.replace(/\s+/g, ' ').trim(), 'budget notes');
    assertEquals(matchTextOf(syntax), 'budget notes annual rep');
});

test('a phrase is closed only by its quote, and counts for at most two, of five words', () => {
    assertEquals(readFileSyntax('"annual rep').phrases, [{words: ['annual', 'rep'], closed: false}]);
    assertEquals(readFileSyntax('"a b" "c d" "e f"').phrases.length, 2);
    assertEquals(readFileSyntax('"one two three four five six"').phrases[0].words.length, 5);
    assertEquals(readFileSyntax('"a" ""').phrases, [], 'one letter, or nothing, is no phrase');
});

test('an exclusion needs a letter first and the start of a word', () => {
    assertEquals(readFileSyntax('5 -3').exclude, [], 'a negative number is not one');
    assertEquals(readFileSyntax('wi-fi a-b').exclude, []);
    assertEquals(readFileSyntax('Été -Été').exclude, ['ete']);
    assertEquals(readFileSyntax('a -b -c -d -e -f').exclude.length, 4);
});

test('a text without any of it has no syntax and keeps its text', () => {
    for (const plain of ['annual report', 'facture mars', 'notes 2025', 'mars 2025', 'today', 'hier', 'in', 'en 1800', 'in 99', 'last', 'wi-fi']) {
        const syntax = readFileSyntax(plain);
        assert(!hasSyntax(syntax), `${plain} says nothing more`);
        assertEquals(syntax.rest, plain);
    }
});

test('the times said in French and in English', () => {
    assertEquals(timeOf('photos aujourd\'hui'), {kind: 'day', offset: 0});
    assertEquals(timeOf('photos today'), {kind: 'day', offset: 0});
    assertEquals(timeOf('photos hier'), {kind: 'day', offset: -1});
    assertEquals(timeOf('photos Yesterday'), {kind: 'day', offset: -1});
    assertEquals(timeOf('pdf cette semaine'), {kind: 'week', offset: 0});
    assertEquals(timeOf('pdf this week'), {kind: 'week', offset: 0});
    assertEquals(timeOf('pdf la semaine dernière'), {kind: 'week', offset: -1});
    assertEquals(timeOf('pdf semaine passee'), {kind: 'week', offset: -1});
    assertEquals(timeOf('pdf last week'), {kind: 'week', offset: -1});
    assertEquals(timeOf('pdf ce mois-ci'), {kind: 'month', offset: 0});
    assertEquals(timeOf('pdf le mois dernier'), {kind: 'month', offset: -1});
    assertEquals(timeOf('pdf last month'), {kind: 'month', offset: -1});
    assertEquals(timeOf('pdf cette année'), {kind: 'year', offset: 0});
    assertEquals(timeOf('pdf l\'année dernière'), {kind: 'year', offset: -1});
    assertEquals(timeOf('pdf last year'), {kind: 'year', offset: -1});
    assertEquals(timeOf('pdf les 7 derniers jours'), {kind: 'last', n: 7, unit: 'day'});
    assertEquals(timeOf('pdf last 2 weeks'), {kind: 'last', n: 2, unit: 'week'});
    assertEquals(timeOf('pdf depuis 3 mois'), {kind: 'last', n: 3, unit: 'month'});
    assertEquals(timeOf('pdf en mars'), {kind: 'month-of', month: 3, year: null});
    assertEquals(timeOf('pdf in February 2025'), {kind: 'month-of', month: 2, year: 2025});
    assertEquals(timeOf('pdf en 2025'), {kind: 'year-of', year: 2025});
});

test('the time is taken out of the words, with its article', () => {
    assertEquals(readFileSyntax('photos la semaine dernière').rest.trim(), 'photos');
    assertEquals(readFileSyntax('facture en mars 2025 edf').rest.replace(/\s+/g, ' ').trim(), 'facture edf');
});

test('a time alone, or a quoted one, is searched for as it is', () => {
    assertEquals(timeOf('hier'), null, 'a file may be called so');
    assertEquals(timeOf('en mars'), null);
    assertEquals(timeOf('"last week" notes'), null, 'quotes keep the words');
    assertEquals(readFileSyntax('"last week" notes').phrases[0].words, ['last', 'week']);
    assertEquals(timeOf('"notes" hier').kind, 'day', 'a phrase is something to search for beside it');
    assertEquals(timeOf('-draft hier'), null, 'an exclusion is not');
});

test('a time needs its marker: a month or a year alone is a name', () => {
    assertEquals(timeOf('facture mars'), null);
    assertEquals(timeOf('facture 2025'), null);
    assertEquals(timeOf('facture mars 2025'), null);
    assertEquals(timeOf('facture en 1800'), null, 'not a year of ours');
    assertEquals(timeOf('facture last 0 days'), null);
    assertEquals(timeOf('facture en mars 1800'), null, 'a month of a year that is not ours');
});

test('the days a time covers, in the time zone of the user', () => {
    assertEquals(range('today'), ['2027-03-08T23:00', '2027-03-09T23:00']);
    assertEquals(range('yesterday'), ['2027-03-07T23:00', '2027-03-08T23:00']);
    assertEquals(range('this week'), ['2027-03-07T23:00', '2027-03-14T23:00'], 'a week begins on Monday');
    assertEquals(range('last week'), ['2027-02-28T23:00', '2027-03-07T23:00']);
    assertEquals(range('this month'), ['2027-02-28T23:00', '2027-03-31T22:00'], 'the clocks went forward in it');
    assertEquals(range('last month'), ['2027-01-31T23:00', '2027-02-28T23:00']);
    assertEquals(range('this year'), ['2026-12-31T23:00', '2027-12-31T23:00']);
    assertEquals(range('last year'), ['2025-12-31T23:00', '2026-12-31T23:00']);
    assertEquals(range('last 7 days'), ['2027-03-01T23:00', '2027-03-09T23:00'], 'the days before, and today');
    assertEquals(range('last 2 weeks'), ['2027-02-22T23:00', '2027-03-09T23:00']);
    assertEquals(range('last 2 months'), ['2027-01-08T23:00', '2027-03-09T23:00']);
    assertEquals(range('last 1 year'), ['2026-03-08T23:00', '2027-03-09T23:00']);
});

test('a month or a year named', () => {
    assertEquals(range('in March'), ['2027-02-28T23:00', '2027-03-31T22:00'], 'the month now');
    assertEquals(range('in December'), ['2026-11-30T23:00', '2026-12-31T23:00'], 'the last one that began');
    assertEquals(range('in February'), ['2027-01-31T23:00', '2027-02-28T23:00']);
    assertEquals(range('in March 2025'), ['2025-02-28T23:00', '2025-03-31T22:00']);
    assertEquals(range('in 2025'), ['2024-12-31T23:00', '2025-12-31T23:00']);
});

test('the range follows the time zone, the year end and the first of the year', () => {
    const tokyo = dateRange({kind: 'day', offset: 0}, Date.UTC(2027, 0, 1, 20, 0), 'Asia/Tokyo');
    assertEquals([iso(tokyo.from), iso(tokyo.to)], ['2027-01-01T15:00', '2027-01-02T15:00'], 'already the 2nd there');
    const january = dateRange({kind: 'month', offset: -1}, Date.UTC(2027, 0, 15, 12, 0), 'UTC');
    assertEquals([iso(january.from), iso(january.to)], ['2026-12-01T00:00', '2027-01-01T00:00'], 'across the year');
    const week = dateRange({kind: 'week', offset: 0}, Date.UTC(2027, 2, 14, 12, 0), 'UTC');
    assertEquals(iso(week.from), '2027-03-08T00:00', 'Sunday is the end of the week that began on Monday');
});

test('no range from nothing, a bad clock or a bad zone', () => {
    assertEquals(dateRange(null, NOW, ZONE), null);
    assertEquals(dateRange({kind: 'day', offset: 0}, NaN, ZONE), null);
    assertEquals(dateRange({kind: 'day', offset: 0}, NOW, 'Not/AZone'), null);
    assertEquals(dateRange({kind: 'unknown'}, NOW, ZONE), null);
    assertEquals(dateRange({kind: 'last', n: -5, unit: 'day'}, NOW, ZONE), null, 'a range that ends before it begins');
});

test('a time is a whole word, and what it leaves behind is the rest', () => {
    for (const text of ['notes todays', 'notes mytoday', 'notes hiers', 'notes ahier', 'notes inmarch', 'notes en marsupial'])
        assertEquals(timeOf(text), null, text);
    assertEquals(readFileSyntax('pdf les 7 derniers jours').rest.trim(), 'pdf');
    assertEquals(readFileSyntax('pdf depuis 3 mois notes').rest.replace(/\s+/g, ' ').trim(), 'pdf notes');
    assertEquals(readFileSyntax('pdf last 2 weeks').rest.trim(), 'pdf');
});

test('hasSyntax says whether a phrase, an exclusion or a time was read', () => {
    assert(hasSyntax(readFileSyntax('"a b"')));
    assert(hasSyntax(readFileSyntax('notes -draft')));
    assert(hasSyntax(readFileSyntax('notes yesterday')));
    assert(!hasSyntax(readFileSyntax('notes yesterday2')));
});

test('a time far back starts at 1970, never before: the index reads no earlier date', () => {
    const far = dateRange(readFileSyntax('x last 999 years').time, NOW, ZONE);
    assertEquals(far.from, 0);
    assert(far.to > NOW, 'and it still runs up to today');
    assertEquals(dateRange(readFileSyntax('x last 50 years').time, NOW, ZONE).from > 0, true);
});

test('file syntax: the words without their time, for saying what was narrowed down', () => {
    assertEquals(withoutTime('photos last week'), 'photos');
    assertEquals(withoutTime('facture semaine dernière'), 'facture');
    assertEquals(withoutTime('last 30 days report'), 'report');
    assertEquals(withoutTime('report  last week  final'), 'report final', 'spaces are tidied');
    assertEquals(withoutTime('report'), null, 'no time');
    assertEquals(withoutTime('last week'), null, 'a time alone is only words');
    assertEquals(withoutTime('mars.txt'), null, 'a file name is not a time');
    assertEquals(withoutTime(''), null);
});
