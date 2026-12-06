// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {helpItems, unchosenItems} from '../src/core/help-bar.js';
import {assertEquals, test} from './harness.js';

const echo = text => text;
const said = (item, canPreview = false, spacePreviews = true) => helpItems(item, {canPreview, spacePreviews, gettext: echo}).map(({label, key}) => `${label} ${key}`);

test('a file: Open, Preview when it can be previewed, and its actions', () => {
    const file = {providerId: 'files', result: {data: {folder: false}}};
    assertEquals(said(file, true), ['Open Enter', 'Preview Space', 'Actions Ctrl+K']);
    assertEquals(said(file, false), ['Open Enter', 'Actions Ctrl+K']);
});

test('before an arrow chose the file, Space types a space: the preview is Ctrl+Y', () => {
    assertEquals(said({providerId: 'files', result: {data: {folder: false}}}, true, false), ['Open Enter', 'Preview Ctrl+Y', 'Actions Ctrl+K']);
});

test('a folder opens in Files', () => {
    assertEquals(said({providerId: 'folders', result: {data: {folder: true}}}), ['Open in Files Enter', 'Actions Ctrl+K']);
});

test('an application opens, and has its actions', () => {
    assertEquals(said({providerId: 'apps', result: {}}), ['Open Enter', 'Actions Ctrl+K']);
});

test('a calculation is copied', () => {
    assertEquals(said({providerId: 'calc', result: {}}), ['Copy Result Enter', 'Actions Ctrl+K']);
});

test('a Settings panel or an action of the system only opens', () => {
    assertEquals(said({providerId: 'system', result: {}}), ['Open Enter']);
});

test('a type of file to choose is chosen with Enter', () => {
    assertEquals(said({providerId: 'files', result: {completesTo: '/pdf '}}, true), ['Choose Enter']);
});

test('nothing chosen, nothing said', () => {
    assertEquals(said(null), []);
    assertEquals(said({providerId: 'files'}), []);
});

test('the words are translated', () => {
    const items = helpItems({providerId: 'apps', result: {}}, {canPreview: false, gettext: text => `[${text}]`});
    assertEquals(items, [{label: '[Open]', key: '[Enter]'}, {label: '[Actions]', key: '[Ctrl+K]'}]);
});

test('a path typed: Tab completes it, Enter opens it, and it has the actions of a file', () => {
    assertEquals(said({providerId: 'paths', result: {tabCompletesTo: '~/Documents/', data: {folder: true}}}), ['Complete Tab', 'Open in Files Enter', 'Actions Ctrl+K']);
});

test('a quick setting: Enter toggles it', () => {
    assertEquals(said({providerId: 'system', result: {data: {kind: 'quick', setting: 'dark', on: true}}}), ['Toggle Enter']);
});

test('an emoji: Enter copies it, the arrows go through the grid', () => {
    assertEquals(said({providerId: 'emoji', result: {glyph: '❤️', data: {copy: '❤️'}}}), ['Copy Enter', 'Choose ← → ↑ ↓']);
});

test('a file found by its content has the actions of a file', () => {
    assertEquals(said({providerId: 'content', result: {data: {folder: false}}}, true), ['Open Enter', 'Preview Space', 'Actions Ctrl+K']);
});

test('a timer to start says Start, a running one has only its menu, the full one nothing', () => {
    assertEquals(said({providerId: 'timer', result: {data: {action: 'start'}}}), ['Start Enter']);
    assertEquals(said({providerId: 'timer', result: {data: {action: 'show'}}}), ['Actions Ctrl+K']);
    assertEquals(said({providerId: 'timer', result: {data: {action: 'full'}}}), []);
    assertEquals(said({providerId: 'timer', result: {}}), []);
});

test('results that must be chosen with the arrows first: the bar says so', () => {
    const away = items => unchosenItems(items, {gettext: echo}).map(({label, key}) => `${label} ${key}`);
    assertEquals(away([{result: {explicitSelectionOnly: true}}]), ['Choose ↓']);
    assertEquals(away([{result: {}}, {result: {explicitSelectionOnly: true}}]), ['Choose ↓']);
    assertEquals(away([{result: {}}]), []);
    assertEquals(away([]), []);
    assertEquals(unchosenItems([{result: {explicitSelectionOnly: true}}], {gettext: text => `[${text}]`}), [{label: '[Choose]', key: '↓'}]);
});
