// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';

import {addMonths, easter, elapsed, holidays, isoWeek, mondayOfWeek, weekday, workingDaysAfter, workingDaysBetween} from '../src/core/calendar.js';
import {formatDuration} from '../src/core/durations.js';
import {evaluateSentence} from '../src/core/natural.js';
import {normalize, tokenize} from '../src/core/phrase.js';
import {CalcProvider} from '../src/providers/calc.js';
import {CORPUS_NOW, READY, corpusProvider, loadCorpus, sameValue, verdict} from './phrase-corpus.js';
import {assert, assertEquals, test} from './harness.js';
import {translator} from './po.js';

const DAY = 24 * 60 * 60 * 1000;
const day = (y, m, d) => Date.UTC(y, m - 1, d);
const FR = translator('fr');
const EN = translator('en');
const ask = (phrase, now = CORPUS_NOW, locale = 'fr-FR') =>
    evaluateSentence(phrase, {now, zone: 'Europe/Paris', locale, gettext: locale.startsWith('fr') ? FR : EN});
// The spaces Intl keeps together are spaces for a test.
const plain = text => text.replace(/[\u00a0\u202f]/g, ' ');
const said = outcome => (outcome ? plain(`${outcome.result} | ${outcome.detail}`) : null);

test('the sentences of the development corpus are all understood, with the right answer', async () => {
    const read = await corpusProvider();
    const entries = loadCorpus('tests/data/phrases').filter(entry => entry.expected && READY.includes(entry.calc));
    assert(entries.length >= 190, `only ${entries.length} sentences`);
    const failed = [];
    for (const entry of entries) {
        const outcome = verdict(entry, await read(entry.phrase));
        if (outcome !== 'right')
            failed.push(`${entry.id} ${outcome}: ${entry.phrase}`);
    }
    assertEquals(failed, [], 'sentences not understood');
});

// The comparison above allows half a percent; the conventions of the everyday calculations (a cup of
// 250 ml, a day of 86,400 seconds...) are checked to the rounding of the expected figure instead.
const EVERYDAY = ['cuisine-volume', 'recette-personnes', 'hydratation-pain', 'surface-piece', 'peinture', 'carrelage', 'beton', 'fc-max', 'metabolisme', 'rm-estime', 'deficit-calorique',
    'moyenne-ponderee', 'note-sur', 'note-necessaire', 'salaire', 'conges-acquis', 'sla', 'chmod', 'unix-time', 'bases', 'cron', 'ascii', 'sommeil', 'racine', 'puissance', 'factorielle',
    'pgcd-ppcm', 'premier'];

test('the everyday calculations give the expected figures to the rounding of those figures', async () => {
    const read = await corpusProvider();
    const wrong = [];
    for (const entry of loadCorpus('tests/data/phrases').filter(item => item.expected && EVERYDAY.includes(item.calc))) {
        const readings = (await read(entry.phrase)).filter(reading => reading.calc === entry.calc);
        const exact = readings.some(reading => Object.entries(entry.expected).every(([key, value]) =>
            (typeof value === 'number' ? typeof reading[key] === 'number' && Math.abs(reading[key] - value) <= 0.0051 : sameValue(reading[key], value, key))));
        if (!exact)
            wrong.push(`${entry.id}: ${entry.phrase} -> ${JSON.stringify(readings)}`);
    }
    assertEquals(wrong, [], 'figures off by more than the rounding');
});

test('everyday calculations: the cases found by the audit', () => {
    // A wall time in the zone here is the moment it names, the day the clocks change included.
    assertEquals(ask('timestamp du 29/03/2026 01:30 local').answer.timestamp, 1774744200, 'clocks going forward');
    assertEquals(ask('timestamp du 25/10/2026 01:30 local').answer.timestamp, 1792884600, 'clocks going back');
    assert(said(ask('timestamp du 15/01/2026 12:00 local')).includes('2026-01-15 12:00'), 'the time shown is the time typed');
    // Figures that cannot be shown as they are get no answer rather than a wrong one.
    for (const phrase of ['2 puissance -30', '1,5 puissance 80', 'racine de 0,00000001', 'linux 2024', 'lettre 2024', 'oct 2026', 'premier 2024', '10 * 2 * 3', 'chmod 4755'])
        assertEquals(ask(phrase), null, phrase);
});

