// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';

import {AliasesProvider, uriOfPath} from '../src/providers/aliases.js';
import {assert, assertEquals, test} from './harness.js';

async function assertRejects(run) {
    try {
        await run();
    } catch (error) {
        return error;
    }
    throw new Error('expected a failure');
}

// A stand-in for the settings: the list, and the handlers of 'changed::aliases'.
function fakeSettings(initial) {
    const handlers = new Map();
    let next = 1;
    const settings = {
        list: initial,
        get_value: () => ({deepUnpack: () => settings.list}),
        connect: (signal, handler) => {
            handlers.set(next, {signal, handler});
            return next++;
        },
        disconnect: id => handlers.delete(id),
        change(list) {
            settings.list = list;
            for (const {signal, handler} of handlers.values()) {
                if (signal === 'changed::aliases')
                    handler();
            }
        },
        get handlers() {
            return handlers.size;
        },
    };
    return settings;
}

const APPS = {'firefox.desktop': {get_name: () => 'Firefox', get_icon: () => 'firefox-icon', activate() {
    APPS.activated.push('firefox.desktop');
}}, activated: []};

async function setup(list, {files = {'file:///home/u/Documents': {folder: true, icon: 'i', name: 'Documents'}, 'file:///home/u/notes.txt': {folder: false, icon: 'text-icon', name: 'notes.txt'}}} = {}) {
    const opened = [];
    const settings = fakeSettings(list);
    const provider = new AliasesProvider({
        lookupApp: id => APPS[id] ?? null,
        describe: async uri => {
            if (typeof uri !== 'string')
                throw new TypeError('an address is needed');
            return files[uri] ?? null;
        },
        openUri: async uri => {
            opened.push(uri);
        },
        home: '/home/u',
    });
    await provider.init({settings, gettext: text => text, log: {warn() {}}});
    return {provider, settings, opened};
}

const ask = (provider, query) => provider.search(query, {cancellable: new Gio.Cancellable(), limit: 8});

test('an alias typed alone brings its application', async () => {
    const {provider} = await setup([['ff', 'app', 'firefox.desktop']]);
    const [result] = await ask(provider, 'FF');
    assertEquals(result.title, 'Firefox');
    assertEquals(result.icon, 'firefox-icon');
    assertEquals(result.frecencyKey, 'apps:firefox.desktop');
    assertEquals(result.dedupeKey, 'app:firefox.desktop');
    assertEquals(result.providerScore, 1);
    assertEquals(result.matchFields[0].folded, 'ff');
    assertEquals((await ask(provider, 'f')).length, 0, 'a part of the name is not the alias');
    assertEquals((await ask(provider, 'ff x')).length, 0);
    provider.destroy();
});

test('an alias for a folder or a file shows what it is, with the address it opens', async () => {
    const {provider, opened} = await setup([['docs', 'path', '~/Documents'], ['n', 'path', '~/notes.txt']]);
    const [folder] = await ask(provider, 'docs');
    assertEquals([folder.title, folder.icon, folder.dedupeKey], ['Documents', 'folder', 'file:///home/u/Documents']);
    const [file] = await ask(provider, 'n');
    assertEquals([file.title, file.icon], ['notes.txt', 'text-icon']);
    await provider.activate(folder);
    assertEquals(opened, ['file:///home/u/Documents']);
    provider.destroy();
});

test('a target that is gone is said missing and is not opened', async () => {
    const {provider, opened} = await setup([['gone', 'path', '~/nothing'], ['old', 'app', 'removed.desktop'], ['rel', 'path', 'relative/path'], ['web', 'path', '~/a?b']]);
    for (const word of ['gone', 'old', 'rel', 'web']) {
        const [result] = await ask(provider, word);
        assert(result.data.missing === true, `${word} is said missing`);
        assertEquals(result.title, word);
        await assertRejects(() => provider.activate(result));
    }
    // Even one that was listed as there, the mark says it is not.
    await assertRejects(() => provider.activate({data: {kind: 'path', target: '~/Documents', uri: 'file:///home/u/Documents', missing: true}}));
    assertEquals(opened, []);
    provider.destroy();
});

test('a file that went after it was listed is not opened', async () => {
    const files = {'file:///home/u/Documents': {folder: true, icon: 'i', name: 'Documents'}};
    const {provider, opened} = await setup([['docs', 'path', '~/Documents']], {files});
    const [result] = await ask(provider, 'docs');
    delete files['file:///home/u/Documents'];
    await assertRejects(() => provider.activate(result));
    assertEquals(opened, []);
    provider.destroy();
});

