// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {PathsProvider} from '../src/providers/paths.js';
import {recordingLog} from './fakes/provider.js';
import {assert, assertEquals, test} from './harness.js';

const FOLDERS = {
    '/home/me/': [{name: 'Documents', folder: true}, {name: 'Docker', folder: true}, {name: 'notes.txt', folder: false, icon: 'text-x-generic'}, {name: '.cache', folder: true, hidden: true}],
};

function setup(folders = FOLDERS) {
    const read = [];
    const opened = [];
    const provider = new PathsProvider({
        home: '/home/me',
        readFolder: async path => {
            read.push(path);
            if (!(path in folders))
                throw new GLib.Error(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND, 'No such file or directory');
            return folders[path];
        },
        openUri: async uri => {
            opened.push(uri);
        },
        exists: async () => true,
        openConnection: async () => {
            throw new Error('the index is never needed for a path');
        },
    });
    const ready = provider.init({settings: {get_strv: () => [], get_int: () => 6, get_string: () => ''}, log: recordingLog(), gettext: text => text});
    const search = (query, limit = 6) => provider.search(query, {cancellable: new Gio.Cancellable(), limit, emit() {}});
    return {provider, read, opened, ready, search};
}

test('a path typed lists the entries of its folder that begin so, with what Tab completes', async () => {
    const t = setup();
    await t.ready;
    const results = await t.search('~/Doc');
    assertEquals(results.map(r => r.title), ['Docker', 'Documents']);
    assertEquals(results.map(r => r.tabCompletesTo), ['~/Docker/', '~/Documents/']);
    assertEquals(results.map(r => r.subtitle), ['~', '~'], 'the folder they are in, not their own name again');
    assertEquals(results[1].data, {url: 'file:///home/me/Documents', parentUrl: 'file:///home/me', folder: true});
    assertEquals(results[1].icon, 'folder');
    assertEquals(results[1].previewable, false, 'a folder is opened, not previewed');
    assertEquals(t.read, ['/home/me/']);
    const files = await t.search('~/no');
    assertEquals(files.map(r => [r.title, r.icon, r.previewable, r.tabCompletesTo]), [['notes.txt', 'text-x-generic', true, '~/notes.txt']]);
    assertEquals(files.map(r => r.subtitle), ['~']);
    t.provider.destroy();
});

test('not a path, a folder that is not there: nothing, and no error', async () => {
    const t = setup();
    await t.ready;
    assertEquals(await t.search('notes'), []);
    assertEquals(await t.search('/pdf'), []);
    assertEquals(t.read, [], 'no folder is read for what is not a path');
    assertEquals(await t.search('~/Nowhere/x'), []);
    assertEquals(t.read, ['/home/me/Nowhere/']);
    t.provider.destroy();
});

test('a cancelled reading is not taken for an empty folder', async () => {
    const provider = new PathsProvider({
        home: '/home/me',
        readFolder: async () => {
            throw new GLib.Error(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED, 'Operation was cancelled');
        },
    });
    let threw = false;
    try {
        await provider.search('~/a', {cancellable: new Gio.Cancellable(), limit: 6, emit() {}});
    } catch {
        threw = true;
    }
    assert(threw, 'the cancellation goes on to the search');
    provider.destroy();
});

test('Enter opens the path; the source has no chip and comes first, in a section of its own', async () => {
    const t = setup();
    await t.ready;
    const [documents] = await t.search('~/Documents');
    await t.provider.activate(documents);
    assertEquals(t.opened, ['file:///home/me/Documents']);
    assertEquals([t.provider.id, t.provider.name, t.provider.priority, t.provider.topHitEligible, t.provider.isCategory], ['paths', 'Path', 0, false, false]);
    assertEquals(await t.provider.emptyQueryResults(), []);
    t.provider.destroy();
});

test('a real folder is read, at most so many entries', async () => {
    const {readFolder} = await import('../src/providers/paths.js');
    const dir = GLib.dir_make_tmp('loupiote-paths-XXXXXX');
    for (const name of ['b', 'a', '.h'])
        GLib.file_set_contents(`${dir}/${name}`, 'x');
    GLib.mkdir_with_parents(`${dir}/sub`, 0o700);
    const entries = await readFolder(dir, null);
    assertEquals(entries.map(e => `${e.name}${e.folder ? '/' : ''}${e.hidden ? ' hidden' : ''}`).sort(), ['.h hidden', 'a', 'b', 'sub/']);
    for (const name of ['b', 'a', '.h', 'sub'])
        Gio.File.new_for_path(`${dir}/${name}`).delete(null);
    Gio.File.new_for_path(dir).delete(null);
});

test('paths: the source claims a path typed, and nothing else', () => {
    const {provider} = setup();
    assertEquals(['~/Doc', '/usr', 'docu', '/pd'].map(text => provider.claimsQuery(text)), [true, true, false, false]);
});
