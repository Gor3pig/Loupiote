// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {ChoiceMemory, choiceQuery} from '../src/core/choice-memory.js';
import {assert, assertEquals, test} from './harness.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 2);

test('choices: a search is kept folded, in one piece, and only when it is short and not empty', () => {
    assertEquals(choiceQuery('  Café   Noir '), 'cafe noir');
    assertEquals(choiceQuery(''), null);
    assertEquals(choiceQuery('   '), null);
    assertEquals(choiceQuery('x'.repeat(32)), 'x'.repeat(32));
    assertEquals(choiceQuery('x'.repeat(33)), null);
    assertEquals(choiceQuery(42), null);
});

test('choices: a result is learned only after it was chosen twice for the same search', () => {
    const memory = new ChoiceMemory();
    memory.record('fir', 'apps:firefox', NOW);
    assertEquals(memory.learned('fir', NOW), null);
    memory.record('FIR', 'apps:firefox', NOW + 1000);
    assertEquals(memory.learned('fir', NOW + 2000), 'apps:firefox');
    assertEquals(memory.learned('fire', NOW + 2000), null, 'another search learned nothing');
    assertEquals(memory.learned('', NOW), null);
});

test('choices: the result chosen most wins, and on a tie the first one chosen', () => {
    const memory = new ChoiceMemory();
    for (const key of ['a', 'b', 'b', 'a'])
        memory.record('te', key, NOW);
    assertEquals(memory.learned('te', NOW), 'a');
    memory.record('te', 'b', NOW);
    assertEquals(memory.learned('te', NOW), 'b');
});

test('choices: a search that was not repeated for 90 days is forgotten, and so is the oldest beyond 200', () => {
    const memory = new ChoiceMemory();
    memory.record('old', 'k', NOW);
    memory.record('old', 'k', NOW);
    assertEquals(memory.learned('old', NOW + 90 * DAY), 'k');
    assertEquals(memory.learned('old', NOW + 91 * DAY), null);
    memory.record('on the day', 'k', NOW + 90 * DAY);
    assertEquals(memory.size, 2, 'a search of exactly 90 days is still kept');
    memory.record('after', 'k', NOW + 90 * DAY + 1);
    assertEquals(memory.size, 2, 'the old one was dropped by the next record');
    const many = new ChoiceMemory();
    for (let i = 0; i < 220; i++)
        many.record(`search ${i}`, 'k', NOW + i);
    assertEquals(many.size, 200);
    many.record('one more', 'k', NOW + 5000);
    assertEquals(many.size, 200, 'never more than 200');
    many.record('search 0', 'k', NOW + 10000);
    assert(many.serialize().entries['search 0'] !== undefined, 'a search used again stays');
    assertEquals(many.serialize().entries['search 1'], undefined, 'the least recently used one went');
});

test('choices: nothing is recorded without a search or a key', () => {
    const memory = new ChoiceMemory();
    memory.record('', 'k', NOW);
    memory.record('   ', 'k', NOW);
    memory.record('q', '', NOW);
    memory.record('q', 42, NOW);
    memory.record('q', null, NOW);
    memory.record('x'.repeat(33), 'k', NOW);
    assertEquals([memory.size, memory.dirty], [0, false]);
});

test('choices: a search keeps few results, the least chosen going first, never the one just chosen', () => {
    const memory = new ChoiceMemory();
    for (const key of ['e', 'e', 'd', 'd', 'c', 'c', 'b', 'b', 'a', 'a'])
        memory.record('q', key, NOW);
    memory.record('q', 'f', NOW);
    const keys = Object.keys(memory.serialize().entries.q.keys).sort();
    assertEquals(keys, ['b', 'c', 'd', 'e', 'f'], 'a, the first of the least chosen, went');
    // The least chosen goes, not the first one met.
    const uneven = new ChoiceMemory();
    for (const key of ['a', 'a', 'a', 'b', 'c', 'c', 'd', 'd', 'e', 'e'])
        uneven.record('q', key, NOW);
    uneven.record('q', 'f', NOW);
    assertEquals(Object.keys(uneven.serialize().entries.q.keys).sort(), ['a', 'c', 'd', 'e', 'f']);
    // The strongest are kept when a file holds more than that.
    const many = ChoiceMemory.from({entries: {q: {last: NOW, keys: {a: 1, b: 7, c: 3, d: 9, e: 2, f: 5, g: 4}}}});
    assertEquals(Object.keys(many.serialize().entries.q.keys).sort(), ['b', 'c', 'd', 'f', 'g']);
});

test('choices: what is written can be read back, and what is malformed is ignored', () => {
    const memory = new ChoiceMemory();
    memory.record('fir', 'apps:firefox', NOW);
    memory.record('fir', 'apps:firefox', NOW);
    const copy = ChoiceMemory.from(JSON.parse(JSON.stringify(memory.serialize())));
    assertEquals(copy.learned('fir', NOW), 'apps:firefox');
    assertEquals(copy.dirty, false);
    for (const bad of [null, 'x', 3, {}, {entries: 4}, {entries: {fir: 'x'}}, {entries: {fir: {last: 'x', keys: {a: 2}}}}, {entries: {fir: {last: 1, keys: {a: 'x', b: -1, c: 1.5}}}}, {entries: {'Not Folded': {last: 1, keys: {a: 2}}}},
        {entries: {fir: null}}, {entries: {fir: {keys: {a: 2}}}}, {entries: {fir: {last: 1}}}, {entries: {fir: {last: 1, keys: 'x'}}}, {entries: {fir: {last: 1, keys: null}}},
        {entries: {fir: {last: 1, keys: {a: 0}}}}, {entries: {fir: {last: 1, keys: {'': 2}}}}, {entries: {fir: {last: Infinity, keys: {a: 2}}}}])
        assertEquals(ChoiceMemory.from(bad).size, 0, JSON.stringify(bad));
});

test('choices: clearing forgets everything and says something changed', () => {
    const memory = new ChoiceMemory();
    memory.record('q', 'k', NOW);
    memory.markSaved();
    assertEquals(memory.dirty, false);
    memory.clear();
    assertEquals([memory.size, memory.dirty], [0, true]);
    const empty = new ChoiceMemory();
    empty.clear();
    assertEquals(empty.dirty, false);
});
