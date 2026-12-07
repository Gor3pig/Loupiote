// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {FORMAT, MAX_FILE_BYTES, NOT_EXPORTED, SPEC, VERSION, exportSettings, parseImport} from '../src/core/settings-transfer.js';
import {assert, assertEquals, test} from './harness.js';

const SCHEMA_FILE = Gio.File.new_for_path('src/schemas/org.gnome.shell.extensions.loupiote.gschema.xml');

// The keys of the schema, with their type, default, range and choices, read from the file itself.
function schemaKeys() {
    const [, bytes] = SCHEMA_FILE.load_contents(null);
    const xml = new TextDecoder().decode(bytes);
    const keys = new Map();
    for (const match of xml.matchAll(/<key name="([^"]+)" type="([^"]+)">([\s\S]*?)<\/key>/g)) {
        const [, name, type, body] = match;
        const range = /<range min="(-?\d+)" max="(-?\d+)"/.exec(body);
        keys.set(name, {
            type,
            defaultText: /<default>([\s\S]*?)<\/default>/.exec(body)[1],
            min: range ? Number(range[1]) : null,
            max: range ? Number(range[2]) : null,
            choices: [...body.matchAll(/<choice value="([^"]*)"/g)].map(choice => choice[1]),
        });
    }
    return keys;
}

// The default of a key as the plain value the file would hold.
const defaultOf = ({type, defaultText}) => {
    const unescaped = defaultText.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
    return GLib.Variant.parse(new GLib.VariantType(type), unescaped, null, null).deepUnpack();
};

const everyDefault = () => {
    const values = {};
    for (const [name, key] of schemaKeys())
        values[name] = defaultOf(key);
    return values;
};

test('every setting of the schema either travels or says why it stays', () => {
    const keys = schemaKeys();
    assert(keys.size > 20, 'the schema was read');
    for (const name of keys.keys())
        assert(Object.hasOwn(SPEC, name) !== Object.hasOwn(NOT_EXPORTED, name), `${name}: neither exported nor kept back, or both`);
    for (const name of Object.keys(SPEC))
        assert(keys.has(name), `${name} is exported but not in the schema`);
    for (const name of Object.keys(NOT_EXPORTED))
        assert(keys.has(name), `${name} is kept back but not in the schema`);
});

test('what the file takes is what the schema takes: types, bounds, choices and defaults', () => {
    const defaults = everyDefault();
    for (const [name, key] of schemaKeys()) {
        if (!Object.hasOwn(SPEC, name))
            continue;
        const spec = SPEC[name];
        assertEquals(spec.type, key.type, `${name}: type`);
        assert(spec.check(defaults[name]), `${name}: the default must be accepted (${JSON.stringify(defaults[name])})`);
        if (key.min !== null) {
            assert(spec.check(key.min) && spec.check(key.max), `${name}: both ends of the range are accepted`);
            assert(!spec.check(key.min - 1) && !spec.check(key.max + 1), `${name}: nothing beyond the range`);
        }
        for (const choice of key.choices)
            assert(spec.check(choice), `${name}: the choice ${choice} is accepted`);
        if (key.choices.length > 0)
            assert(!spec.check('not-a-choice'), `${name}: a value that is not a choice is refused`);
    }
});

test('an export holds the settings that travel, and an import reads it back', () => {
    const defaults = everyDefault();
    const text = exportSettings(key => defaults[key]);
    const data = JSON.parse(text);
    assertEquals([data.format, data.version], [FORMAT, VERSION]);
    assertEquals(Object.keys(data.settings).sort(), Object.keys(SPEC).sort());
    assert(!('history-generation' in data.settings) && !('debug-timings' in data.settings), 'what stays, stays');
    assert(text.endsWith('}\n'), 'a file ends with a line');
    const back = parseImport(text);
    assertEquals(back.ok, true);
    assertEquals(back.values, data.settings);
});

