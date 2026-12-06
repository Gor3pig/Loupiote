// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {parseTimer} from '../src/core/timer-parse.js';
import {assertEquals, test} from './harness.js';

const start = (seconds, label = '') => ({kind: 'start', seconds, label});

test('timer: a length of time after the keyword, in both languages, in every usual way of writing it', () => {
    const cases = {
        'timer 10 min': 600, 'minuteur 10 min': 600, 'timer 10min': 600, 'timer 10 minutes': 600, 'minuteur 10 minutes': 600,
        'timer 25m': 1500, 'timer 90 s': 90, 'timer 90s': 90, 'timer 45 sec': 45, 'minuteur 30 secondes': 30,
        'timer 2 h': 7200, 'timer 2h': 7200, 'timer 2 hours': 7200, 'minuteur 2 heures': 7200, 'minuteur 1 heure': 3600,
        'timer 1h30': 5400, 'timer 1h30m': 5400, 'timer 1 h 30': 5400, 'timer 1 h 30 min': 5400, 'minuteur 1h 30': 5400,
        'timer 1,5 h': 5400, 'timer 1.5h': 5400, 'timer 0,5 min': 30, 'timer 2 hours 15 minutes': 8100,
        'timer 1 s': 1, 'timer 24 h': 86400, 'timer 23h59': 86340,
    };
    for (const [text, seconds] of Object.entries(cases))
        assertEquals(parseTimer(text), start(seconds), text);
});

test('timer: capitals, accents, spaces and a final question mark do not matter', () => {
    assertEquals(parseTimer('  TIMER   10   MIN  '), start(600));
    assertEquals(parseTimer('Minuteur 10 min ?'), start(600));
    assertEquals(parseTimer('minuteur 10 min.'), start(600));
});

test('timer: what is left over is the name, before or after the length, without its small words', () => {
    assertEquals(parseTimer('minuteur 1h30 thé'), start(5400, 'thé'));
    assertEquals(parseTimer('timer tea 3 min'), start(180, 'tea'));
    assertEquals(parseTimer('minuteur de 10 minutes pour les pâtes'), start(600, 'les pâtes'));
    assertEquals(parseTimer('timer for 5 minutes for the eggs'), start(300, 'the eggs'));
    assertEquals(parseTimer('timer 10 min - pasta'), start(600, 'pasta'));
    assertEquals(parseTimer('timer 10 min Pizza 2'), start(600, 'Pizza 2'), 'the casing and a number of the name are kept');
    assertEquals(parseTimer(`timer 10 min ${'x'.repeat(60)}`), start(600, 'x'.repeat(40)), 'a name is kept to 40 characters');
});

test('timer: minutes after hours stop at 59, and a bare number elsewhere is a name, not minutes', () => {
    assertEquals(parseTimer('timer 1 h 59'), start(7140));
    assertEquals(parseTimer('timer 1 h 5'), start(3900));
    assertEquals(parseTimer('timer 1 h 60'), start(3600, '60'));
    assertEquals(parseTimer('timer 1 h 123'), start(3600, '123'));
    assertEquals(parseTimer('timer 1h59'), start(7140));
    assertEquals(parseTimer('timer 1h60'), null);
    assertEquals(parseTimer('timer 10 min 30'), start(600, '30'));
    assertEquals(parseTimer('timer 90 s 30'), start(90, '30'));
});

test('timer: a text of 80 characters is read, one of 81 is not; a small word at the end of the name is dropped too', () => {
    const base = 'timer 10 min ';
    assertEquals(parseTimer(base + 'x'.repeat(80 - base.length)), start(600, 'x'.repeat(40)));
    assertEquals(parseTimer(base + 'x'.repeat(81 - base.length)), null);
    assertEquals(parseTimer('timer 10 min pasta for'), start(600, 'pasta'));
    assertEquals(parseTimer('timer for 10 min'), start(600));
});

test('timer: the keyword alone lists the running timers', () => {
    assertEquals(parseTimer('timer'), {kind: 'list'});
    assertEquals(parseTimer('Minuteur'), {kind: 'list'});
    assertEquals(parseTimer('  timer  '), {kind: 'list'});
});

test('timer: a length outside 1 second to 24 hours, or none, is not a timer', () => {
    for (const text of ['timer 0 s', 'timer 0 min', 'timer 24 h 1 s', 'timer 25 h', 'timer 1500 min', 'timer thé', 'timer 1h75', 'timer abc min', 'timer -5 min'])
        assertEquals(parseTimer(text), null, text);
});

test('timer: a number with no unit asks for one, and nothing is guessed', () => {
    for (const text of ['timer 10', 'minuteur 25', 'timer 1,5', 'timer pasta 3', 'MINUTEUR   7  '])
        assertEquals(parseTimer(text), {kind: 'needsUnit'}, text);
    // A unit, a length out of range or no number at all stay what they were.
    assertEquals(parseTimer('timer 10 min'), start(600));
    assertEquals(parseTimer('timer 25 h'), null);
    assertEquals(parseTimer('timer 1234567'), null);
    assertEquals(parseTimer('timers 10'), null);
    assertEquals(parseTimer('10 timer'), null);
});

test('timer: a file or a word that only looks like it is left to the search', () => {
    for (const text of ['timer.txt', 'timers 10 min', 'minuterie 10 min', '10 min timer', 'my timer 10 min', 'chrono 10 min', '', '   ', 'timer10min', 'x'.repeat(100)])
        assertEquals(parseTimer(text), null, text);
    assertEquals(parseTimer(null), null);
    assertEquals(parseTimer(42), null);
});

test('timer: control characters of a name are dropped', () => {
    assertEquals(parseTimer('timer 5 min a\u0007b\u202ec'), start(300, 'abc'));
});