test('everyday calculations: other ways of asking, found in the third cycle', () => {
    const near = (phrase, field, expected) => {
        const found = ask(phrase);
        assert(found !== null, `${phrase}: an answer`);
        assert(Math.abs(found.answer[field] - expected) <= Math.max(0.0051 * Math.abs(expected), 0.01), `${phrase}: ${field} is ${found.answer[field]}, not ${expected}`);
    };
    near('combien de ml dans 2 tasses', 'value', 500);
    near('sol 5 x 4 m', 'm2', 20);
    near('pgcd 48 180', 'gcd', 12);
    near('plus grand diviseur commun 12 18', 'gcd', 6);
    near('salaire 15 €/h en mensuel', 'monthly', 2275);
    near('moyenne 12 coef 2 / 8 coef 1', 'value', 32 / 3);
    near('fc max 40 ans endurance', 'bpm', 180);
    near('sla 99.9 par an et par mois', 'seconds_per_year', 31536);
    near('sla 99.9 par an et par mois', 'seconds_per_month', 2592);
    near('ascii of 7', 'code', 55);
    near('recette pour 4 personnes 250 g de farine, pour 6', 'value', 375);
    // A question first, then what is known: silence, never the figure turned round.
    for (const phrase of ['for 9 people? recipe is 200 g flour for 6', 'cron chaque premier lundi du mois a 9h', 'cron le 1er et le 15 du mois a 8h'])
        assertEquals(ask(phrase), null, phrase);
    assert(said(ask('cron premier jour du mois a 9h')).includes('0 9 1 * *'), 'the first day in letters');
    assert(said(ask('crontab first day of every month at noon')).includes('0 12 1 * *'), 'the first day, in english');
    near('salaire horaire to mensuel 15 €', 'monthly', 2275);
    near('monthly to hourly 2500', 'hourly', 16.48);
    near('de l\'horaire au mensuel 15 euros', 'monthly', 2275);
    near('pour 6 personnes si 250 g pour 4', 'value', 375);
    near('salaire annuel 36k€ en mensuel', 'monthly', 3000);
    near('salaire annuel 36k en mensuel', 'monthly', 3000);
    near('2^-2', 'value', 0.25);
    assertEquals(ask('chr(65)').answer.char, 'A', 'a function call');
    near('gcf 12 18', 'gcd', 6);
    assertEquals(ask('ascii 65 en caractere').answer.char, 'A', 'the type asked comes last');
    near('pto 6 mois', 'days', 15);
    near('beton 3x4x10cm', 'm3', 1.2);
    near('moyenne 12 x 30 %, 8 x 70 %', 'value', 9.2);
    near('piece 4 m 3 m', 'm2', 12);
    near('conges 6 mois et demi', 'days', 16.25);
    assertEquals(ask('timestamp du 01/01/2026 12:00:30').answer.timestamp, 1767268830, 'the seconds of a time');
    near('ascii de a majuscule', 'code', 65);
    assertEquals(ask('9007199254740992 en hexa').answer.value, '20000000000000', 'two to the power 53 is kept');
    assertEquals(ask('salaire 2500 par mois en annuel par mois'), null, 'a period said twice');
    assertEquals(ask('cron toutes les 75 minutes'), null, 'more minutes than an hour');
    near('\u221a81', 'value', 9);
    near('metabolisme homme 1m78 70 kg 30 ans', 'kcal', 1667.5);
    assert(ask('what times should i go to bed to wake up at 7:00') !== null, 'times is a word for the sleep');
    assertEquals(ask('hex of 255').answer.value, 'ff', 'a base named then of');
    assertEquals(ask('3fa hexa en decimal').answer.value, '1018', 'a hexadecimal that starts with a digit');
    assert(said(ask('cron toutes les 15 minutes')).includes('*/15 * * * *'), 'every 15 minutes');
    assert(said(ask('cron le 1er du mois a 9h30')).includes('30 9 1 * *'), 'the first of the month');
    assert(said(ask('cron du lundi au vendredi a 9h')).includes('0 9 * * 1-5'), 'a range of days');
    // What looks alike but asks for nothing.
    for (const phrase of ['sol 2024', 'hex of the day', 'ascii art', 'cron toutes les'])
        assertEquals(ask(phrase), null, phrase);
});

