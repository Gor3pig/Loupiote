// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {isoWeek, workingDaysBetween} from '../../src/core/calendar.js';
import {evaluateSentence} from '../../src/core/natural.js';
import {normalize, tokenize} from '../../src/core/phrase.js';
import {assert, assertEquals, test} from '../harness.js';
import {ALPHABETS, forAll} from './random.js';

const NOW = Date.UTC(2027, 2, 9, 13, 20);
const ask = (phrase, locale = 'fr-FR') => evaluateSentence(phrase, {now: NOW, zone: 'Europe/Paris', locale});
const pad = number => String(number).padStart(2, '0');
const clock = (hour, minute) => `${hour}h${pad(minute)}`;

test('fuzz: a sentence of any characters is cut, read or refused, never a crash', () => {
    forAll('sentence', random => {
        const text = random.string(ALPHABETS.everything, 90);
        const tokens = tokenize(text);
        assert(tokens === null || Array.isArray(tokens), JSON.stringify(text));
        assertEquals(typeof normalize(text), 'string');
        const found = ask(text);
        if (found) {
            assert(text.length <= 80, 'a long text is never one');
            assertEquals(typeof found.result, 'string');
            assertEquals(typeof found.detail, 'string');
            assert(!/undefined|NaN|Infinity|\[object/.test(`${found.result} ${found.detail}`), `${JSON.stringify(text)}: ${found.result} | ${found.detail}`);
        }
    });
});

test('fuzz: words and numbers that look like the calculations are read or refused, never a crash', () => {
    const pieces = ['13h45', '9h', 'midi', 'minuit', '2h30', '45 min', '1,75 h', '25/12', '1er mai', 'mars 2027', '3 semaines', '10 jours ouvrés', '25 %',
        '+', '-', 'x', '/', 'entre', 'et', 'de', 'à', 'dans', 'jusqu\'à', 'depuis', 'semaine', 'jour', 'âge', 'fériés', 'pâques', 'combien', '?', '2027', '12', '0', '99h99', '31/02'];
    forAll('pieces', random => {
        const text = Array.from({length: random.int(1, 7)}, () => random.pick(pieces)).join(random.pick([' ', '  ', '']));
        const found = ask(text);
        if (found)
            assert(!/undefined|NaN|Infinity|\[object/.test(`${found.result} ${found.detail}`), `${JSON.stringify(text)}: ${found.result} | ${found.detail}`);
    });
});

test('fuzz: the time between two times: back and forth make a day, each is under a day', () => {
    forAll('gap', random => {
        const [a, b] = [[random.int(0, 23), random.int(0, 59)], [random.int(0, 23), random.int(0, 59)]];
        const there = ask(`entre ${clock(...a)} et ${clock(...b)}`).answer.minutes;
        const back = ask(`entre ${clock(...b)} et ${clock(...a)}`).answer.minutes;
        assert(there >= 0 && there < 1440, `${there}`);
        assertEquals((there + back) % 1440, 0, `${clock(...a)} ${clock(...b)}`);
        assertEquals(there, ((b[0] * 60 + b[1]) - (a[0] * 60 + a[1]) + 1440) % 1440);
    });
});

test('fuzz: a time plus a duration, minus the same, is the time again', () => {
    forAll('plus-minus', random => {
        const [hour, minute] = [random.int(7, 23), random.int(0, 59)];
        const [h, m] = [random.int(0, 9), random.int(1, 59)];
        const after = ask(`${clock(hour, minute)} + ${h}h${pad(m)}`).answer;
        assertEquals(after.calc, 'heure-plus-duree');
        const total = hour * 60 + minute + h * 60 + m;
        assertEquals(after.time, `${pad(Math.floor((total % 1440) / 60))}:${pad(total % 60)}`);
        assertEquals(after.day_offset, Math.floor(total / 1440));
        const [afterHour, afterMinute] = after.time.split(':').map(Number);
        const back = ask(`${clock(afterHour, afterMinute)} - ${h}h${pad(m)}`).answer;
        assertEquals(back.time, `${pad(hour)}:${pad(minute)}`);
        assertEquals(back.day_offset, -after.day_offset);
    });
});

test('fuzz: a sum of durations is the sum of their minutes, in any order', () => {
    forAll('sum', random => {
        const terms = Array.from({length: random.int(2, 5)}, () => ({h: random.int(0, 12), m: random.int(0, 59)})).filter(term => term.h + term.m > 0);
        if (terms.length < 2)
            return;
        const text = terms.map(term => `${term.h} h ${pad(term.m)}`).join(' + ');
        const total = terms.reduce((sum, term) => sum + term.h * 60 + term.m, 0);
        const found = ask(`total ${text}`);
        assertEquals(found.answer.minutes, total, text);
        const shuffled = [...terms].sort(() => random.next() - 0.5).map(term => `${term.h} h ${pad(term.m)}`).join(' + ');
        assertEquals(ask(`total ${shuffled}`).answer.minutes, total);
    });
});

test('fuzz: decimal hours and hours and minutes are the same duration', () => {
    forAll('decimal', random => {
        const minutes = random.int(1, 99) * 3;
        const hours = (minutes / 60).toFixed(2).replace('.', ',');
        const parsed = ask(`${hours} h`).answer.minutes;
        assert(Math.abs(parsed - minutes) <= 1, `${hours} h is ${parsed} min, not ${minutes}`);
        const back = ask(`${Math.floor(minutes / 60)}h${pad(minutes % 60)} en décimal`).answer.minutes;
        assertEquals(back, minutes);
    });
});

test('fuzz: days between two dates: the same either way, and a day more than the working days', () => {
    forAll('days', random => {
        const [a, b] = [[random.int(1, 28), random.int(1, 12), random.int(2020, 2035)], [random.int(1, 28), random.int(1, 12), random.int(2020, 2035)]];
        const text = date => `${date[0]}/${date[1]}/${date[2]}`;
        const there = ask(`jours entre le ${text(a)} et le ${text(b)}`).answer.days;
        const back = ask(`jours entre le ${text(b)} et le ${text(a)}`).answer.days;
        assertEquals(there, back, 'either way round');
        const start = Date.UTC(a[2], a[1] - 1, a[0]);
        const end = Date.UTC(b[2], b[1] - 1, b[0]);
        assertEquals(there, Math.abs(end - start) / 86400000);
        const working = workingDaysBetween(start, end);
        assert(working <= there + 1 && working >= 0, `${working} working days in ${there}`);
        if (start <= end)
            assertEquals(ask(`jours ouvrés entre le ${text(a)} et le ${text(b)}`).answer.days, working);
    });
});

test('fuzz: a date plus days, minus the same, is the date again; the week day moves with the days', () => {
    forAll('shift', random => {
        const date = [random.int(1, 28), random.int(1, 12), random.int(2000, 2040)];
        const days = random.int(1, 900);
        const text = `${date[0]}/${date[1]}/${date[2]}`;
        const later = ask(`${text} + ${days} jours`).answer.date;
        const [y, m, d] = later.split('-').map(Number);
        assertEquals(ask(`${d}/${m}/${y} - ${days} jours`).answer.date, `${date[2]}-${pad(date[1])}-${pad(date[0])}`);
        const [day1, day2] = [ask(`quel jour le ${text}`).answer.weekday, ask(`quel jour le ${d}/${m}/${y}`).answer.weekday];
        assertEquals(((day1 - 1 + days) % 7) + 1, day2, 'the day of the week moves by the days');
    });
});

test('fuzz: the week number of a date is the ISO one, and its Monday has that number', () => {
    forAll('week', random => {
        const date = [random.int(1, 28), random.int(1, 12), random.int(2000, 2040)];
        const week = ask(`semaine du ${date[0]}/${date[1]}/${date[2]}`).answer.week;
        assertEquals(week, isoWeek(Date.UTC(date[2], date[1] - 1, date[0]))[1]);
        assert(week >= 1 && week <= 53, `${week}`);
        const found = ask(`semaine ${week} ${isoWeek(Date.UTC(date[2], date[1] - 1, date[0]))[0]}`);
        if (found) {
            const monday = Date.UTC(...found.answer.monday.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))));
            assertEquals(isoWeek(monday)[1], week);
        }
    });
});

