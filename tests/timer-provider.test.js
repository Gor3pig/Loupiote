// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';

import {TimerList} from '../src/core/timers.js';
import {TimerService} from '../src/core/timer-service.js';
import {TimerProvider} from '../src/providers/timer.js';
import {FakeScheduler} from './fakes/scheduler.js';
import {assert, assertEquals, test} from './harness.js';
import {translator} from './po.js';

// Wednesday 2 December 2026, 14:20 in Paris.
const NOW = Date.UTC(2026, 11, 2, 13, 20);
const plain = text => text.replace(/[\u00a0\u202f]/g, ' ');

async function setup(language = 'en') {
    const scheduler = new FakeScheduler(NOW);
    const service = new TimerService({list: new TimerList(), scheduler, notify() {}});
    const provider = new TimerProvider({
        service,
        clock: () => ({zone: 'Europe/Paris', locale: language === 'fr' ? 'fr-FR' : 'en-US'}),
    });
    await provider.init({gettext: translator(language)});
    const search = async query => (await provider.search(query, {cancellable: new Gio.Cancellable(), limit: 10, emit() {}})).map(r => ({...r}));
    return {scheduler, service, provider, search};
}

test('timer source: it answers only to its keyword, as a section of its own with no chip', async () => {
    const t = await setup();
    assertEquals([t.provider.id, t.provider.isCategory, t.provider.topHitEligible], ['timer', false, false]);
    assertEquals(t.provider.wants('timer 10 min'), true);
    assertEquals(t.provider.wants('timer'), true);
    assertEquals(t.provider.wants('timers.txt'), false);
    assertEquals(t.provider.wants('firefox'), false);
    assertEquals(await t.search('firefox'), []);
    assertEquals(await t.search('timer thé'), []);
});

test('timer source: a length offers to start a timer, with its end, in the language of the session', async () => {
    const en = await setup();
    const [row] = await en.search('timer 1h30 tea');
    assertEquals([row.title, row.subtitle], ['Start: tea, 1 h 30 min', 'rings at 3:50 PM']);
    assertEquals(row.activationConfirmation, 'Timer started');
    const fr = await setup('fr');
    const [rangée] = await fr.search('minuteur 10 min');
    assertEquals([plain(rangée.title), plain(rangée.subtitle)], ['Démarrer : 10 min', 'sonnera à 14:30']);
    assertEquals(rangée.activationConfirmation, 'Minuteur démarré');
});

test('timer source: a timer ending on another day says so', async () => {
    const t = await setup();
    const [row] = await t.search('timer 12 h');
    assertEquals(plain(row.subtitle), 'rings tomorrow at 2:20 AM');
});

test('timer source: Enter starts the timer, and the keyword alone then lists it with its time left', async () => {
    const t = await setup();
    // Nothing running: one line says how to start one, and Enter puts its example in the field.
    const none = await t.search('timer');
    assertEquals(none.map(row => [row.id, row.title, row.completesTo]), [['timer:none', 'No timer is running', 'timer 10 min']]);
    assert(none[0].data === undefined && none[0].activationConfirmation === undefined, 'nothing to start');
    // A number alone: the line says what is missing, starts nothing and leaves the text as it is.
    const unit = await t.search('timer 10');
    assertEquals(unit.map(row => [row.id, row.title, row.completesTo]), [['timer:unit', 'Add a unit to the number', 'timer 10']]);
    assertEquals(t.service.running().length, 0, 'nothing was started');
    assert(t.provider.wants('timer 10'), 'wanted');
    const [row] = await t.search('timer 10 min pasta');
    await t.provider.activate(row);
    assertEquals(t.service.running().map(timer => [timer.label, timer.seconds]), [['pasta', 600]]);
    const [running] = await t.search('timer');
    assertEquals([running.title, plain(running.subtitle)], ['pasta', '10 min left · 2:30 PM']);
    await t.scheduler.advance(4 * 60_000);
    const [later] = await t.search('minuteur');
    assertEquals(plain(later.subtitle), '6 min left · 2:30 PM');
    const [unnamed] = await (async () => {
        await t.provider.activate((await t.search('timer 2 h'))[0]);
        return (await t.search('timer')).filter(r => r.title === '2 h');
    })();
    assertEquals(unnamed.title, '2 h', 'a timer without a name is told by its length');
});

test('timer source: the menu of a running timer cancels it, and a row to start has no menu', async () => {
    const t = await setup();
    await t.provider.activate((await t.search('timer 5 min'))[0]);
    assertEquals(await t.provider.actions((await t.search('timer 5 min'))[0]), []);
    const [running] = await t.search('timer');
    assertEquals(running.noOpenAction, true, 'a running timer has nothing to open');
    assertEquals((await t.search('timer 5 min'))[0].noOpenAction, undefined, 'a row to start is opened as usual');
    const [action] = await t.provider.actions(running);
    assertEquals([action.id, action.label, action.confirmation], ['cancel', 'Cancel the Timer', 'Timer cancelled']);
    await t.provider.activateAction(running, action);
    assertEquals(t.service.running(), []);
    let failure = null;
    try {
        await t.provider.activateAction(running, action);
    } catch (error) {
        failure = error.message;
    }
    assert(failure?.includes('no longer there'), `a second cancel is refused: ${failure}`);
    for (const bad of [{id: 'other'}]) {
        failure = null;
        try {
            await t.provider.activateAction(running, bad);
        } catch (error) {
            failure = error.message;
        }
        assert(failure?.includes('unknown action'), 'an unknown action is refused');
    }
});

test('timer source: with ten running, no more is offered and Enter does nothing', async () => {
    const t = await setup();
    for (let i = 0; i < 10; i++)
        await t.provider.activate((await t.search(`timer ${i + 1} min`))[0]);
    const [row] = await t.search('timer 5 min');
    assertEquals([row.title, row.subtitle], ['Ten timers are already running', 'Cancel one first']);
    let failure = null;
    try {
        await t.provider.activate(row);
    } catch (error) {
        failure = error.message;
    }
    assert(failure?.includes('ten timers'), `Enter on it is refused: ${failure}`);
    assertEquals(t.service.running().length, 10);
    assertEquals((await t.search('timer')).length, 10);
});