test('the corpus of what is not a calculation gets no answer', async () => {
    const read = await corpusProvider();
    const answered = [];
    for (const entry of [...loadCorpus('tests/data/phrases/_negatives.json'), ...loadCorpus('tests/data/phrases/_negatives-160.json')]) {
        if ((await read(entry.phrase)).length > 0)
            answered.push(entry.phrase);
    }
    assertEquals(answered, [], 'sentences answered by a calculation');
});

// Sentences written otherwise than the corpus, each with its answer (calculation: [sentence, values]).
const OTHER = [
    ['ecart-heures', '9h à 17h', {minutes: 480}],
    ['ecart-heures', '13:45 to 18:30', {minutes: 285}],
    ['ecart-heures', 'heures travaillées de 8h à 17h', {minutes: 540}],
    ['ecart-heures', 'de 22h à 6h du matin', {minutes: 480}],
    ['ecart-heures', 'de 9h à 6h du soir', {minutes: 540}],
    ['ecart-heures', 'de 8 heures à 17 heures', {minutes: 540}],
    ['ecart-heures', 'how much time between 2pm and 5pm', {minutes: 180}],
    ['heure-plus-duree', '45 min avant 18h', {time: '17:15', day_offset: 0}],
    ['heure-plus-duree', '20 minutes après 13h50', {time: '14:10', day_offset: 0}],
    ['heure-plus-duree', 'dans 2h30 il sera quelle heure', {time: '16:50', day_offset: 0}],
    ['heure-plus-duree', 'what time will it be in 3 hours', {time: '17:20', day_offset: 0}],
    ['heure-plus-duree', '3 hours from now', {time: '17:20', day_offset: 0}],
    ['heure-plus-duree', 'départ 8h + 2h30 de route', {time: '10:30', day_offset: 0}],
    ['somme-durees', 'additionner 1h20 et 45 min', {minutes: 125}],
    ['somme-durees', '2 h 30 + 1 h 45 + 50 min', {minutes: 305}],
    ['pourcentage-durees', '20% de 7h', {minutes: 84}],
    ['pourcentage-durees', 'la moitié de 3h', {minutes: 90}],
    ['pourcentage-durees', '7h30 multiplié par 5', {minutes: 2250}],
    ['pourcentage-durees', 'a third of 2h', {minutes: 40}],
    ['heures-decimales', 'convertir 2,5 h', {minutes: 150}],
    ['heures-decimales', '7h30 en centièmes d\'heure', {minutes: 450}],
    ['temps-restant', 'il reste combien de temps jusqu\'à 17h', {minutes: 160}],
    ['temps-restant', 'how much time until 5pm', {minutes: 160}],
    ['ecart-dates', 'du 3 au 25 décembre', {days: 22}],
    ['ecart-dates', 'entre le 3 et le 25 décembre combien de jours', {days: 22}],
    ['ecart-dates', 'nombre de jours entre aujourd\'hui et le 25/12', {days: 291}],
    ['ecart-dates', 'combien de jours jusqu\'au 14 juillet', {days: 127}],
    ['jour-semaine', 'c\'était quel jour le 6 juin 1944', {weekday: 2}],
    ['jour-semaine', 'noël 2027 tombe quel jour', {weekday: 6}],
    ['numero-semaine', 'quel numéro de semaine sommes-nous', {week: 10}],
    ['numero-semaine', 'semaine numéro 12', {monday: '2027-03-22'}],
    ['numero-semaine', 'lundi de la semaine 12', {monday: '2027-03-22'}],
    ['date-plus-duree', 'quel jour dans 100 jours', {date: '2027-06-17'}],
    ['date-plus-duree', '45 jours après le 25/12', {date: '2028-02-08'}],
    ['date-plus-duree', '3 semaines avant le 1er mars 2027', {date: '2027-02-08'}],
    ['date-plus-duree', 'quelle date il y a 3 semaines', {date: '2027-02-16'}],
    ['anciennete', 'né le 12/03/1980 quel âge', {years: 46, months: 11, days: 25}],
    ['anciennete', 'how old am I born 1990-05-05', {years: 36, months: 10, days: 4}],
    ['jours-ouvres', 'jours ouvrés du 1 au 31 décembre', {days: 23}],
    ['jours-ouvres', 'nombre de jours ouvrés en 2027', {days: 254}],
    ['feries', 'prochain jour férié', {date: '2027-03-29'}],
    ['feries', 'date de toussaint 2027', {date: '2027-11-01'}],
];

