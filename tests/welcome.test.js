// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {WELCOME_OPENINGS, afterShown, readSeen, welcomeLine} from '../src/core/welcome.js';
import {assert, assertEquals, test} from './harness.js';
import {translator} from './po.js';

const tag = text => `[${text}]`;

test('welcome: shown for the first three openings only', () => {
    assertEquals(WELCOME_OPENINGS, 3);
    for (const seen of [0, 1, 2])
        assertEquals(welcomeLine(seen, tag), '[Type to search · ? for help · Esc to close]');
    assertEquals(welcomeLine(3, tag), null);
    assertEquals(welcomeLine(4, tag), null);
});

test('welcome: a count that makes no sense counts as seen', () => {
    for (const bad of [-1, 1.5, NaN, Infinity, '1', null, undefined, {}, 99])
        assertEquals(welcomeLine(bad, tag), null, String(bad));
    assertEquals(readSeen(2), 2);
    assertEquals(readSeen(-1), 3);
});

test('welcome: each opening that shows it counts, and the count stops at three', () => {
    let seen = 0;
    const shown = [];
    for (let opening = 0; opening < 5; opening++) {
        shown.push(welcomeLine(seen, tag) !== null);
        seen = afterShown(seen);
    }
    assertEquals(shown, [true, true, true, false, false]);
    assertEquals(afterShown(3), 3);
    assertEquals(afterShown('x'), 3);
});

test('welcome: the line is translated and says what to type, the help and the way out', () => {
    const french = welcomeLine(0, translator('fr'));
    assert(french !== null && french !== welcomeLine(0, text => text), 'translated');
    assert(french.includes('?') && french.includes('Échap'), french);
});