test('an export leaves out what cannot be read or is not valid, and keeps the rest', () => {
    const text = exportSettings(key => {
        if (key === 'theme')
            throw new Error('unreadable');
        if (key === 'panel-opacity')
            return 5;
        return key === 'animations' ? false : undefined;
    });
    assertEquals(JSON.parse(text).settings, {animations: false});
});

const file = settings => JSON.stringify({format: FORMAT, version: VERSION, settings});

test('an import changes only what the file holds', () => {
    const result = parseImport(file({theme: 'dracula', 'max-results': 10, aliases: [['ff', 'app', 'firefox.desktop']]}));
    assertEquals(result, {ok: true, values: {theme: 'dracula', 'max-results': 10, aliases: [['ff', 'app', 'firefox.desktop']]}});
});

test('an import is refused whole for a file that is not ours, of another version, empty, too big or not JSON', () => {
    const reason = text => parseImport(text).reason;
    assertEquals(reason('not json'), 'json');
    assertEquals(reason(''), 'json');
    assertEquals(reason('[]'), 'format');
    assertEquals(reason('null'), 'format');
    assertEquals(reason('5'), 'format');
    assertEquals(reason(JSON.stringify({format: 'other', version: VERSION, settings: {}})), 'format');
    assertEquals(reason(JSON.stringify({format: FORMAT, version: VERSION + 1, settings: {theme: 'dracula'}})), 'version');
    assertEquals(reason(JSON.stringify({format: FORMAT, settings: {theme: 'dracula'}})), 'version');
    assertEquals(reason(JSON.stringify({format: FORMAT, version: VERSION, settings: []})), 'format');
    assertEquals(reason(JSON.stringify({format: FORMAT, version: VERSION, settings: null})), 'format');
    assertEquals(reason(JSON.stringify({format: FORMAT, version: VERSION})), 'format');
    assertEquals(reason(file({})), 'empty');
    assertEquals(reason(`${file({theme: 'dracula'})}${' '.repeat(MAX_FILE_BYTES)}`), 'size');
    assertEquals(reason(`${file({theme: 'dracula'})}${'é'.repeat(MAX_FILE_BYTES / 2 - 10)}`), 'size', 'counted in bytes, not letters');
    assertEquals(reason(null), 'size');
    assertEquals(reason(42), 'size');
    assertEquals(MAX_FILE_BYTES, 65536);
});

test('one unknown or invalid value refuses the whole import, and says which', () => {
    const refused = settings => {
        const {ok, reason, key} = parseImport(file(settings));
        return [ok, reason, key];
    };
    assertEquals(refused({theme: 'dracula', 'history-generation': 5}), [false, 'key', 'history-generation']);
    assertEquals(refused({theme: 'dracula', 'debug-timings': true}), [false, 'key', 'debug-timings']);
    assertEquals(refused({theme: 'dracula', 'welcome-shown': 1}), [false, 'key', 'welcome-shown']);
    assertEquals(refused({'indicator-icon': 'star'}), [false, 'value', 'indicator-icon']);
    assertEquals(refused({'indicator-icon': 'toString'}), [false, 'value', 'indicator-icon']);
    assertEquals(refused({theme: 'dracula', unknown: 1}), [false, 'key', 'unknown']);
    assertEquals(refused({__proto__: null, constructor: 1}), [false, 'key', 'constructor']);
    assertEquals(refused({theme: 'dracula', 'panel-opacity': 59}), [false, 'value', 'panel-opacity']);
    assertEquals(refused({'panel-opacity': 101}), [false, 'value', 'panel-opacity']);
    assertEquals(refused({'panel-opacity': 80.5}), [false, 'value', 'panel-opacity']);
    assertEquals(refused({'panel-opacity': '80'}), [false, 'value', 'panel-opacity']);
    assertEquals(refused({'max-results': 2}), [false, 'value', 'max-results']);
    assertEquals(refused({'max-results': 31}), [false, 'value', 'max-results']);
    assertEquals(refused({theme: 'not-a-theme'}), [false, 'value', 'theme']);
    assertEquals(refused({theme: 5}), [false, 'value', 'theme']);
    assertEquals(refused({animations: 'yes'}), [false, 'value', 'animations']);
    assertEquals(refused({animations: 1}), [false, 'value', 'animations']);
    assertEquals(refused({backdrop: 'dark'}), [false, 'value', 'backdrop']);
    assertEquals(refused({'blur-strength': 'huge'}), [false, 'value', 'blur-strength']);
    assertEquals(refused({'open-click': 'triple'}), [false, 'value', 'open-click']);
    assertEquals(refused({terminal: 'a b'}), [false, 'value', 'terminal']);
    assertEquals(refused({terminal: '$(x)'}), [false, 'value', 'terminal']);
    assertEquals(refused({terminal: 'x'.repeat(81)}), [false, 'value', 'terminal']);
});

