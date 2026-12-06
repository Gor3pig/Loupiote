// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {createMatcher, TIER} from '../src/core/matching.js';
import {assert, assertEquals, test} from './harness.js';

const match = (query, text) => createMatcher(query).match(text);
const score = (query, text) => match(query, text)?.score ?? null;

test('an empty or blank query matches nothing', () => {
    assert(createMatcher('').isEmpty && createMatcher('   ').isEmpty, 'isEmpty');
    assertEquals(match('  ', 'Firefox'), null);
});

test('kinds of match are ranked exact > prefix > word prefix > initials > substring > fuzzy', () => {
    const exact = score('terminal', 'Terminal');
    const prefix = score('term', 'Terminal');
    const word = score('term', 'GNOME Terminal');
    const initials = score('gt', 'GNOME Terminal');
    const sub = score('rmin', 'Terminal');
    const fuzzy = score('ff', 'Firefox');
    assertEquals(exact, TIER.EXACT);
    assertEquals(prefix, TIER.PREFIX);
    assertEquals(word, TIER.WORD_PREFIX);
    assertEquals(initials, TIER.INITIALS);
    assert(sub < TIER.SUBSTRING + 1e-9 && sub > TIER.FUZZY, `substring ${sub}`);
    assert(fuzzy <= TIER.FUZZY && fuzzy > 0, `fuzzy ${fuzzy}`);
    assert(exact > prefix && prefix > word && word > initials && initials > sub && sub > fuzzy, 'order');
});

test('accents and case are ignored in both directions', () => {
    assertEquals(score('cafe', 'Café'), TIER.EXACT);
    assertEquals(score('CAFÉ', 'cafe'), TIER.EXACT);
    assertEquals(score('ecole', 'École primaire'), TIER.PREFIX);
});

test('"ff" finds Firefox and "gt" finds GNOME Terminal', () => {
    assert(match('ff', 'Firefox') !== null, 'ff');
    assert(match('gt', 'GNOME Terminal') !== null, 'gt');
});

test('highlight ranges point at the matched characters', () => {
    assertEquals(match('fi', 'Firefox').ranges, [[0, 2]]);
    assertEquals(match('term', 'GNOME Terminal').ranges, [[6, 10]]);
    assertEquals(match('gt', 'GNOME Terminal').ranges, [[0, 1], [6, 7]]);
    assertEquals(match('ff', 'Firefox').ranges, [[0, 1], [4, 5]]);
});

test('ranges stay valid for accented text', () => {
    assertEquals(match('ele', 'Élève').ranges, [[0, 3]]);
});

test('a substring later in the text scores a little lower', () => {
    assert(score('rm', 'xrmab') > score('rm', 'xxxxrm'), 'later is lower');
});

test('letters that are not in the text give no match', () => {
    assertEquals(match('zq', 'Firefox'), null);
    assertEquals(match('xyz', ''), null);
});

test('a fuzzy match spread over a long text is rejected', () => {
    assertEquals(match('ab', `a${'x'.repeat(30)}b`), null);
});

test('several words must all match', () => {
    assert(match('gnome ter', 'GNOME Terminal') !== null, 'prefix of the whole');
    assert(match('term gnome', 'GNOME Terminal') !== null, 'any order');
    assertEquals(match('term zzz', 'GNOME Terminal'), null);
});

test('several words highlight every part', () => {
    assertEquals(match('term gnome', 'GNOME Terminal').ranges, [[0, 5], [6, 10]]);
});

test('extra spaces in the query are ignored', () => {
    assertEquals(score('  term   gnome ', 'GNOME Terminal'), score('term gnome', 'GNOME Terminal'));
});

test('matchFolded gives the same result as match for folded text', () => {
    const matcher = createMatcher('fi');
    assertEquals(matcher.matchFolded('firefox'), matcher.match('Firefox'));
});

test('a fuzzy match that starts a word scores a little higher', () => {
    assert(score('fe', 'fire') > score('fe', 'xfire'), 'word start bonus');
});

test('several words never score above the word-prefix tier', () => {
    assertEquals(score('term gnome', 'GNOME Terminal'), TIER.WORD_PREFIX);
});

test('the query is split into words on any amount of white space', () => {
    assertEquals(createMatcher('  a   b ').tokens, ['a', 'b']);
});

test('letters found here and there count only inside one word, from its first letter', () => {
    // A typo still finds the name.
    assert(match('firefx', 'Firefox') !== null, 'a letter missing');
    assert(match('termnal', 'GNOME Terminal') !== null, 'in the second word');
    assert(match('ff', 'Mozilla Firefox') !== null, 'the first letters of one word');
    // But not letters spread over a name: it only makes noise.
    assertEquals(match('son', 'Visionneur d’images'), null, 'the letters are not the start of a word');
    assertEquals(match('term', 'Éditeur d’image GIMP'), null, 'spread over two words');
    assertEquals(match('vid', 'Visionneur de documents'), null, 'the last letter is in another word');
    assertEquals(match('mus', 'Moniteur système'), null, 'letters of two words');
    assertEquals(match('souris', 'Visionneur d’images'), null, 'five letters or more still start a word');
});

test('five letters or more may be the words typed together', () => {
    assert(match('latearr', 'Late Arrival') !== null, 'latearr');
    assert(match('gnometerm', 'GNOME Terminal') !== null, 'gnometerm');
    assertEquals(match('latea', 'Late Arrival') === null, false, 'five letters');
    assertEquals(match('late', 'Late Arrival')?.score, TIER.PREFIX, 'a start of the text, not a spread');
});

test('the letters of a word are looked for from each word that starts with the first one', () => {
    // The first "f" is in "Profile", but a later word starts with it: the later one is used.
    const found = match('ff', 'Profile Firefox');
    assert(found !== null, 'found by the second word');
    assertEquals(found.ranges, [[8, 9], [12, 13]]);
});

test('a word too sparse for its letters is not matched either', () => {
    assertEquals(match('ab', 'a' + 'x'.repeat(10) + 'b'), null, 'density');
});

test('the score of letters found in one word is known: it stays under the other kinds', () => {
    // "ff" in "Firefox": 2 letters over 5 positions.
    assert(Math.abs(score('ff', 'Firefox') - (0.25 + 0.2 * (2 / 5) + 0.05)) < 1e-9, `score ${score('ff', 'Firefox')}`);
    assert(score('ff', 'Firefox') < score('rmin', 'Terminal'), 'under a substring');
});
