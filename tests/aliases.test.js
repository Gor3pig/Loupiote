// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {MAX_ALIASES, aliasKey, findAlias, readAliases, withAlias, withoutAlias} from '../src/core/aliases.js';
import {assertEquals, test} from './harness.js';

test('an alias is one short word, compared without case or accents', () => {
    assertEquals(aliasKey('FF'), 'ff');
    assertEquals(aliasKey('  Docs '), 'docs');
    assertEquals(aliasKey('Éco'), 'eco');
    assertEquals(aliasKey('a.b-c_d+#'), 'a.b-c_d+#');
    assertEquals(aliasKey('!x'), null, 'a sign that is not allowed');
    assertEquals(aliasKey('a/b'), null);
    assertEquals(aliasKey('two words'), null);
    assertEquals(aliasKey(''), null);
    assertEquals(aliasKey('   '), null);
    assertEquals(aliasKey('x'.repeat(24)), 'x'.repeat(24));
    assertEquals(aliasKey('x'.repeat(25)), null);
    assertEquals(aliasKey(42), null);
});

test('the aliases are read from the settings, what is malformed left out', () => {
    const list = readAliases([
        ['ff', 'app', 'firefox.desktop'],
        ['Docs', 'path', '~/Documents'],
        ['FF', 'app', 'other.desktop'],
        ['bad kind', 'app', 'x'],
        ['k', 'url', 'http://x'],
        ['t', 'app', ''],
        ['t2', 'app', '   '],
        ['t3', 'app', 'x'.repeat(1025)],
        ['short', 'app'],
        ['four', 'app', 'x', 'more'],
        'text',
        null,
        [1, 'app', 'x'],
        ['n', 'app', 5],
    ]);
    assertEquals(list.map(alias => alias.key), ['ff', 'docs']);
    assertEquals(list[1], {name: 'Docs', key: 'docs', kind: 'path', target: '~/Documents'});
    assertEquals(readAliases('nothing'), []);
    assertEquals(readAliases(undefined), []);
});

test('no more than the limit is read', () => {
    const many = Array.from({length: MAX_ALIASES + 5}, (_, i) => [`a${i}`, 'app', 'x.desktop']);
    assertEquals(readAliases(many).length, 50);
    assertEquals(MAX_ALIASES, 50);
});

test('an alias is found by its whole name only', () => {
    const list = readAliases([['ff', 'app', 'firefox.desktop'], ['docs', 'path', '~/Documents']]);
    assertEquals(findAlias(list, 'FF').target, 'firefox.desktop');
    assertEquals(findAlias(list, ' docs ').kind, 'path');
    assertEquals(findAlias(list, 'd'), null);
    assertEquals(findAlias(list, 'ff x'), null);
    assertEquals(findAlias(list, ''), null);
    assertEquals(findAlias([], 'ff'), null);
});

test('adding replaces an alias of the same name, removing takes it away', () => {
    let value = withAlias([], 'ff', 'app', 'firefox.desktop');
    assertEquals(value, [['ff', 'app', 'firefox.desktop']]);
    value = withAlias(value, 'FF', 'app', 'other.desktop');
    assertEquals(value, [['FF', 'app', 'other.desktop']]);
    value = withAlias(value, 'docs', 'path', '~/Documents');
    assertEquals(value.length, 2);
    assertEquals(withoutAlias(value, 'ff'), [['docs', 'path', '~/Documents']]);
    assertEquals(withoutAlias(value, 'none').length, 2);
    assertEquals(withAlias(value, 'two words', 'app', 'x'), null);
    assertEquals(withAlias(value, 'ok', 'app', ''), null);
    const full = Array.from({length: MAX_ALIASES}, (_, i) => [`a${i}`, 'app', 'x.desktop']);
    assertEquals(withAlias(full, 'new', 'app', 'x.desktop'), null, 'a full list takes no more');
    assertEquals(withAlias(full, 'a3', 'path', '/tmp').length, MAX_ALIASES, 'but one of its aliases can change');
});