test('an application alias activates the application, and fails when it was removed', async () => {
    const {provider} = await setup([['ff', 'app', 'firefox.desktop']]);
    const [result] = await ask(provider, 'ff');
    APPS.activated.length = 0;
    await provider.activate(result);
    assertEquals(APPS.activated, ['firefox.desktop']);
    const gone = await assertRejects(() => provider.activate({data: {kind: 'app', target: 'removed.desktop'}}));
    assert(gone.message.includes('no longer installed'), 'it says why');
    await assertRejects(() => provider.activate({}));
    provider.destroy();
});

test('the list is read again when the settings change, and wants() skips what cannot be an alias', async () => {
    const {provider, settings} = await setup([]);
    assertEquals(provider.wants('ff'), false, 'no alias, nothing to look up');
    settings.change([['ff', 'app', 'firefox.desktop'], ['bad one', 'app', 'x']]);
    assertEquals(provider.wants('ff'), true);
    assertEquals(provider.wants('two words'), false);
    assertEquals(provider.wants(''), false);
    assertEquals((await ask(provider, 'ff')).length, 1);
    settings.change('garbage');
    assertEquals(provider.wants('ff'), false, 'a list that is not one is no list');
    provider.destroy();
    assertEquals(settings.handlers, 0, 'nothing stays connected');
    provider.destroy();
});

test('settings that cannot be read leave no alias, and the failure is logged', async () => {
    const warned = [];
    const settings = fakeSettings([['ff', 'app', 'firefox.desktop']]);
    const provider = new AliasesProvider({lookupApp: () => null, home: '/home/u'});
    await provider.init({settings, gettext: text => text, log: {warn: message => warned.push(message)}});
    assertEquals(provider.wants('ff'), true);
    settings.get_value = () => {
        throw new Error('broken');
    };
    settings.change([]);
    assertEquals(provider.wants('ff'), false);
    assertEquals(warned.length, 1);
    provider.destroy();
});

test('the source is no category, shows one result, and a path becomes an address', () => {
    const provider = new AliasesProvider({lookupApp: () => null, home: '/home/u'});
    assertEquals([provider.id, provider.isCategory, provider.maxResults, provider.priority], ['aliases', false, 1, 0]);
    assertEquals(uriOfPath('~', '/home/u'), 'file:///home/u');
    assertEquals(uriOfPath('~/a b', '/home/u'), 'file:///home/u/a%20b');
    assertEquals(uriOfPath('/etc', '/home/u'), 'file:///etc');
    assertEquals(uriOfPath('etc', '/home/u'), null);
    assertEquals(uriOfPath('~user/x', '/home/u'), null);
    assertEquals(uriOfPath(5, '/home/u'), null);
});

test('the menu of an application alias offers what the application declares, and launches only that', async () => {
    const launched = [];
    const labels = {window: 'New Window', private: 'New Private Window'};
    APPS['firefox.desktop'].get_app_info = () => ({list_actions: () => Object.keys(labels), get_action_name: name => labels[name]});
    APPS['firefox.desktop'].launch_action = (name, time, workspace) => launched.push([name, time, workspace]);
    globalThis.global = {get_current_time: () => 42};
    try {
        const {provider} = await setup([['ff', 'app', 'firefox.desktop'], ['docs', 'path', '~/Documents'], ['gone', 'app', 'gone.desktop']]);
        const [alias] = await ask(provider, 'ff');
        assertEquals((await provider.actions(alias)).map(action => [action.id, action.label]),
            [['app-action:window', 'New Window'], ['app-action:private', 'New Private Window']]);
        await provider.activateAction(alias, {id: 'app-action:private'});
        assertEquals(launched, [['private', 42, -1]]);
        let failed = 0;
        for (const id of ['app-action:invented', 'copy', 'private', undefined]) {
            try {
                await provider.activateAction(alias, {id});
            } catch {
                failed++;
            }
        }
        assertEquals([failed, launched.length], [4, 1], 'what the application does not declare is never launched');
        const [folder] = await ask(provider, 'docs');
        assertEquals(await provider.actions(folder), [], 'a folder has only Open');
        const [missing] = await ask(provider, 'gone');
        assertEquals(await provider.actions(missing), []);
        let refused = false;
        await provider.activateAction(missing, {id: 'app-action:window'}).catch(() => {
            refused = true;
        });
        assert(refused, 'an application that is gone cannot be launched');
    } finally {
        delete APPS['firefox.desktop'].get_app_info;
        delete APPS['firefox.desktop'].launch_action;
        delete globalThis.global;
    }
});