test('other ways of saying the same things are understood', () => {
    for (const [calc, phrase, values] of OTHER) {
        const found = ask(phrase);
        assert(found, `not understood: ${phrase}`);
        const readings = [found.answer, ...found.also ?? []];
        assert(readings.some(reading => reading.calc === calc && Object.entries(values).every(([key, value]) => reading[key] === value)),
            `${phrase}: ${JSON.stringify(readings)}`);
    }
});

test('case, accents, a question mark and extra spaces change nothing', async () => {
    const read = await corpusProvider();
    const entries = loadCorpus('tests/data/phrases').filter(entry => entry.expected && READY.includes(entry.calc));
    // (The code of a character is that of a capital or a small letter: case is the whole point of that calculation.)
    const variants = [
        // (In capitals, "Mb/s" and "MB/s" are the same: a rate in bits or bytes is not guessed.)
        phrase => (/[kKMGT]b(it)?(\/s|ps)|\d\s*To\b/.test(phrase) ? phrase : phrase.toUpperCase()),
        phrase => phrase.normalize('NFD').replace(/[̀-ͯ]/g, ''),
        phrase => `${phrase} ?`,
        phrase => `  ${phrase.replace(/ /g, '  ')}  `,
    ];
    const failed = [];
    for (const entry of entries) {
        for (const [i, vary] of variants.entries()) {
            if (i === 0 && entry.calc === 'ascii')
                continue;
            if (verdict(entry, await read(vary(entry.phrase))) !== 'right')
                failed.push(`variant ${i}: ${entry.phrase}`);
        }
    }
    assertEquals(failed, [], 'variants not understood');
});

test('words the calculation does not know leave the sentence to the search', () => {
    for (const phrase of ['rapport 13h45', 'planning semaine 12', 'semaine.ods', 'semaine', 'Noël 2026', 'horaires 9h-18h.pdf', 'vacances de pâques', 'prêt 2027',
        'entre 13h45 et 18h30 rapport', 'jours ouvrés.xlsx', 'lune 2027', 'fériés', 'jours fériés', 'quel jour', 'combien', '13h45', 'dans']) {
        assertEquals(ask(phrase), null, phrase);
    }
    assertEquals(ask('x'.repeat(81)), null, 'a long text is never one');
    assertEquals(ask(''), null);
    assertEquals(evaluateSentence('9h à 17h', {now: NaN, zone: 'Europe/Paris', locale: 'fr-FR'}), null);
    assertEquals(evaluateSentence('9h à 17h', {now: CORPUS_NOW, zone: 12, locale: 'fr-FR'}), null);
});

