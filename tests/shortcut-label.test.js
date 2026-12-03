// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {shortcutLabel} from '../src/core/shortcut-label.js';
import {assertEquals, test} from './harness.js';

const echo = text => text;
const french = text => ({Space: 'Espace', Enter: 'Entrée'})[text] ?? text;

test('a shortcut is written as people read it', () => {
    assertEquals(shortcutLabel('<Control><Alt>space', echo), 'Ctrl+Alt+Space');
    assertEquals(shortcutLabel('<Super>l', echo), 'Super+L');
    assertEquals(shortcutLabel('<Primary><Shift>F2', echo), 'Ctrl+Shift+F2');
    assertEquals(shortcutLabel('F12', echo), 'F12');
    assertEquals(shortcutLabel('<Alt>Page_Up', echo), 'Alt+Page Up');
});

test('the names of keys are translated', () => {
    assertEquals(shortcutLabel('<Control><Alt>space', french), 'Ctrl+Alt+Espace');
    assertEquals(shortcutLabel('<Control>Return', french), 'Ctrl+Entrée');
});

test('the same modifier written twice is shown once', () => {
    assertEquals(shortcutLabel('<Control><Primary>k', echo), 'Ctrl+K');
});

test('no shortcut, or one that cannot be read, gives nothing to show', () => {
    for (const odd of ['', undefined, null, 5, '<Control>', '<Nope>a', 'a b', '<Control><Alt>', 'x'.repeat(101)])
        assertEquals(shortcutLabel(odd, echo), '', String(odd));
});
