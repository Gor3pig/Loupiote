// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';

import {DEFAULT_INDICATOR_ICON, INDICATOR_ICONS, indicatorIconId} from '../src/core/indicator-icon.js';
import {assert, assertEquals, test} from './harness.js';

const root = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent();

test('indicator icon: the three choices, the magnifier of GNOME first', () => {
    assertEquals(Object.keys(INDICATOR_ICONS), ['search', 'zoom', 'loupiote']);
    assertEquals(DEFAULT_INDICATOR_ICON, 'search');
    assertEquals(INDICATOR_ICONS.search.name, 'system-search-symbolic');
    assertEquals(INDICATOR_ICONS.zoom.name, 'zoom-in-symbolic');
    // The one of Loupiote is the symbolic one, which takes the colour of the bar.
    assertEquals(INDICATOR_ICONS.loupiote.file, 'loupiote-symbolic.svg');
});

test('indicator icon: an unknown or odd value is the usual magnifier', () => {
    for (const value of ['search', 'zoom', 'loupiote'])
        assertEquals(indicatorIconId(value), value);
    for (const value of ['', 'Search', 'toString', '__proto__', 'constructor', null, undefined, 3, {}, ['zoom']])
        assertEquals(indicatorIconId(value), 'search', String(value));
});

test('indicator icon: each choice is a theme name or a file, never both, and the file is in the repository', () => {
    for (const [id, icon] of Object.entries(INDICATOR_ICONS)) {
        assert((icon.name === undefined) !== (icon.file === undefined), `${id}: a name or a file`);
        if (icon.file)
            assert(root.get_child('data').get_child('icons').get_child(icon.file).query_exists(null), `${id}: ${icon.file} is missing`);
    }
});

test('indicator icon: the schema offers exactly these choices, with the usual one by default', () => {
    const xml = new TextDecoder().decode(root.get_child('src').get_child('schemas').get_child('org.gnome.shell.extensions.loupiote.gschema.xml').load_contents(null)[1]);
    const key = xml.match(/<key name="indicator-icon" type="s">([\s\S]*?)<\/key>/)?.[1] ?? '';
    const choices = [...key.matchAll(/<choice value="([^"]+)"/g)].map(match => match[1]);
    assertEquals(choices, Object.keys(INDICATOR_ICONS));
    assertEquals(key.match(/<default>'([^']+)'<\/default>/)?.[1], DEFAULT_INDICATOR_ICON);
});
