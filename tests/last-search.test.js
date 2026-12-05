// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {KEEP_MS, LastSearch} from '../src/core/last-search.js';
import {MAX_QUERY_CHARS} from '../src/core/query-history.js';
import {assert, assertEquals, test} from './harness.js';

test('a search left is brought back, with its type of file, for two minutes', () => {
    const last = new LastSearch();
    assert(last.isEmpty, 'nothing at first');
    assertEquals(last.recall(0), null);
    assertEquals(last.remember({text: 'facture mars', typeId: 'pdf'}, 1000), true);
    assertEquals(last.recall(1000), {text: 'facture mars', typeId: 'pdf'});
    assertEquals(last.recall(1000 + KEEP_MS - 1), {text: 'facture mars', typeId: 'pdf'}, 'still there just before');
    assertEquals(KEEP_MS, 120000);
    assertEquals(last.recall(1000 + KEEP_MS), null, 'gone at two minutes');
    assert(last.isEmpty, 'and forgotten, not just hidden');
    assertEquals(last.recall(1000), null);
});

test('a search with no type of file is kept as it is, spaces and all', () => {
    const last = new LastSearch();
    last.remember({text: ' two  words ', typeId: null}, 1);
    assertEquals(last.recall(2).text, ' two  words ', 'the field comes back as it was left');
    assertEquals(last.recall(NaN), null, 'a time that is not one forgets');
    assert(last.isEmpty);
    last.remember({text: 'budget'}, 5);
    assertEquals(last.recall(6), {text: 'budget', typeId: null});
    last.remember({text: 'budget', typeId: 42}, 5);
    assertEquals(last.recall(6).typeId, null, 'a type that is not a name is no type');
});

test('the newest search replaces the one before, and an empty or refused one empties the memory', () => {
    const last = new LastSearch();
    last.remember({text: 'one', typeId: null}, 1);
    last.remember({text: 'two', typeId: null}, 2);
    assertEquals(last.recall(3).text, 'two');
    assertEquals(last.remember({text: '   ', typeId: null}, 4), false);
    assertEquals(last.recall(5), null, 'closing on an empty field leaves nothing to bring back');
    last.remember({text: 'three', typeId: null}, 6);
    assertEquals(last.remember({text: 'x'.repeat(MAX_QUERY_CHARS + 1), typeId: null}, 7), false);
    assert(last.isEmpty, 'a text too long to be typed by a person empties it too');
    last.remember({text: 'four', typeId: null}, 8);
    assertEquals(last.remember({text: 'four', typeId: null}, NaN), false, 'no time, no memory');
    assert(last.isEmpty);
    assertEquals(last.remember({text: 5, typeId: null}, 9), false);
    assertEquals(last.remember(null, 9), false);
});

test('a search about health is never kept, a word that only looks like one is', () => {
    const last = new LastSearch();
    assertEquals(last.remember({text: 'imc 70 kg 1m75', typeId: null}, 1), false);
    assertEquals(last.remember({text: 'BMI 22 and 1.80 m', typeId: null}, 1), false);
    assertEquals(last.remember({text: 'imc', typeId: null}, 1), true, 'the word alone says nothing about anyone');
    assertEquals(last.remember({text: 'imc 70 kg 1m75', typeId: 'pdf'}, 1), false);
    assert(last.isEmpty);
});

test('forgetting empties the memory, and a clock that went back forgets too', () => {
    const last = new LastSearch();
    last.remember({text: 'budget', typeId: null}, 1000);
    last.forget();
    assert(last.isEmpty);
    assertEquals(last.recall(1001), null);
    last.remember({text: 'budget', typeId: null}, 1000);
    assertEquals(last.recall(999), null, 'before it was kept: not believable');
    assert(last.isEmpty);
    last.forget();
    last.forget();
});