test('lists are checked item by item', () => {
    const refused = settings => parseImport(file(settings)).key ?? null;
    assertEquals(refused({'providers-enabled': ['apps', 'files']}), null);
    assertEquals(refused({'providers-enabled': ['apps', 'web']}), 'providers-enabled');
    assertEquals(refused({'providers-enabled': ['apps', 'apps']}), 'providers-enabled');
    assertEquals(refused({'providers-enabled': 'apps'}), 'providers-enabled');
    assertEquals(refused({'providers-enabled': [1]}), 'providers-enabled');
    assertEquals(refused({'providers-enabled': []}), null);
    assertEquals(refused({'excluded-folders': ['~/a', 'node_modules']}), null);
    assertEquals(refused({'excluded-folders': ['a\nb']}), 'excluded-folders');
    assertEquals(refused({'excluded-folders': ['x'.repeat(513)]}), 'excluded-folders');
    assertEquals(refused({'excluded-folders': Array.from({length: 101}, (_, i) => `f${i}`)}), 'excluded-folders');
    assertEquals(refused({'excluded-types': ['tmp', '.log']}), null);
    assertEquals(refused({'excluded-types': ['x'.repeat(41)]}), 'excluded-types');
    assertEquals(refused({'excluded-types': [5]}), 'excluded-types');
    assertEquals(refused({'excluded-types': [['tmp']]}), 'excluded-types', 'a list in a list is no string');
    assertEquals(refused({'toggle-shortcut': ['<Control><Alt>space']}), null);
    assertEquals(refused({'toggle-shortcut': []}), null);
    assertEquals(refused({'toggle-shortcut': ['<Super>l', '<Control>k']}), null);
    assertEquals(refused({'toggle-shortcut': ['rm -rf /']}), 'toggle-shortcut');
    assertEquals(refused({'toggle-shortcut': ['<Control><Alt>space\u0000']}), 'toggle-shortcut');
    assertEquals(refused({'toggle-shortcut': ['a', 'b', 'c', 'd', 'e']}), 'toggle-shortcut');
});

test('the aliases of a file must all be good ones', () => {
    const refused = value => parseImport(file({aliases: value})).key ?? null;
    assertEquals(refused([['ff', 'app', 'firefox.desktop'], ['docs', 'path', '~/Documents']]), null);
    assertEquals(refused([]), null);
    assertEquals(refused([['two words', 'app', 'x']]), 'aliases');
    assertEquals(refused([['ff', 'url', 'x']]), 'aliases');
    assertEquals(refused([['ff', 'app', '']]), 'aliases');
    assertEquals(refused([['ff', 'app', 'a'], ['FF', 'app', 'b']]), 'aliases', 'the same name twice');
    assertEquals(refused([['ff', 'app']]), 'aliases');
    assertEquals(refused('ff'), 'aliases');
    assertEquals(refused(Array.from({length: 51}, (_, i) => [`a${i}`, 'app', 'x'])), 'aliases', 'more than the list takes');
});

test('the thumbnails of images and PDF files are off by default', () => {
    const [, bytes] = SCHEMA_FILE.load_contents(null);
    const xml = new TextDecoder().decode(bytes);
    const key = xml.match(/<key name="show-thumbnails" type="b">\s*<default>(\w+)<\/default>/);
    assertEquals(key?.[1], 'false');
});
