// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';

import {Frecency} from '../src/core/frecency.js';
import {mergeResults} from '../src/core/merge.js';
import {createMatcher} from '../src/core/matching.js';
import {scoreResult} from '../src/core/scoring.js';
import {SearchController} from '../src/core/session.js';
import {validateProvider} from '../src/core/provider.js';
import {CalcProvider, sessionDecimalMark} from '../src/providers/calc.js';
import {FakeScheduler} from './fakes/scheduler.js';
import {recordingLog} from './fakes/provider.js';
import {assert, assertEquals, test} from './harness.js';

async function setup(decimal = '.', locale = null) {
    const copied = [];
    const provider = new CalcProvider({copyText: text => copied.push(text), decimal, ...locale ? {clock: () => ({zone: 'Europe/Paris', locale})} : {}});
    await provider.init({gettext: text => `[${text}]`});
    const search = query => provider.search(query, {cancellable: new Gio.Cancellable(), limit: 1, emit() {}});
    return {provider, copied, search};
}

test('the provider honours the contract and keeps to itself', async () => {
    const {provider} = await setup();
    validateProvider(provider);
    assertEquals(provider.id, 'calc');
    assertEquals(provider.name, '[Calculator]');
    assert(provider.priority < 10, 'before the applications');
    assertEquals(provider.topHitEligible, false);
    assertEquals(provider.maxResults, 4, 'one answer, or the rows of a network');
});

test('a calculation gives one result: the answer as title, the calculation as subtitle', async () => {
    const t = await setup();
    const [result] = await t.search('2 + 2 * 3');
    assertEquals(result.title, '8');
    assertEquals(result.subtitle, '2 + 2 * 3');
    assertEquals(result.data, {copy: '8', full: '2 + 2 * 3 = 8'});
    assertEquals((await t.search('2 + 2 * 3')).length, 1);
});

test('what is not a calculation gives no result, and neither does an empty query', async () => {
    const t = await setup();
    for (const text of ['firefox', '2026', '', '1/0', 'sqrt(-1)', '5 km en kg'])
        assertEquals(await t.search(text), [], JSON.stringify(text));
    assertEquals(await t.provider.emptyQueryResults({limit: 5}), []);
});

test('the answer is shown with the decimal mark of the language', async () => {
    assertEquals((await (await setup(',')).search('1/4'))[0].title, '0,25');
    assertEquals((await (await setup('.')).search('1/4'))[0].title, '0.25');
    assertEquals((await (await setup('x')).search('1/4'))[0].title, '0.25', 'anything else is a point');
});

test('a conversion shows the unit', async () => {
    const t = await setup(',');
    const [result] = await t.search('5 km en m');
    assertEquals(result.title, '5000 m');
    assertEquals(result.data.full, '5 km = 5000 m');
});

test('activating the result copies the answer, nothing else', async () => {
    const t = await setup();
    const [result] = await t.search('10 / 4');
    await t.provider.activate(result);
    assertEquals(t.copied, ['2.5']);
});

test('the result says it was copied once activated', async () => {
    const t = await setup();
    const [result] = await t.search('10 / 4');
    assertEquals(result.activationConfirmation, '[Result copied]');
});

test('the menu offers to copy the result (the main action) or the whole calculation', async () => {
    const t = await setup();
    const [result] = await t.search('10 / 4');
    const actions = await t.provider.actions(result);
    assertEquals(actions.map(action => action.id), ['open', 'copy-full']);
    assertEquals(actions[0].label, '[Copy Result]');
    assertEquals(actions[1].copy, '10 / 4 = 2.5');
    assertEquals(actions[1].confirmation, '[Calculation copied]');
});

test('the result always scores well enough to be shown, whatever the typed text', async () => {
    const t = await setup();
    for (const text of ['2 + 2 * 3', '(12,5 + 7,5) × 3 − 4', '20 % de 150', '5 km en miles', 'sqrt(16) + 1']) {
        const [result] = await t.search(text);
        const scored = scoreResult(result, createMatcher(text), new Frecency(), 0);
        assert(scored !== null && scored.final >= 0.9, `${text} scored ${scored?.final}`);
    }
});

test('in the list the answer comes first, in its own section, and the best application is the top hit', async () => {
    const t = await setup();
    const [result] = await t.search('2 + 2');
    const apps = {id: 'apps', name: 'Applications', priority: 10};
    const merged = mergeResults([
        {provider: apps, scored: [{result: {id: 'fx', title: 'Firefox'}, final: 0.9, ranges: []}]},
        {provider: t.provider, scored: [{result, final: 1, ranges: []}]},
    ]);
    assertEquals(merged.topHit.result.title, 'Firefox');
    assertEquals(merged.items.map(item => item.result.title), ['Firefox', '4']);
    assertEquals(merged.sections.map(section => section.providerId), ['calc']);
});

test('the controller shows the answer for a calculation, and Enter copies it through the provider', async () => {
    const copied = [];
    const provider = new CalcProvider({copyText: text => copied.push(text), decimal: '.'});
    await provider.init({gettext: text => text});
    const updates = [];
    const controller = new SearchController({
        getProviders: () => [provider], frecency: new Frecency(), scheduler: new FakeScheduler(), log: recordingLog(),
        onUpdate: merged => updates.push(merged),
    });
    await controller.search('3 * 4');
    const last = updates[updates.length - 1];
    assertEquals(last.items.map(item => item.result.title), ['12']);
    assert(await controller.activate(last.items[0]), 'activated');
    assertEquals(copied, ['12']);
});

