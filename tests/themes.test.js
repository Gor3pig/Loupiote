// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';

import {
    CONTRAST_RULES, DEFAULT_THEME, GNOME_ACCENTS, ON_ACCENT_DARK, SELECTION_TINT, THEMES,
    contrastFailures, contrastRatio, gnomeAccent, gnomeColors, luminance, mixHex, onAccentColor,
    parseHex, selectedColor, themeById,
} from '../src/core/themes.js';
import {assert, assertEquals, test} from './harness.js';

const ROLES = ['background', 'surface', 'text', 'muted', 'accent', 'match', 'border', 'menu'];

function describe(failures) {
    return failures.map(f => `${f.fg} on ${f.bg}: ${f.ratio.toFixed(2)} < ${f.min}`).join(', ');
}

test('the twelve themes, in the order of the preferences, each id once', () => {
    assertEquals(THEMES.map(t => t.id), [
        'gruvbox-dark', 'gruvbox-light', 'dracula', 'nord-dark', 'nord-light', 'catppuccin-mocha',
        'catppuccin-latte', 'tokyonight-night', 'tokyonight-day', 'solarized-dark', 'solarized-light', 'onedark',
    ]);
    assertEquals(DEFAULT_THEME, 'gnome');
    assertEquals(themeById(DEFAULT_THEME), null, 'GNOME is not a fixed palette: it follows GNOME (gnomeColors)');
});