test('the sentence is cut into the tokens it says', () => {
    assertEquals(normalize('N° de semaine, aujourd’hui ?'), 'numero de semaine aujourd\' hui');
    assertEquals(normalize('8h-12h'), '8h - 12h');
    assertEquals(normalize('1,75 h et 2.25 h'), '1,75 h et 2.25 h');
    assertEquals(normalize('2027-01-13'), '13/01/2027');
    const kinds = text => tokenize(text).map(token => token.type).join(' ');
    assertEquals(kinds('13h45 + 2h30'), 'hm op hm');
    assertEquals(kinds('9h moins le quart'), 'hm');
    assertEquals(tokenize('9h moins le quart')[0].h, 8);
    assertEquals(tokenize('9h moins le quart')[0].m, 45);
    assertEquals(tokenize('14h et demie')[0].m, 30);
    assertEquals(tokenize('midi')[0].h, 12);
    assertEquals(tokenize('minuit')[0].h, 0);
    assertEquals(tokenize('3:20 pm')[0].h, 15);
    assertEquals(tokenize('12am')[0].h, 0);
    assertEquals(tokenize('8h du soir')[0].h, 20);
    assertEquals(kinds('1er mai 2027'), 'date');
    assertEquals(kinds('March 15'), 'date');
    assertEquals(kinds('mai 2027'), 'month');
    assertEquals(kinds('7.2 hours'), 'dec');
    assertEquals(kinds('7.2'), 'num');
    assertEquals(kinds('25/12'), 'date');
    assertEquals(kinds('31/02'), 'word', '31 February is no date');
    assertEquals(kinds('10 jours ouvrés'), 'biz');
    assertEquals(kinds('10 working days'), 'biz');
    assertEquals(kinds('3 semaines'), 'cal');
    assertEquals(kinds('45 min'), 'min');
    assertEquals(kinds('25 %'), 'pct');
    assertEquals(kinds('2027'), 'year');
    assertEquals(tokenize('a'.repeat(81)), null);
});

test('an answer is said as in the mock-up: the answer first, what was understood below', () => {
    assertEquals(said(ask('combien d\'heures entre 13h45 et 18h30')), '4 h 45 min | de 13:45 à 18:30 · 285 min');
    assertEquals(said(ask('de 22h à 6h')), '8 h | de 22:00 à 06:00 le lendemain · 480 min');
    assertEquals(said(ask('13h45 + 2h30')), '16:15 | 13:45 + 2 h 30 min');
    assertEquals(said(ask('dans 3 h')), '17:20 | dans 3 h (il est 14:20)');
    assertEquals(said(ask('1h20 + 45 min + 2h')), '4 h 05 min | 1 h 20 min + 45 min + 2 h · 245 min');
    assertEquals(said(ask('1,75 h')), '1 h 45 min | 1,75 h · 105 min');
    assertEquals(said(ask('4h45 en décimal')), '4,75 h | 4 h 45 min · 285 min');
    assertEquals(said(ask('jusqu\'à 18h')), '3 h 40 min | jusqu’à 18:00, aujourd’hui · 220 min');
    assertEquals(said(ask('7h30 x 5')), '37 h 30 min | 7 h 30 min × 5 · 2 250 min');
    assertEquals(said(ask('jours entre le 1/11 et le 15/12')).split(' | ')[0], '44 jours');
    assertEquals(said(ask('quel jour le 14/07/2027')), 'mercredi 14 juillet 2027 | dans 127 jours · semaine 28');
    assertEquals(said(ask('semaine en cours')), 'semaine 10 | du lundi 8 au dimanche 14 mars 2027');
    assertEquals(said(ask('semaine 12')).split(' | ')[0], 'du lundi 22 au dimanche 28 mars 2027');
    assertEquals(said(ask('31/01 + 1 mois')).split(' | ')[0], 'mardi 29 février 2028');
    assertEquals(said(ask('depuis le 1/09/2020')).split(' | ')[0], '6 ans, 6 mois et 8 jours');
    assertEquals(said(ask('âge 12/03/1980')), '46 ans | 46 ans, 11 mois et 25 jours · anniversaire dans 3 jours');
    assertEquals(said(ask('jours ouvrés entre le 1/12 et le 31/12')).split(' | ')[0], '23 jours ouvrés');
    assertEquals(said(ask('10 jours ouvrés après le 3/12')).split(' | ')[0], 'vendredi 17 décembre 2027');
    assertEquals(said(ask('pâques 2027')), 'dimanche 28 mars 2027 | Pâques · lundi de Pâques le 29 mars');
});