test('the decimal mark of the session is a comma or a point', () => {
    assert(['.', ','].includes(sessionDecimalMark()), `got ${sessionDecimalMark()}`);
});

test('the symbols of computing units follow the language of the session', async () => {
    const french = {MB: 'Mo', GB: 'Go'};
    const provider = new CalcProvider({copyText() {}, decimal: ','});
    await provider.init({gettext: text => french[text] ?? text});
    const [result] = await provider.search('1 GB en MB', {cancellable: new Gio.Cancellable(), limit: 1, emit() {}});
    assertEquals(result.title, '1000 Mo');
});

test('a date or a time zone question is answered here too, in the language of the session', async () => {
    const copied = [];
    const provider = new CalcProvider({
        copyText: text => copied.push(text),
        now: () => Date.UTC(2026, 10, 29, 11, 46),
        clock: () => ({zone: 'Europe/Paris', locale: 'fr-FR'}),
    });
    await provider.init({gettext: text => text});
    const search = query => provider.search(query, {cancellable: new Gio.Cancellable(), limit: 1, emit() {}});
    const [time] = await search('15h Tokyo');
    assertEquals([time.title, time.icon], ['07:00 here (Paris)', 'preferences-system-time-symbolic']);
    assertEquals(time.subtitle, '15:00 in Tokyo, dimanche 29 novembre · 8 h apart', 'what was asked, worked out');
    assertEquals(time.data.copy, '07:00 here (Paris)');
    const [date] = await search('dans 45 jours');
    assertEquals([date.title, date.subtitle, date.icon], ['mercredi 13 janvier 2027', 'dans 45 jours', 'x-office-calendar-symbolic']);
    await provider.activate(date);
    assertEquals(copied, ['mercredi 13 janvier 2027'], 'Enter copies the answer');
    const [sum] = await search('2 + 2');
    assertEquals([sum.title, sum.subtitle, sum.icon], ['4', '2 + 2', 'accessories-calculator-symbolic'], 'a calculation is still one');
    // It is found by the text typed, as a calculation is: it scores as a full match.
    assert(scoreResult(time, createMatcher('15h Tokyo'), new Frecency(), 0) !== null, 'the result is kept by the ranking');
});

test('a network gives its rows, in order, each copied on its own', async () => {
    const copied = [];
    const provider = new CalcProvider({copyText: text => copied.push(text), clock: () => ({zone: 'Europe/Paris', locale: 'fr-FR'})});
    await provider.init({gettext: text => text});
    const results = await provider.search('192.168.1.0/24', {cancellable: new Gio.Cancellable(), limit: 4, emit() {}});
    assertEquals(results.map(r => [r.title, r.subtitle]), [
        ['192.168.1.1 – 192.168.1.254', 'Usable range · 254 hosts'], ['255.255.255.0', 'Mask (/24)'],
        ['192.168.1.0', 'Network address'], ['192.168.1.255', 'Broadcast address'],
    ]);
    assert(results[0].providerScore > results[1].providerScore && results[2].providerScore > results[3].providerScore, 'in their order');
    assertEquals([results[0].icon, results[0].matchFields], ['network-wired-symbolic', ['192.168.1.0/24']]);
    await provider.activate(results[1]);
    assertEquals(copied, ['255.255.255.0']);
    assertEquals(results[1].activationConfirmation, 'Result copied');
});

test('a power gives one row: the number grouped to read, copied as it is', async () => {
    // The grouping is the session's: French here, whatever the language of the machine running the tests.
    const t = await setup('.', 'fr-FR');
    const rows = await t.search('2^10');
    assertEquals(rows.map(row => row.title), ['1\u202f024']);
    assertEquals(rows[0].data.copy, '1024');
    assertEquals(rows[0].data.answer.calc, 'puissance', 'what the sentence says is kept');
    // A number that is not grouped by the sentence stays as it is, and a power with decimals too.
    assertEquals((await t.search('2^3')).map(row => row.title), ['8']);
    assertEquals((await t.search('2^0.5')).length, 1, 'a power with decimals is not told twice either');
    // In English too, the power is said once.
    const english = await setup('.', 'en-US');
    const said = await english.search('2^10');
    assertEquals(said.length, 1, said.map(row => row.title).join(' / '));
    assertEquals(said[0].data.copy, '1024');
});

test('25/12 gives the date first, the division second; a first number that may be a month keeps the division first', async () => {
    const t = await setup(',');
    const rows = await t.search('25/12');
    assertEquals(rows.length, 2);
    assert(/25/.test(rows[0].title) && /décembre|December/i.test(rows[0].title), `the date first (${rows[0].title})`);
    assertEquals(rows[1].title, '2,08333333333');
    const fraction = await t.search('10/3');
    assertEquals(fraction[0].title, '3,33333333333', 'a fraction as much as a date: the division first');
    assertEquals(fraction.length, 2);
    assertEquals((await t.search('1/4'))[0].title, '0,25');
    assertEquals((await t.search('13/5'))[0].title.includes('13'), true, '13 can only be a day');
    // A division that is no date stays alone.
    assertEquals((await t.search('25/60')).length, 1);
});
