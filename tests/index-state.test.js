// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {indexNotice, indexState} from '../src/core/index-state.js';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {IndexStatus, endpointFrom, nobodyAnswers} from '../src/providers/index-status.js';
import {assertEquals, test} from './harness.js';

const known = (endpoint, status, progress) => indexState({endpoint, status, progress});

test('the index is said unavailable only when it is known not to answer', () => {
    assertEquals(known(false, 'Idle', 1), {state: 'unavailable', percent: null});
    assertEquals(known(false, null, null).state, 'unavailable');
    assertEquals(known(null, 'Idle', 1).state, 'ok', 'not known is not said');
    assertEquals(known(true, 'Idle', 1).state, 'ok');
});

test('the index is said busy while the indexer works and has not finished', () => {
    assertEquals(known(true, 'Processing…', 0.63), {state: 'indexing', percent: 63});
    assertEquals(known(true, 'Processing…', 0), {state: 'indexing', percent: 0});
    assertEquals(known(true, 'Processing…', 0.999), {state: 'indexing', percent: 99}, 'never 100 while busy');
    assertEquals(known(true, 'Processing…', 0.635).percent, 63, 'rounded down');
    assertEquals(known(true, 'Processing…', 0.001).percent, 0);
    assertEquals(known(true, 'Idle', 0.5).state, 'ok', 'idle is idle');
    assertEquals(known(true, 'Processing…', 1).state, 'ok');
    assertEquals(known(true, 'Processing…', null).state, 'ok', 'without a progress, nothing is said');
    assertEquals(known(true, 'Processing…', NaN).state, 'ok');
    assertEquals(known(true, 'Processing…', -0.5).state, 'ok');
    assertEquals(known(true, '', 0.5).state, 'ok');
    assertEquals(known(null, 'Processing…', 0.5).state, 'indexing', 'the indexer talks, whatever the rest');
});

test('the notice is worded for each state, and absent when all is well', () => {
    const say = (info, locale) => indexNotice(info, text => text, locale);
    assertEquals(say({state: 'ok', percent: null}), null);
    assertEquals(say(null), null);
    assertEquals(say({state: 'unavailable', percent: null}), 'Search of files is unavailable: turn it on in Settings › Search.');
    assertEquals(say({state: 'indexing', percent: 63}, 'en-US'), 'Indexing in progress (63%): recent files may be missing.');
    assertEquals(say({state: 'indexing', percent: 5}, 'en-US'), 'Indexing in progress (5%): recent files may be missing.');
    assertEquals(say({state: 'indexing', percent: 63}, 'not a locale!'), 'Indexing in progress (63%): recent files may be missing.');
    assertEquals(indexNotice({state: 'unavailable'}, text => `[${text}]`).startsWith('[Search'), true, 'translated');
});

test('the state is read once for searches that follow each other, again later, and never fails', async () => {
    let time = 0;
    let reads = 0;
    let answer = {endpoint: true, status: 'Processing…', progress: 0.4};
    const status = new IndexStatus({now: () => time, facts: async () => {
        reads++;
        if (answer === 'fail')
            throw new Error('bus gone');
        return answer;
    }});
    const [a, b] = await Promise.all([status.read(), status.read()]);
    assertEquals([a.state, b.state, reads], ['indexing', 'indexing', 1], 'a read in flight is shared');
    time = 2999;
    await status.read();
    assertEquals(reads, 1, 'kept for a moment');
    time = 3000;
    answer = {endpoint: true, status: 'Idle', progress: 1};
    assertEquals((await status.read()).state, 'ok');
    assertEquals(reads, 2);
    time = 10000;
    answer = 'fail';
    assertEquals((await status.read()).state, 'ok', 'a failed read says nothing');
    status.destroy();
});

test('only the errors that say nobody is there make the index unavailable', () => {
    const error = code => GLib.Error.new_literal(Gio.dbus_error_quark(), code, 'x');
    for (const code of [Gio.DBusError.SERVICE_UNKNOWN, Gio.DBusError.NAME_HAS_NO_OWNER, Gio.DBusError.SPAWN_CHILD_EXITED, Gio.DBusError.SPAWN_EXEC_FAILED])
        assertEquals(nobodyAnswers(error(code)), true, String(code));
    for (const code of [Gio.DBusError.NO_REPLY, Gio.DBusError.TIMEOUT, Gio.DBusError.ACCESS_DENIED, Gio.DBusError.FAILED])
        assertEquals(nobodyAnswers(error(code)), false, String(code));
    assertEquals(nobodyAnswers(new Error('plain')), false);
    assertEquals(nobodyAnswers(null), false);
    assertEquals(nobodyAnswers(GLib.Error.new_literal(Gio.io_error_quark(), Gio.IOErrorEnum.CANCELLED, 'x')), false);
});

test('a search of files that could not reach the index makes it unavailable at once, until the sources start anew', async () => {
    let reads = 0;
    const status = new IndexStatus({now: () => 0, facts: async () => {
        reads++;
        return {endpoint: true, status: 'Idle', progress: 1};
    }});
    status.markDown();
    assertEquals((await status.read()).state, 'unavailable');
    assertEquals(reads, 0, 'nothing is asked of the bus');
    status.markUp();
    assertEquals((await status.read()).state, 'ok');
    assertEquals(reads, 1);
    status.markDown();
    status.markUp();
    assertEquals((await status.read()).state, 'ok');
    assertEquals(reads, 2, 'what was read before is not kept across a restart');
    status.destroy();
});

test('a search of files the index answered makes it available again, and keeps what was read while it was', async () => {
    let reads = 0;
    const status = new IndexStatus({now: () => 0, facts: async () => {
        reads++;
        return {endpoint: true, status: 'Idle', progress: 1};
    }});
    status.markDown();
    status.answered();
    assertEquals((await status.read()).state, 'ok', 'the index came back');
    assertEquals(reads, 1);
    status.answered();
    await status.read();
    assertEquals(reads, 1, 'an index that was never down keeps its recent read: answered at every search, it asks nothing');
    status.destroy();
});

test('the index answers when the question was answered, is away when nobody is there, and is not known otherwise', () => {
    const error = code => GLib.Error.new_literal(Gio.dbus_error_quark(), code, 'x');
    assertEquals(endpointFrom({value: 'Idle'}), true);
    assertEquals(endpointFrom({value: ''}), true, 'an empty answer is an answer');
    assertEquals(endpointFrom({error: error(Gio.DBusError.SERVICE_UNKNOWN)}), false);
    assertEquals(endpointFrom({error: error(Gio.DBusError.TIMEOUT)}), null);
    assertEquals(endpointFrom({error: new Error('x')}), null);
    assertEquals(endpointFrom({}), null);
    assertEquals(endpointFrom(null), null);
});
