// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {MAX_TIMERS, TimerList, formatLength} from '../src/core/timers.js';
import {TimerService} from '../src/core/timer-service.js';
import {FakeScheduler} from './fakes/scheduler.js';
import {assert, assertEquals, test} from './harness.js';

const NOW = 1_700_000_000_000;

test('timers: a timer is added with its end, in the order they end, up to ten', () => {
    const list = new TimerList();
    const long = list.add({label: 'long', seconds: 600}, NOW);
    const short = list.add({label: 'short', seconds: 60}, NOW);
    assertEquals(list.running().map(timer => timer.label), ['short', 'long']);
    assertEquals(short.endsAt, NOW + 60_000);
    assertEquals(list.nextEnd, NOW + 60_000);
    assert(long.id !== short.id, 'two ids');
    for (let i = 2; i < MAX_TIMERS; i++)
        assert(list.add({label: '', seconds: 5}, NOW) !== null, `timer ${i}`);
    assertEquals([list.size, list.full], [10, true]);
    assertEquals(list.add({label: '', seconds: 5}, NOW), null, 'the eleventh is refused');
});

test('timers: a length or a time that is not one is refused, and a name is cleaned and kept to 40 characters', () => {
    const list = new TimerList();
    for (const seconds of [0, -1, 1.5, 86401, NaN, '60', null])
        assertEquals(list.add({label: '', seconds}, NOW), null, String(seconds));
    assertEquals(list.add({label: '', seconds: 60}, NaN), null);
    assertEquals(list.add({label: 'a\u0007b'.padEnd(80, 'x'), seconds: 60}, NOW).label, `ab${'x'.repeat(38)}`);
    assertEquals(list.add({label: undefined, seconds: 60}, NOW).label, '');
    assert(list.add({label: '', seconds: 86400}, NOW) !== null && list.add({label: '', seconds: 1}, NOW) !== null, 'one second and 24 hours are fine');
});

test('timers: those that ended are taken once, and only those', () => {
    const list = new TimerList();
    list.add({label: 'a', seconds: 10}, NOW);
    list.add({label: 'b', seconds: 20}, NOW);
    list.add({label: 'c', seconds: 30}, NOW);
    list.markSaved();
    assertEquals(list.takeDue(NOW + 9_999), []);
    assertEquals(list.dirty, false, 'nothing taken, nothing to save');
    assertEquals(list.takeDue(NOW + 20_000).map(timer => timer.label), ['a', 'b']);
    assertEquals(list.takeDue(NOW + 20_000), [], 'not twice');
    assertEquals(list.running().map(timer => timer.label), ['c']);
});

test('timers: a timer is cancelled by its id', () => {
    const list = new TimerList();
    const timer = list.add({label: 'a', seconds: 10}, NOW);
    assertEquals(list.cancel('nothing'), false);
    assertEquals(list.cancel(timer.id), true);
    assertEquals([list.size, list.nextEnd], [0, null]);
});