test('fuzz: the age since a date adds back up to today', () => {
    forAll('age', random => {
        const date = [random.int(1, 28), random.int(1, 12), random.int(1950, 2026)];
        const found = ask(`depuis le ${date[0]}/${date[1]}/${date[2]}`);
        if (!found) {
            assert(Date.UTC(date[2], date[1] - 1, date[0]) > NOW, 'a date gone by is always answered');
            return;
        }
        const {years, months, days} = found.answer;
        assert(months >= 0 && months < 12 && days >= 0 && days < 32, JSON.stringify(found.answer));
        const back = new Date(Date.UTC(date[2] + years, date[1] - 1 + months, date[0] + days));
        assertEquals(back.getTime(), Date.UTC(2027, 2, 9), `${date.join('/')}: ${JSON.stringify(found.answer)}`);
    });
});

test('fuzz: the sentence is understood alike with capitals, without accents, with a question mark', () => {
    const phrases = ['combien d\'heures entre 13h45 et 18h30', 'jusqu\'à 18h', 'quel jour le 14/07/2027', 'numéro de semaine du 25 décembre 2027',
        '25 décembre 2027 + 45 jours', 'âge né le 12/03/1980', 'jours ouvrés entre le 1/12 et le 31/12', 'fériés 2027', 'pâques 2028', '25 % de 8 h',
        '4h45 en décimal', '1h20 + 45 min + 2h', 'dans 3 h'];
    forAll('variants', random => {
        const phrase = random.pick(phrases);
        const expected = JSON.stringify(ask(phrase).answer);
        const changed = random.pick([
            text => text.toUpperCase(), text => text.normalize('NFD').replace(/[̀-ͯ]/g, ''), text => `${text} ?`, text => text.replace(/ /g, '   '),
            text => `  ${text}`, text => text.replace(/’/g, '\''), text => text.replace('\'', '’'),
        ]);
        assertEquals(JSON.stringify(ask(changed(phrase))?.answer), expected, changed(phrase));
    }, 600);
});