test('an answer is written in the language of the session', () => {
    assertEquals(said(ask('combien d\'heures entre 13h45 et 18h30', CORPUS_NOW, 'en-US')), '4 h 45 min | from 1:45 PM to 6:30 PM · 285 min');
    assertEquals(said(ask('what time will it be in 3 hours', CORPUS_NOW, 'en-US')), '5:20 PM | in 3 h (it is 2:20 PM)');
    assertEquals(ask('working days between 1 December 2027 and 31 December 2027', CORPUS_NOW, 'en-US').result, '23 working days');
    assertEquals(ask('1 working day after 3 December 2027', CORPUS_NOW, 'en-US').result, 'Monday, December 6, 2027');
    assertEquals(ask('Easter 2027', CORPUS_NOW, 'en-US').detail, 'Easter · Easter Monday on March 29');
    assertEquals(ask('weeks 12', CORPUS_NOW, 'en-US'), null);
    assertEquals(plain(ask('week 12', CORPUS_NOW, 'en-US').result), 'from Monday, March 22 to Sunday, March 28, 2027');
    // English first: "3/12" is the 12th of March for a language that writes the month first.
    assertEquals(ask('days between 3/12 and 25/12', CORPUS_NOW, 'en-US').answer.days, 288);
});

test('a change of the clocks that night is counted in the time between two times', () => {
    // 28 March 2027: 02:00 became 03:00 in Paris. 31 October 2027: 03:00 became 02:00.
    const spring = ask('de 1h à 4h le 28/03');
    assertEquals(spring.answer.minutes, 120);
    assert(spring.detail.includes('changement d') || spring.detail.includes('the clocks change'), spring.detail);
    assertEquals(ask('de 1h à 4h le 31/10').answer.minutes, 240);
    assertEquals(ask('de 1h à 4h le 29/03').answer.minutes, 180, 'an ordinary night');
    assertEquals(ask('de 1h à 4h').answer.minutes, 180, 'without a date, an ordinary day');
});

test('a time that is not a time, a duration that is not a duration', () => {
    assertEquals(ask('de 25h à 26h'), null);
    assertEquals(ask('13h75 + 2h'), null);
    assertEquals(ask('jusqu\'à 25h'), null);
    assertEquals(ask('2h - 3h').answer, {calc: 'heure-plus-duree', time: '23:00', day_offset: -1}, 'as a time, the day before');
    assertEquals(ask('2h - 3h').also, [], 'and not as a duration, which would be less than nothing');
    assertEquals(ask('37h30 / 0'), null, 'no division by zero');
    assertEquals(ask('semaine 54'), null, 'no such week');
    assertEquals(ask('semaine 53'), null, '2027 has 52 weeks');
    assertEquals(ask('semaine 0'), null);
    assertEquals(ask('31/02 + 2 jours'), null);
    assertEquals(ask('depuis le 1/01/2030'), null, 'a date to come is not a time since');
    assertEquals(ask('jours ouvrés entre le 5/05/2027 et le 1/05/2027'), null, 'backwards');
});

test('both readings of a time and a duration are said when they differ', () => {
    const late = ask('22h + 4h30');
    assertEquals(late.answer, {calc: 'heure-plus-duree', time: '02:30', day_offset: 1});
    assertEquals(late.also, [{calc: 'somme-durees', minutes: 1590}]);
    assertEquals(said(late), '02:30 | 22:00 + 4 h 30 min · le lendemain · en durée : 26 h 30 min');
    assertEquals(ask('3h15 + 2h50').answer, {calc: 'somme-durees', minutes: 365});
    assertEquals(ask('1h10 - 2h').answer, {calc: 'heure-plus-duree', time: '23:10', day_offset: -1}, 'a duration cannot be below nothing');
    assertEquals(ask('8h - 1h15 - 45min').answer.minutes, 360);
});

