// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import GLib from 'gi://GLib';

import {GLibScheduler} from '../src/shell/scheduler.js';
import {assertEquals, test} from './harness.js';

const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    resolve();
    return GLib.SOURCE_REMOVE;
}));

// What a scheduler runs: a frame, a timeout and a sleep, counted once each.
function schedule(scheduler) {
    const ran = [];
    scheduler.nextFrame(() => ran.push('frame'));
    scheduler.timeout(5).promise.then(() => ran.push('timeout'));
    scheduler.sleep(5).then(() => ran.push('sleep'));
    return ran;
}

test('the scheduler runs frames, timeouts and sleeps', async () => {
    const scheduler = new GLibScheduler();
    const ran = schedule(scheduler);
    await wait(60);
    assertEquals(ran.sort(), ['frame', 'sleep', 'timeout']);
    scheduler.destroy();
});

test('destroyed, the scheduler removes what was waiting', async () => {
    const scheduler = new GLibScheduler();
    const ran = schedule(scheduler);
    scheduler.destroy();
    await wait(60);
    assertEquals(ran, []);
});

test('destroyed, the scheduler starts nothing more (a save asked after the extension is off)', async () => {
    const scheduler = new GLibScheduler();
    scheduler.destroy();
    const ran = schedule(scheduler);
    await wait(60);
    assertEquals(ran, []);
});
