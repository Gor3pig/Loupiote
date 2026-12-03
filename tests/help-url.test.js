// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {helpUrl} from '../src/core/help-url.js';
import {assertEquals, test} from './harness.js';

const BASE = 'https://github.com/Gor3pig/Loupiote/blob/main/docs/help';

test('help: a French desktop opens the French guide', () => {
    assertEquals(helpUrl(['fr_FR.UTF-8', 'fr_FR', 'fr', 'C']), `${BASE}/fr/README.md`);
    assertEquals(helpUrl(['fr', 'en']), `${BASE}/fr/README.md`);
    assertEquals(helpUrl(['fr_BE@euro']), `${BASE}/fr/README.md`);
});

test('help: English comes first when the user prefers it, and a language without a guide falls back to English', () => {
    assertEquals(helpUrl(['en_US', 'en', 'fr', 'C']), `${BASE}/en/README.md`);
    assertEquals(helpUrl(['de_DE.UTF-8', 'de', 'C']), `${BASE}/en/README.md`);
    assertEquals(helpUrl(['de', 'fr']), `${BASE}/fr/README.md`, 'the first language that has a guide');
    assertEquals(helpUrl(['C']), `${BASE}/en/README.md`);
});

test('help: nothing useful gives the English guide', () => {
    for (const bad of [[], null, undefined, 'fr', [42, null], ['']])
        assertEquals(helpUrl(bad), `${BASE}/en/README.md`, JSON.stringify(bad));
});