test('the calendar: Easter, public holidays, weeks, months, ages, working days', () => {
    const easters = {1961: [4, 2], 2000: [4, 23], 2024: [3, 31], 2025: [4, 20], 2026: [4, 5], 2027: [3, 28], 2028: [4, 16], 2030: [4, 21], 2038: [4, 25]};
    for (const [year, [month, d]] of Object.entries(easters))
        assertEquals(easter(Number(year)), day(Number(year), month, d), `Easter ${year}`);
    assertEquals(holidays(2027).length, 11);
    assertEquals(holidays(2027).map(holiday => holiday.day), [...holidays(2027).map(holiday => holiday.day)].sort((a, b) => a - b));
    assertEquals(holidays(2027).filter(holiday => weekday(holiday.day) <= 5).length, 7);
    assertEquals(holidays(2028).filter(holiday => weekday(holiday.day) <= 5).length, 9);
    assertEquals(isoWeek(day(2026, 12, 31)), [2026, 53]);
    assertEquals(isoWeek(day(2027, 1, 1)), [2026, 53], '1 January 2027 is still week 53 of 2026');
    assertEquals(isoWeek(day(2024, 12, 30)), [2025, 1]);
    assertEquals(isoWeek(day(2027, 1, 4)), [2027, 1]);
    assertEquals(mondayOfWeek(2027, 1), day(2027, 1, 4));
    assertEquals(mondayOfWeek(2026, 53), day(2026, 12, 28));
    assertEquals(mondayOfWeek(2027, 53), null);
    assertEquals(weekday(day(2027, 3, 9)), 2);
    assertEquals(weekday(day(2027, 3, 14)), 7);
    assertEquals(addMonths(day(2028, 1, 31), 1), day(2028, 2, 29));
    assertEquals(addMonths(day(2027, 1, 31), 1), day(2027, 2, 28));
    assertEquals(addMonths(day(2028, 2, 29), 12), day(2029, 2, 28));
    assertEquals(addMonths(day(2027, 3, 31), -1), day(2027, 2, 28));
    assertEquals(elapsed(day(2000, 2, 29), day(2027, 3, 9)), {years: 27, months: 0, days: 8});
    assertEquals(elapsed(day(1999, 12, 31), day(2027, 3, 9)), {years: 27, months: 2, days: 6});
    assertEquals(elapsed(day(2027, 3, 9), day(2027, 3, 9)), {years: 0, months: 0, days: 0});
    assertEquals(workingDaysBetween(day(2027, 12, 1), day(2027, 12, 31)), 23);
    assertEquals(workingDaysBetween(day(2027, 12, 31), day(2027, 12, 1)), 23, 'either way round');
    assertEquals(workingDaysBetween(day(2027, 3, 29), day(2027, 3, 29)), 0, 'Easter Monday');
    assertEquals(workingDaysAfter(day(2027, 3, 26), 1), day(2027, 3, 30), 'Easter Monday is skipped');
    assertEquals(workingDaysAfter(day(2027, 12, 3), 10), day(2027, 12, 17));
    assertEquals(weekday(day(2027, 3, 9) + DAY), 3);
    assertEquals(formatDuration(285, 'fr-FR'), '4 h 45 min');
    assertEquals(formatDuration(45, 'fr-FR'), '45 min');
    assertEquals(formatDuration(1200, 'fr-FR'), '20 h');
    assertEquals(formatDuration(-50, 'fr-FR'), '−50 min');
    assertEquals(formatDuration(0, 'fr-FR'), '0 min');
});

test('a date year-less is the next one to come, today included', () => {
    assertEquals(ask('quel jour le 9/03').answer.weekday, 2, 'today');
    assertEquals(ask('quel jour le 8/03').answer.weekday, 3, 'a year later: 8 March 2028');
    assertEquals(ask('quel jour le 29/02').answer.weekday, 2, '29 February 2028');
    assertEquals(ask('25/12 + 45 jours').answer.date, '2028-02-08');
    assertEquals(ask('quel jour le 3 avril').answer.weekday, 6);
    assertEquals(ask('âge 5 mai').answer, {calc: 'anciennete', years: 0, months: 10, days: 4}, 'a birth date without a year is the last one gone by');
});