test('every theme fills every role with a colour', () => {
    for (const t of THEMES) {
        assertEquals(Object.keys(t.colors).sort(), [...ROLES].sort(), t.id);
        for (const role of ROLES)
            assert(/^#[0-9a-f]{6}$/.test(t.colors[role]), `${t.id} ${role}: ${t.colors[role]}`);
    }
});

test('a theme knows whether it is dark, and its variant agrees', () => {
    assertEquals(THEMES.filter(t => t.dark).map(t => t.id), [
        'gruvbox-dark', 'dracula', 'nord-dark', 'catppuccin-mocha', 'tokyonight-night', 'solarized-dark', 'onedark',
    ]);
    for (const t of THEMES.filter(x => x.variant !== null))
        assertEquals(t.variant, t.dark ? 'dark' : 'light', t.id);
});

test('every theme reads well wherever its text is drawn', () => {
    for (const t of THEMES) {
        const failures = contrastFailures(t.colors);
        assertEquals(failures.length, 0, `${t.id}: ${describe(failures)}`);
    }
});

test('the GNOME theme reads well with each of the nine accents, light and dark', () => {
    for (const dark of [true, false]) {
        for (const name of Object.keys(GNOME_ACCENTS)) {
            const failures = contrastFailures(gnomeColors(dark, name));
            assertEquals(failures.length, 0, `${dark ? 'dark' : 'light'} ${name}: ${describe(failures)}`);
        }
    }
});

test('a GNOME accent is darkened only as far as white text on it needs', () => {
    // Purple already carries white text: it is kept as GNOME draws it.
    assertEquals(gnomeColors(true, 'purple').accent, GNOME_ACCENTS.purple);
    // Blue does not: it becomes the darkest it needs to be, and no darker.
    const blue = gnomeColors(false, 'blue').accent;
    assert(contrastRatio('#ffffff', blue) >= 4.5, blue);
    const step = Array.from({length: 101}, (_, k) => k).find(k => mixHex(GNOME_ACCENTS.blue, '#000000', k / 100) === blue);
    assert(step > 0, `blue was not darkened by whole steps: ${blue}`);
    assert(contrastRatio('#ffffff', mixHex(GNOME_ACCENTS.blue, '#000000', (step - 1) / 100)) < 4.5, 'one step less dark would have done');
});

test('the matching letters of the GNOME theme: a light accent on dark, the dark one on light', () => {
    assertEquals(gnomeColors(true, 'blue').match, mixHex(GNOME_ACCENTS.blue, '#ffffff', 0.45));
    assertEquals(gnomeColors(false, 'blue').match, gnomeColors(false, 'blue').accent);
});

test('on the dark GNOME style the chosen row is tinted with the lightened accent, to show', () => {
    const dark = gnomeColors(true, 'blue');
    assertEquals(dark.selection, mixHex(GNOME_ACCENTS.blue, '#ffffff', 0.45));
    assertEquals(selectedColor(dark), mixHex(dark.background, dark.selection, SELECTION_TINT));
    assertEquals(gnomeColors(false, 'blue').selection, gnomeColors(false, 'blue').accent, 'on light, the accent itself');
    assert(contrastRatio(selectedColor(dark), dark.background) > contrastRatio(mixHex(dark.background, dark.accent, SELECTION_TINT), dark.background),
        'the lightened tint stands out more than the dark accent would');
});

test('an unknown accent name gives GNOME\'s blue, inherited names included', () => {
    for (const name of ['', 'Blue', 'magenta', 'toString', '__proto__', 'constructor', undefined, null, 5])
        assertEquals(gnomeAccent(name), GNOME_ACCENTS.blue, String(name));
    assertEquals(gnomeAccent('teal'), '#2190a4');
});

test('the checker does catch colours that do not stand out', () => {
    const bad = {...THEMES[0].colors, muted: THEMES[0].colors.background};
    assertEquals(contrastFailures(bad).map(f => `${f.fg}/${f.bg}`), ['muted/background', 'muted/menu', 'muted/selected']);
    const faintMatch = {...THEMES[0].colors, match: mixHex(THEMES[0].colors.background, '#ffffff', 0.05)};
    assert(contrastFailures(faintMatch).some(f => f.fg === 'match'), 'a faint match is caught');
    assertEquals(CONTRAST_RULES.filter(r => r.min === 3).map(r => `${r.fg}/${r.bg}`),
        ['muted/selected', 'match/background', 'match/selected'], 'only bold text and the chosen row use 3:1');
});

test('contrast and luminance follow the WCAG formula', () => {
    assertEquals(luminance('#ffffff'), 1);
    assertEquals(luminance('#000000'), 0);
    assertEquals(contrastRatio('#000000', '#ffffff'), 21);
    assertEquals(contrastRatio('#ffffff', '#000000'), 21, 'the order does not matter');
    assertEquals(contrastRatio('#3584e4', '#3584e4'), 1);
    // A published reference pair: #767676 on white is the lightest grey that passes 4.5:1.
    assert(Math.abs(contrastRatio('#767676', '#ffffff') - 4.54) < 0.01, String(contrastRatio('#767676', '#ffffff')));
});

test('the chosen row is the accent over the background, at the selection tint', () => {
    const colors = {background: '#000000', accent: '#ffffff'};
    assertEquals(SELECTION_TINT, 0.18);
    assertEquals(selectedColor(colors), '#2e2e2e');
});

test('the text on the accent is white, or near-black on a light accent', () => {
    assertEquals(onAccentColor('#1a5fb4'), '#ffffff');
    assertEquals(onAccentColor('#fabd2f'), ON_ACCENT_DARK);
});

test('colours are mixed channel by channel', () => {
    assertEquals(mixHex('#000000', '#ffffff', 0), '#000000');
    assertEquals(mixHex('#000000', '#ffffff', 1), '#ffffff');
    assertEquals(mixHex('#000000', '#ff8000', 0.5), '#804000');
});

test('only "#rrggbb" is a colour', () => {
    assertEquals(parseHex('#3584E4'), [0x35, 0x84, 0xe4]);
    for (const odd of ['3584e4', '#fff', '#3584e4ff', '#gggggg', '', null, undefined, 5, 'rgba(0,0,0,1)']) {
        let threw = false;
        try {
            parseHex(odd);
        } catch {
            threw = true;
        }
        assert(threw, `accepted ${String(odd)}`);
    }
});

test('the themes cannot be changed by whoever reads them', () => {
    assert(Object.isFrozen(THEMES) && Object.isFrozen(THEMES[0]) && Object.isFrozen(THEMES[0].colors), 'frozen');
    assert(Object.isFrozen(GNOME_ACCENTS) && Object.isFrozen(CONTRAST_RULES), 'frozen');
});

test('the theme setting offers exactly GNOME and the twelve themes, GNOME by default', () => {
    const file = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent()
        .get_child('src').get_child('schemas').get_child('org.gnome.shell.extensions.loupiote.gschema.xml');
    const xml = new TextDecoder().decode(file.load_contents(null)[1]);
    const key = xml.match(/<key name="theme" type="s">([\s\S]*?)<\/key>/);
    assert(key, 'no theme key in the schema');
    assertEquals([...key[1].matchAll(/<choice value="([^"]+)"\/>/g)].map(m => m[1]), [DEFAULT_THEME, ...THEMES.map(t => t.id)]);
    assertEquals(key[1].match(/<default>"([^"]+)"<\/default>/)[1], DEFAULT_THEME);
});
