// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {Frecency} from '../src/core/frecency.js';
import {createMatcher} from '../src/core/matching.js';
import {SCORING, learnedBonus, scoreForEmptyQuery, scoreResult, withKeyword} from '../src/core/scoring.js';
import {assert, assertEquals, test} from './harness.js';

const NOW = 1_700_000_000_000;
const matcher = query => createMatcher(query);
const frecencyWith = (key, uses) => {
    const f = new Frecency();
    for (let i = 0; i < uses; i++)
        f.record(key, NOW);
    return f;
};

test('an empty query scores nothing', () => {
    assertEquals(scoreResult({id: '1', title: 'Firefox'}, matcher(''), null, NOW), null);
});

test('a result that does not match is dropped', () => {
    assertEquals(scoreResult({id: '1', title: 'Firefox'}, matcher('zq'), null, NOW), null);
});

test('a very weak match is dropped (below the minimum)', () => {
    const weak = {id: '1', title: 'Firefox', matchFields: [{text: 'Firefox', weight: 0.1}]};
    assertEquals(scoreResult(weak, matcher('fi'), null, NOW), null);
});

test('the best of the match fields counts, each with its weight', () => {
    const app = {
        id: '1',
        title: 'Navigateur',
        matchFields: ['Navigateur', {text: 'firefox', weight: 0.5}],
    };
    const scored = scoreResult(app, matcher('fire'), null, NOW);
    assert(scored !== null, 'matched through the keyword');
    assertEquals(scored.text, 0.92 * 0.5);
});

test('highlight ranges only come from the title', () => {
    const app = {id: '1', title: 'Navigateur', matchFields: ['Navigateur', 'firefox']};
    assertEquals(scoreResult(app, matcher('fire'), null, NOW).ranges, []);
    const direct = {id: '2', title: 'Firefox'};
    assertEquals(scoreResult(direct, matcher('fire'), null, NOW).ranges, [[0, 4]]);
});

test('frecency raises a good match, by at most the cap', () => {
    const r = {id: '1', title: 'Firefox', frecencyKey: 'apps:ff'};
    const plain = scoreResult(r, matcher('fire'), null, NOW);
    const boosted = scoreResult(r, matcher('fire'), frecencyWith('apps:ff', 50), NOW);
    assert(boosted.final > plain.final, 'boosted');
    assert(boosted.bonus <= SCORING.FRECENCY_MAX, `bonus ${boosted.bonus} within the cap`);
    assertEquals(boosted.text, plain.text);
});

test('frecency never lifts a weak match', () => {
    const r = {id: '1', title: 'Firefox', frecencyKey: 'apps:ff', matchFields: [{text: 'Firefox', weight: 0.5}]};
    const weak = scoreResult(r, matcher('ff'), frecencyWith('apps:ff', 50), NOW);
    assert(weak !== null && weak.text < SCORING.FRECENCY_MIN_TEXT, `precondition: weak but kept (${weak?.text})`);
    assertEquals(weak.bonus, 0);
});

test('a heavily used weak match does not beat a good match', () => {
    const popular = {id: '1', title: 'Firefox', frecencyKey: 'a'};
    const good = {id: '2', title: 'Terminal', frecencyKey: 'b'};
    const f = frecencyWith('a', 500);
    const m = matcher('term');
    const goodScore = scoreResult(good, m, f, NOW);
    const popularScore = scoreResult({...popular, title: 'Xterminator games'}, m, f, NOW);
    assert(goodScore.final > popularScore.final, 'good match first');
});

test('a result without a frecency key gets no bonus', () => {
    const scored = scoreResult({id: '1', title: 'Firefox'}, matcher('fire'), frecencyWith('x', 9), NOW);
    assertEquals(scored.bonus, 0);
});

test('providerScore is mixed with the name match', () => {
    const file = {id: '1', title: 'report.odt', providerScore: 1};
    const named = scoreResult(file, matcher('report'), null, NOW);
    assertEquals(named.text, 0.5 * 1 + 0.5 * 0.92);
    const contentOnly = scoreResult({id: '2', title: 'notes.odt', providerScore: 0.8}, matcher('invoice'), null, NOW);
    assertEquals(contentOnly.text, 0.5 * 0.8);
});

test('providerScore is clamped to 0..1', () => {
    const high = scoreResult({id: '1', title: 'x', providerScore: 7}, matcher('nomatch'), null, NOW);
    assertEquals(high.text, 0.5);
});