async function provider(locale = 'fr-FR', gettext = null) {
    const found = new CalcProvider({copyText() {}, decimal: ',', now: () => CORPUS_NOW, clock: () => ({zone: 'Europe/Paris', locale})});
    await found.init({gettext: gettext ?? FR});
    return query => found.search(query, {cancellable: new Gio.Cancellable(), limit: 4, emit() {}});
}

test('the calculator source answers a sentence, after what it already read', async () => {
    const search = await provider();
    const [row] = await search('combien d\'heures entre 13h45 et 18h30');
    assertEquals([row.title, plain(row.subtitle), row.data.copy], ['4 h 45 min', 'de 13:45 à 18:30 · 285 min', '4 h 45 min']);
    assertEquals(plain(row.data.full), 'de 13:45 à 18:30 · 285 min = 4 h 45 min');
    assertEquals(row.icon, 'preferences-system-time-symbolic');
    assertEquals((await search('quel jour le 14/07/2027'))[0].icon, 'x-office-calendar-symbolic');
    assertEquals((await search('rapport annuel')).length, 0);
    // What the calculator read before keeps its answer: a conversion, and no second row for the same.
    const rows = await search('0,4 h en minutes');
    assertEquals(rows.map(found => found.title), ['24 min']);
    assertEquals(rows[0].data.answer.calc, 'heures-decimales', 'and it is known to be that calculation');
    assertEquals((await search('2 + 2')).map(found => found.title), ['4']);
    assertEquals(plain((await search('dans 45 jours'))[0].subtitle), 'dans 45 jours', 'the date question already there is untouched');
});

test('"25/12" is a date, then the division it can also be; a first number that may be a month keeps the division first', async () => {
    const search = await provider();
    const rows = await search('25/12');
    assertEquals(rows.map(found => found.title), ['samedi 25 décembre 2027', '2,08333333333'], 'the first number can only be a day');
    assertEquals(plain(rows[0].subtitle), 'dans 291 jours · semaine 51');
    assertEquals(rows[0].data.copy, 'samedi 25 décembre 2027');
    assertEquals((await search('10/3')).map(found => found.title)[0], '3,33333333333', 'a fraction as much as a date: the division first');
    assertEquals((await search('45/12')).map(found => found.title), ['3,75'], 'no date: the division alone');
    assertEquals((await search('31/02')).length, 1, '31 February is not a date');
    assertEquals((await search('14 juillet')).length, 0, 'a date written out is left to the search');
    assert(rows[0].providerScore > rows[1].providerScore, 'in the order they are listed');
    const ids = new Set(rows.map(found => found.id));
    assertEquals(ids.size, rows.length, 'one id each');
});

test('the public holidays of a year: how many, then the next ones', async () => {
    const search = await provider();
    const rows = await search('fériés 2027');
    assertEquals(rows.map(found => found.title), ['7 fériés en semaine', 'lundi 29 mars', 'jeudi 6 mai', 'lundi 17 mai']);
    assertEquals(rows.map(found => plain(found.subtitle)).slice(1), ['lundi de Pâques', 'Ascension', 'lundi de Pentecôte']);
    assertEquals(plain(rows[0].subtitle), 'sur 11 en 2027 · France métropolitaine');
    assert(rows[0].data.full.includes('Noël') && rows[0].data.full.split('\n').length === 12, 'the whole list is copied with Ctrl+K');
    assertEquals(rows[1].data.copy, 'lundi 29 mars');
    assertEquals((await search('fériés 2028'))[0].data.answer.count, 9);
    assertEquals((await search('fériés 2026')).length, 1, 'a year gone by: no next ones');
    assertEquals((await search('fériés 2029')).length, 4, 'a year to come: its first ones');
    assertEquals((await search('combien de jours fériés en semaine')).length, 4, 'a question without a year: this year');
});