test('timers: what is written can be read back; what is malformed or odd is ignored', () => {
    const list = new TimerList();
    list.add({label: 'tea', seconds: 300}, NOW);
    const copy = TimerList.from(JSON.parse(JSON.stringify(list.serialize())));
    assertEquals(copy.running(), list.running());
    assertEquals(copy.dirty, false);
    const good = {id: 'x', label: 'ok', seconds: 60, startedAt: NOW, endsAt: NOW + 60_000};
    for (const bad of [
        {}, null, 'x', {timers: 'x'}, {timers: [null, 3, 'x']},
        {timers: [{...good, id: ''}]}, {timers: [{...good, id: 3}]}, {timers: [{...good, id: 'x'.repeat(41)}]},
        {timers: [{...good, label: 3}]}, {timers: [{...good, label: 'x'.repeat(41)}]}, {timers: [{...good, label: 'a\u0007'}]},
        {timers: [{...good, seconds: 0}]}, {timers: [{...good, seconds: 86401, endsAt: NOW + 86401_000}]}, {timers: [{...good, seconds: 1.5}]},
        {timers: [{...good, startedAt: 'x'}]}, {timers: [{...good, endsAt: Infinity}]}, {timers: [{...good, endsAt: NOW + 5}]},
    ])
        assertEquals(TimerList.from(bad).size, 0, JSON.stringify(bad));
    assertEquals(TimerList.from({timers: [good, {...good}]}).size, 1, 'the same id twice');
    // The edges that are fine.
    assertEquals(TimerList.from({timers: [{...good, id: 'x'.repeat(40), label: 'y'.repeat(40)}]}).size, 1, 'an id and a label of 40');
    assertEquals(TimerList.from({timers: [{...good, seconds: 1, endsAt: NOW + 1000}]}).size, 1, 'one second');
    assertEquals(TimerList.from({timers: [{...good, seconds: 86400, endsAt: NOW + 86_400_000}]}).size, 1, 'twenty-four hours');
    for (const bad of [{seconds: 0, endsAt: NOW}, {seconds: 1.5, endsAt: NOW + 1500}, {startedAt: 'x'}, {endsAt: 'x'}])
        assertEquals(TimerList.from({timers: [{...good, ...bad}]}).size, 0, JSON.stringify(bad));
    const unordered = TimerList.from({timers: [
        {...good, id: 'middle', seconds: 120, endsAt: NOW + 120_000}, {...good, id: 'last', seconds: 180, endsAt: NOW + 180_000}, {...good, id: 'first'},
    ]});
    assertEquals(unordered.running().map(timer => timer.id), ['first', 'middle', 'last'], 'the one that ends first comes first');
    const many = Array.from({length: 15}, (_, i) => ({...good, id: `t${i}`}));
    assertEquals(TimerList.from({timers: many}).size, 10, 'never more than ten');
});

test('timers: clearing forgets everything and says something changed', () => {
    const list = new TimerList();
    list.add({label: '', seconds: 5}, NOW);
    list.markSaved();
    list.clear();
    assertEquals([list.size, list.dirty], [0, true]);
    const empty = new TimerList();
    empty.clear();
    assertEquals(empty.dirty, false);
});

function service({list = new TimerList(), log = null} = {}) {
    const scheduler = new FakeScheduler();
    const said = [];
    const saved = {count: 0};
    const timers = new TimerService({
        list, scheduler, log,
        notify: (timer, info) => said.push(`${timer.label || timer.seconds}${info.late ? ' late' : ''}`),
        onChange: () => saved.count++,
    });
    return {list, scheduler, said, saved, timers};
}

test('timer service: a timer rings once, at its end, and is gone', async () => {
    const t = service();
    t.timers.start();
    t.timers.startTimer('tea', 90);
    await t.scheduler.advance(89_000);
    assertEquals(t.said, []);
    await t.scheduler.advance(2_000);
    assertEquals(t.said, ['tea']);
    await t.scheduler.advance(120_000);
    assertEquals(t.said, ['tea'], 'not twice');
    assertEquals(t.timers.running(), []);
    assertEquals(t.scheduler.pendingTimers, 0, 'nothing is waited for once none runs');
});

test('timer service: a short timer rings when it ends, not at the next look at the clock', async () => {
    const t = service();
    t.timers.start();
    t.timers.startTimer('quick', 5);
    await t.scheduler.advance(6_000);
    assertEquals(t.said, ['quick']);
});

test('timer service: several timers ring each at its own time, and a cancelled one never rings', async () => {
    const t = service();
    t.timers.start();
    const a = t.timers.startTimer('a', 60);
    t.timers.startTimer('b', 120);
    t.timers.startTimer('c', 180);
    assertEquals(t.timers.cancel(a.id), true);
    assertEquals(t.timers.cancel(a.id), false);
    await t.scheduler.advance(121_000);
    assertEquals(t.said, ['b']);
    await t.scheduler.advance(60_000);
    assertEquals(t.said, ['b', 'c']);
});