test('a provider score too low is dropped', () => {
    assertEquals(scoreResult({id: '1', title: 'x', providerScore: 0.1}, matcher('zz'), null, NOW), null);
});

test('for an empty query only frecency ranks a result', () => {
    const r = {id: '1', title: 'Firefox', frecencyKey: 'apps:ff'};
    assertEquals(scoreForEmptyQuery(r, null, NOW).final, 0);
    const scored = scoreForEmptyQuery(r, frecencyWith('apps:ff', 3), NOW);
    assert(scored.final > 0 && scored.text === 0, 'frecency only');
});

test('highlight ranges are only given when the matching field is the title itself', () => {
    const odd = {id: '1', title: 'Navigateur', matchFields: [{text: 'Firefox'}, {text: 'Navigateur', weight: 0.1}]};
    assertEquals(scoreResult(odd, matcher('fire'), null, NOW).ranges, [], 'matched on another text than the title');
    const same = {id: '2', title: 'Firefox', matchFields: [{text: 'Firefox'}, {text: 'web'}]};
    assertEquals(scoreResult(same, matcher('fire'), null, NOW).ranges, [[0, 4]]);
});

test('learned: a result learned for a search gains a little, never as far as a better kind of match', () => {
    for (const text of [0.31, 0.5, 0.54, 0.6, 0.74, 0.8, 0.9, 0.99]) {
        const gain = learnedBonus(text);
        assert(gain >= 0 && gain <= SCORING.LEARNED_MAX, `the gain at ${text} is ${gain}`);
        const floor = [0.5, 0.55, 0.75, 0.8, 0.92, 1].find(candidate => candidate > text);
        assert(text + gain < floor, `${text} + ${gain} reaches ${floor}`);
    }
    assertEquals(learnedBonus(1), 0);
    assertEquals(learnedBonus(0.6, 0.2), 0.0, 'frecency already took the room there is');
});

test('learned: only the learned result gains, only with a good enough match, and never a drastic one', () => {
    const f = new Frecency();
    const make = extra => ({id: '1', title: 'Firefox', frecencyKey: 'apps:firefox', ...extra});
    const plain = scoreResult(make({}), matcher('fire'), f, NOW);
    const learned = scoreResult(make({}), matcher('fire'), f, NOW, 'apps:firefox');
    assert(learned.final > plain.final, 'a learned result gains');
    assertEquals(learned.text, plain.text);
    assertEquals(scoreResult(make({}), matcher('fire'), f, NOW, 'apps:other').final, plain.final, 'another key gains nothing');
    assertEquals(scoreResult(make({}), matcher('fire'), f, NOW, null).final, plain.final);
    assertEquals(scoreResult(make({explicitSelectionOnly: true}), matcher('fire'), f, NOW, 'apps:firefox').final, plain.final, 'a drastic action never gains');
    assertEquals(scoreResult(make({frecencyKey: undefined}), matcher('fire'), f, NOW, 'apps:firefox').final, plain.final, 'without a key nothing is learned');
    // The weakest match that is lifted: found by its content only, with a text of exactly 0.3.
    const edge = scoreResult(make({title: 'zzz', providerScore: 0.6}), matcher('fire'), new Frecency(), NOW, 'apps:firefox');
    assertEquals([edge.text, edge.bonus], [0.3, SCORING.LEARNED_MAX]);
    // Found by its content only (text 0.25): too weak a match for anything to lift it.
    const weak = scoreResult(make({title: 'zzz', providerScore: 0.5}), matcher('fire'), f, NOW, 'apps:firefox');
    assertEquals([weak.text, weak.bonus], [0.25, 0]);
});

// ---- A result found only by a keyword says so ----

const CLOCKS = {id: 'clocks', title: 'Clocks', subtitle: 'Clocks', matchFields: [
    {text: 'Clocks', weight: 1}, {text: 'world clock', weight: 0.5, kind: 'keyword'}, {text: 'time zone', weight: 0.5, kind: 'keyword'},
]};

test('keyword: a result found by one of its keywords says which', () => {
    const found = scoreResult(CLOCKS, createMatcher('zone'), null, 0);
    assertEquals(found.via, 'time zone');
    assertEquals(found.ranges, [], 'nothing of the title is highlighted');
});

