// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {RecentAnswers} from '../src/core/recent-answers.js';
import {assertEquals, test} from './harness.js';

test('recent answers: at most sixty are kept, the oldest going first, and one used again is kept longer', () => {
    let now = 0;
    const answers = new RecentAnswers({now: () => now});
    for (let i = 0; i < 60; i++)
        answers.set(`k${i}`, [i]);
    answers.set('k0', [0]);
    answers.set('k60', [60]);
    assertEquals(answers.size, 60);
    assertEquals(answers.get('k1'), null, 'the oldest is gone');
    assertEquals(answers.get('k0'), [0], 'written again: kept');
    assertEquals(answers.get('k60'), [60]);
    now = 5 * 60 * 1000;
    assertEquals(answers.get('k60'), [60], 'still fresh at five minutes');
    now += 1;
    assertEquals(answers.get('k60'), null, 'gone after five minutes');
    answers.clear();
    assertEquals(answers.size, 0);
});
