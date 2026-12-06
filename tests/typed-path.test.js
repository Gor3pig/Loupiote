// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {completionOf, ghostSuffix, isTypedPath, matchEntries, parseTypedPath} from '../src/core/typed-path.js';
import {assertEquals, test} from './harness.js';

const HOME = '/home/me';

test('a path starts with "~/" or has a second "/": "/pdf" stays a type of file', () => {
    assertEquals(parseTypedPath('~/Doc', HOME), {dir: '/home/me/', prefix: 'Doc', typedDir: '~/'});
    assertEquals(parseTypedPath('~', HOME), {dir: '/home/me/', prefix: '', typedDir: '~/'});
    assertEquals(parseTypedPath('~/Documents/Fac', HOME), {dir: '/home/me/Documents/', prefix: 'Fac', typedDir: '~/Documents/'});
    assertEquals(parseTypedPath('/etc/ho', HOME), {dir: '/etc/', prefix: 'ho', typedDir: '/etc/'});
    assertEquals(parseTypedPath('  /usr//share/', HOME), {dir: '/usr/share/', prefix: '', typedDir: '/usr//share/'});
    for (const ordinary of ['/pdf', '/pdf facture', '/', 'notes', '~notes', 'a/b', '', '~ /x', '/doc', '/pd', '/images', '/ usr', '/usr bin'])
        assertEquals(parseTypedPath(ordinary, HOME), null, ordinary);
    assertEquals(isTypedPath('/etc/hosts'), true);
    assertEquals(isTypedPath('/pdf'), false);
});

test('"/" and one word that is no type of file is the folders of the root: "/usr" offers /usr', () => {
    assertEquals(parseTypedPath('/usr', HOME), {dir: '/', prefix: 'usr', typedDir: '/'});
    assertEquals(parseTypedPath('/etc', HOME), {dir: '/', prefix: 'etc', typedDir: '/'});
    assertEquals(parseTypedPath('/e', HOME), {dir: '/', prefix: 'e', typedDir: '/'});
    assertEquals(isTypedPath('/usr'), true);
    assertEquals(isTypedPath('/d'), false, 'the beginning of "documents": a type');
    // Tab turns it into the folder with its bar, to go on typing.
    assertEquals(completionOf('/', {name: 'usr', folder: true}), '/usr/');
});

test('only a sensible text is a path', () => {
    assertEquals(parseTypedPath(`/a/${'b'.repeat(5000)}`, HOME), null, 'too long');
    assertEquals(parseTypedPath('/a/b\0c', HOME), null);
    assertEquals(parseTypedPath('/a/b\nc', HOME), null);
    assertEquals(parseTypedPath(null, HOME), null);
    assertEquals(parseTypedPath('~/a', 'home'), null, 'a home that is not a full path');
    assertEquals(parseTypedPath('~/a', '/home/me/').dir, '/home/me/', 'the home folder\'s own "/" is not doubled');
});

const ENTRIES = [
    {name: 'docs', folder: false}, {name: 'Documents', folder: true}, {name: 'Docker', folder: true},
    {name: 'Doc.txt', folder: false}, {name: '.docrc', folder: false, hidden: true}, {name: 'Musique', folder: true},
];
const names = list => list.map(entry => entry.name);

test('the entries that begin as typed: exact case first, then folders, then by name', () => {
    assertEquals(names(matchEntries(ENTRIES, 'Doc', 10)), ['Docker', 'Documents', 'Doc.txt', 'docs']);
    assertEquals(names(matchEntries(ENTRIES, 'doc', 10)), ['docs', 'Docker', 'Documents', 'Doc.txt']);
    assertEquals(names(matchEntries(ENTRIES, 'Doc', 2)), ['Docker', 'Documents']);
    assertEquals(names(matchEntries(ENTRIES, '', 10)), ['Docker', 'Documents', 'Musique', 'Doc.txt', 'docs']);
});

test('hidden entries only when the name begins with a dot', () => {
    assertEquals(names(matchEntries(ENTRIES, '.d', 10)), ['.docrc']);
    assertEquals(names(matchEntries([{name: '.git', folder: true}], '', 10)), [], 'a dot-name is hidden even when not marked so');
    assertEquals(names(matchEntries([{name: 'x', folder: true, hidden: true}], '', 10)), []);
    assertEquals(matchEntries(null, '', 10), []);
    assertEquals(names(matchEntries([null, {name: ''}, {name: 5}, {name: 'ok', folder: false}], '', 10)), ['ok']);
});

test('Tab completes with the folder as typed, and "/" after a folder', () => {
    assertEquals(completionOf('~/', {name: 'Documents', folder: true}), '~/Documents/');
    assertEquals(completionOf('/etc/', {name: 'hosts', folder: false}), '/etc/hosts');
});

test('the grey rest is what Tab adds, whatever the case typed', () => {
    assertEquals(ghostSuffix('~/Doc', '~/Documents/'), 'uments/');
    assertEquals(ghostSuffix('~/doc', '~/Documents/'), 'uments/');
    assertEquals(ghostSuffix('~/Documents/', '~/Documents/'), '');
    assertEquals(ghostSuffix('~/Mus', '~/Documents/'), '', 'not a continuation');
    assertEquals(ghostSuffix('~/Doc', undefined), '');
});