test('keyword: a result found by its title says nothing', () => {
    assertEquals(scoreResult(CLOCKS, createMatcher('cloc'), null, 0).via, null);
    // Found by the title and by a keyword alike: the better match decides, here the title.
    assertEquals(scoreResult(CLOCKS, createMatcher('clocks'), null, 0).via, null);
});

test('keyword: fields that are not keywords are never given as the reason', () => {
    const plain = {id: 'a', title: 'Alpha', matchFields: ['Alpha', {text: 'beta', weight: 0.5}]};
    assertEquals(scoreResult(plain, createMatcher('beta'), null, 0).via, null);
    assertEquals(scoreForEmptyQuery(CLOCKS, null, 0).via, null);
});

test('keyword: the keyword leads the subtitle, and the rest of the row is untouched', () => {
    const shown = withKeyword(CLOCKS, 'time zone', text => `[${text}]`);
    assertEquals(shown.subtitle, '[Keyword: {word}]'.replace('{word}', 'time zone') + ' · Clocks');
    assertEquals([shown.id, shown.title, shown.matchFields], [CLOCKS.id, CLOCKS.title, CLOCKS.matchFields]);
    assertEquals(CLOCKS.subtitle, 'Clocks', 'the result of the provider is not changed');
    assertEquals(withKeyword({id: 'x', title: 'X'}, 'one', text => text).subtitle, 'Keyword: one', 'no subtitle before');
});

test('keyword: a keyword from a file is made safe to show, and an empty one changes nothing', () => {
    assertEquals(withKeyword(CLOCKS, 'a\nb\u202e  c', text => text).subtitle, 'Keyword: a b c · Clocks');
    assertEquals(withKeyword(CLOCKS, '\u202e\n', text => text), CLOCKS);
    assertEquals(withKeyword(CLOCKS, 42, text => text), CLOCKS);
    const injected = withKeyword(CLOCKS, '{word} $& %s', text => text).subtitle;
    assertEquals(injected, 'Keyword: {word} $& %s · Clocks', 'the keyword is taken as it is');
});

test('keyword: a keyword that is the title itself is not given as the reason', () => {
    const same = {id: 'a', title: 'Terminal', matchFields: [{text: 'Terminal', weight: 0.5, kind: 'keyword'}]};
    assertEquals(scoreResult(same, createMatcher('term'), null, 0).via, null);
});

test('keyword: only the start of a word of the keyword finds a result, never letters here and there', () => {
    const settings = {id: 's', title: 'Settings', matchFields: [
        {text: 'Settings', weight: 1}, {text: 'time zone', weight: 0.7, kind: 'keyword'}, {text: 'Firmware', weight: 0.7, kind: 'keyword'},
    ]};
    assertEquals(scoreResult(settings, createMatcher('fire'), null, 0), null, 'f-i-r-e spread over "time zone" is no match');
    assertEquals(scoreResult(settings, createMatcher('ime'), null, 0), null, 'the middle of a word is not its start');
    assertEquals(scoreResult(settings, createMatcher('tz'), null, 0), null, 'the initials of a keyword are not its start either');
    assertEquals(scoreResult(settings, createMatcher('zon'), null, 0).via, 'time zone', 'the start of a word of the keyword');
    assertEquals(scoreResult(settings, createMatcher('time z'), null, 0).via, 'time zone');
    // The same letters spread over a field that is not a keyword still find, as before.
    const named = {id: 'n', title: 'x', matchFields: [{text: 'time zone', weight: 1}]};
    assert(scoreResult(named, createMatcher('tz'), null, 0) !== null, 'a field that is not a keyword keeps its tolerance');
    assert(scoreResult({id: 'n', title: 'Firefox', matchFields: ['Firefox']}, createMatcher('ffx'), null, 0) !== null, 'a title keeps its tolerance');
});

test('keyword: a keyword that only repeats the name is not shown, and the others are in lower case', () => {
    const wifi = {id: 'w', title: 'Wi-Fi', subtitle: 'Settings'};
    assertEquals(withKeyword(wifi, 'Wifi', text => text), wifi);
    assertEquals(withKeyword(wifi, 'WI FI', text => text), wifi);
    assertEquals(withKeyword({id: 'e', title: 'Éditeur'}, 'editeur', text => text).subtitle, undefined);
    assertEquals(withKeyword(wifi, 'Wifi router', text => text).subtitle, 'Keyword: wifi router · Settings', 'longer than the name: shown');
    assertEquals(withKeyword(wifi, 'Wireless Network', text => text).subtitle, 'Keyword: wireless network · Settings');
});
