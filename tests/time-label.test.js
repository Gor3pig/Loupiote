// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {quoteTime, readFileSyntax} from '../src/core/file-syntax.js';
import {timeLabel} from '../src/core/time-label.js';
import {assertEquals, test} from './harness.js';

const say = text => timeLabel(readFileSyntax(text).time, t => t, 'en-US');

test('the chip names the time that was read', () => {
    assertEquals(say('x today'), 'Today');
    assertEquals(say('x yesterday'), 'Yesterday');
    assertEquals(say('x this week'), 'This week');
    assertEquals(say('x last week'), 'Last week');
    assertEquals(say('x this month'), 'This month');
    assertEquals(say('x last month'), 'Last month');
    assertEquals(say('x this year'), 'This year');
    assertEquals(say('x last year'), 'Last year');
    assertEquals(say('x last 7 days'), 'Last 7 days');
    assertEquals(say('x last 2 weeks'), 'Last 2 weeks');
    assertEquals(say('x last 3 months'), 'Last 3 months');
    assertEquals(say('x last 2 years'), 'Last 2 years');
    assertEquals(say('x in march'), 'March');
    assertEquals(say('x in march 2025'), 'March 2025');
    assertEquals(say('x in 2025'), '2025');
});

test('the chip says it in the language asked, and says nothing when no time was read', () => {
    assertEquals(timeLabel({kind: 'day', offset: -1}, t => `[${t}]`), '[Yesterday]');
    assertEquals(timeLabel({kind: 'month-of', month: 3, year: null}, t => t, 'fr-FR'), 'Mars');
    assertEquals(timeLabel({kind: 'month-of', month: 12, year: 2024}, t => t, 'fr-FR'), 'Décembre 2024');
    assertEquals(timeLabel(null, t => t), null);
    assertEquals(timeLabel({kind: 'nothing'}, t => t), null);
    assertEquals(timeLabel({kind: 'last', n: 3, unit: 'decade'}, t => t), null);
});

test('where a time is said in the text typed, and leaving it out', () => {
    assertEquals(readFileSyntax('photos last week').timeSpan, [7, 16]);
    assertEquals(readFileSyntax('"a b" photos hier -x').timeSpan, [13, 17], 'positions are those of what was typed, quotes and exclusions included');
    assertEquals(readFileSyntax('-brouillon photos hier').timeSpan, [18, 22], 'also after an exclusion');
    assertEquals(readFileSyntax('photos').timeSpan, null);
    assertEquals(quoteTime('photos last week'), 'photos "last week"');
    assertEquals(quoteTime('"a b" photos hier'), '"a b" photos "hier"');
    assertEquals(quoteTime('photos'), 'photos');
    assertEquals(readFileSyntax(quoteTime('photos last week')).time, null, 'quoted, it is no longer a time');
    assertEquals(readFileSyntax(quoteTime('photos last week')).phrases[0].words, ['last', 'week'], 'but words to search for');
});