test('timer service: it looks at the clock every 30 seconds, so a long wait is noticed even if the clock jumped', async () => {
    const t = service();
    t.timers.start();
    t.timers.startTimer('long', 3600);
    await t.scheduler.advance(30_000);
    assertEquals(t.scheduler.pendingTimers, 1, 'it keeps watching');
    await t.scheduler.advance(3_600_000);
    assertEquals(t.said, ['long']);
});

test('timer service: a timer that ended while the extension was off is said once, as late, at the start', async () => {
    const list = new TimerList();
    const scheduler = new FakeScheduler();
    list.add({label: 'old', seconds: 60}, scheduler.now() - 600_000);
    list.add({label: 'still', seconds: 3600}, scheduler.now());
    const said = [];
    const timers = new TimerService({list, scheduler, notify: (timer, info) => said.push(`${timer.label}${info.late ? ' late' : ''}`)});
    timers.start();
    assertEquals(said, ['old late']);
    timers.destroy();
    const again = new TimerService({list, scheduler, notify: timer => said.push(timer.label)});
    again.start();
    assertEquals(said, ['old late'], 'not said again after another start');
    await scheduler.advance(3_601_000);
    assertEquals(said, ['old late', 'still']);
});

test('timer service: ten at most, and every change is saved before anything is said', async () => {
    const t = service();
    t.timers.start();
    for (let i = 0; i < 10; i++)
        assert(t.timers.startTimer(`t${i}`, 60) !== null, `timer ${i}`);
    assertEquals([t.timers.full, t.timers.startTimer('one more', 60)], [true, null]);
    assertEquals(t.saved.count, 10);
    t.timers.clear();
    assertEquals([t.timers.running().length, t.saved.count], [0, 11]);
    const order = [];
    const list = new TimerList();
    const scheduler = new FakeScheduler();
    list.add({label: 'x', seconds: 1}, scheduler.now() - 5000);
    new TimerService({list, scheduler, onChange: () => order.push('saved'), notify: () => order.push('said')}).start();
    assertEquals(order, ['saved', 'said']);
});

test('timer service: a notification that fails is logged and does not stop the others, nor the watch', async () => {
    const lines = [];
    const log = {guard(label, fn, fallback) {
        try {
            return fn();
        } catch (error) {
            lines.push(`${label}: ${error.message}`);
            return fallback;
        }
    }};
    const list = new TimerList();
    const scheduler = new FakeScheduler();
    list.add({label: 'a', seconds: 1}, scheduler.now() - 5000);
    list.add({label: 'b', seconds: 1}, scheduler.now() - 4000);
    const said = [];
    const timers = new TimerService({list, scheduler, log, notify: timer => {
        if (timer.label === 'a')
            throw new Error('no tray');
        said.push(timer.label);
    }});
    timers.start();
    assertEquals(said, ['b']);
    assert(lines[0].includes('no tray'), 'logged');
});

test('timer service: once destroyed, nothing rings and nothing is waited for', async () => {
    const t = service();
    t.timers.start();
    t.timers.startTimer('a', 60);
    t.timers.destroy();
    assertEquals(t.scheduler.pendingTimers, 0);
    await t.scheduler.advance(120_000);
    assertEquals(t.said, []);
    assertEquals(t.timers.running().length, 1, 'the timer is kept, for the next start');
});

test('timers: a length is told as people say it, without the zeros at the end', () => {
    const said = (seconds, locale = 'en-US') => formatLength(seconds, locale);
    assertEquals([said(1), said(45), said(59)], ['1 s', '45 s', '59 s']);
    assertEquals([said(60), said(600), said(630), said(3599)], ['1 min', '10 min', '10 min 30 s', '59 min 59 s']);
    assertEquals([said(3600), said(5400), said(7200), said(5430), said(3601)], ['1 h', '1 h 30 min', '2 h', '1 h 30 min 30 s', '1 h 00 min 01 s']);
    assertEquals(said(86400), '24 h');
    assertEquals(said(59.6), '1 min');
});
