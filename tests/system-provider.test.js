// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';

import {createMatcher} from '../src/core/matching.js';
import {mergeResults} from '../src/core/merge.js';
import {validateProvider} from '../src/core/provider.js';
import {scoreResult} from '../src/core/scoring.js';
import {SystemProvider} from '../src/providers/system.js';
import {recordingLog} from './fakes/provider.js';
import {assert, assertEquals, test} from './harness.js';

// A stand-in for the shell's action list: names and keywords like the real one.
function fakeActions() {
    const names = {'lock-screen': 'Verrouiller l’écran', 'power-off': 'Éteindre…', restart: 'Redémarrer…', suspend: 'Mettre en veille', logout: 'Fermer la session'};
    // The shell's keywords: those of its language, which do not include the title of "logout".
    const keywords = {'lock-screen': ['verrouiller'], 'power-off': ['eteindre', 'power', 'off'], restart: ['redemarrer', 'reboot'], suspend: ['veille', 'suspend'], logout: ['deconnecter', 'deconnexion']};
    const activated = [];
    return {
        activated,
        canPowerOff: true, canRestart: true, canSuspend: true, canLockScreen: true, canLogout: true, canSwitchUser: false,
        getMatchingActions: terms => Object.keys(names).filter(id => terms.every(term => keywords[id].some(keyword => keyword.startsWith(term)))),
        getName: id => names[id],
        getIconName: id => `${id}-symbolic`,
        activateAction: id => activated.push(id),
    };
}

function panel(id, name, keywords = []) {
    const launched = [];
    return {id, name, keywords, icon: null, launched, launch: () => launched.push(id)};
}

// A stand-in for the quick settings: what the computer has, as it is now, and what was turned.
function fakeQuick(states = {dark: true, dnd: false, 'night-light': false}) {
    const turned = [];
    const asked = [];
    return {
        turned,
        asked,
        async states(wanted) {
            asked.push(wanted);
            return wanted.filter(id => id in states).map(id => ({id, on: states[id]}));
        },
        async turn(id, on) {
            turned.push([id, on]);
        },
        destroy() {},
    };
}

async function setup({actions = fakeActions(), panels = [panel('gnome-wifi-panel.desktop', 'Wi-Fi', ['Réseau']), panel('gnome-sound-panel.desktop', 'Son', ['Volume'])], failActions = false, quick = fakeQuick()} = {}) {
    const log = recordingLog();
    const provider = new SystemProvider({
        systemActions: async () => {
            if (failActions)
                throw new Error('no shell');
            return actions;
        },
        panels: () => panels,
        quickSettings: quick,
    });
    await provider.init({gettext: text => text, log});
    const search = query => provider.search(query, {cancellable: new Gio.Cancellable(), limit: 4, emit() {}});
    return {provider, actions, panels, quick, log, search};
}

const ids = results => results.map(result => result.id);

test('the provider honours the contract and keeps to itself', async () => {
    const t = await setup();
    validateProvider(t.provider);
    assertEquals(t.provider.id, 'system');
    assertEquals(t.provider.name, 'System');
    assertEquals(t.provider.topHitEligible, false);
    assert(t.provider.priority > 20, 'after the applications and the files');
    assertEquals(await t.provider.emptyQueryResults({limit: 5}), []);
});

test('every panel is offered, for the window to keep those that match', async () => {
    const t = await setup();
    const results = await t.search('wifi');
    assert(ids(results).includes('panel:gnome-wifi-panel.desktop'), 'the Wi-Fi panel');
    assert(ids(results).includes('panel:gnome-sound-panel.desktop'), 'the other panels too: ranking drops what does not match');
});

test('a panel is found by its name and by its keywords', async () => {
    const t = await setup();
    const results = await t.search('x');
    const wifi = results.find(result => result.id === 'panel:gnome-wifi-panel.desktop');
    assert(scoreResult(wifi, createMatcher('wifi'), null, 0) !== null, 'by name, whatever the hyphen');
    assert(scoreResult(wifi, createMatcher('reseau'), null, 0) !== null, 'by keyword, accents ignored');
    assert(scoreResult(wifi, createMatcher('imprimante'), null, 0) === null, 'not for something else');
});

test('the actions come from the shell\'s own keyword search, with its names', async () => {
    const t = await setup();
    const actions = (await t.search('verrou')).filter(result => result.data.kind === 'action');
    assertEquals(actions.map(result => result.data.action), ['lock-screen']);
    assertEquals(actions[0].title, 'Verrouiller l’écran');
    assertEquals((await t.search('eteindre')).filter(result => result.data.kind === 'action').map(result => result.data.action), ['power-off']);
    assertEquals((await t.search('zzz')).filter(result => result.data.kind === 'action'), []);
    assertEquals((await t.search('')).filter(result => result.data.kind === 'action'), [], 'an empty query matches no action');
});

test('what ends the session is marked to be chosen by hand', async () => {
    const t = await setup();
    const results = await t.search('re');
    const byAction = Object.fromEntries(results.filter(result => result.data.kind === 'action').map(result => [result.data.action, result]));
    assertEquals(Object.keys(byAction).sort(), ['restart']);
    assertEquals(byAction.restart.explicitSelectionOnly, true);
    assertEquals((await t.search('verrou')).find(result => result.data.kind === 'action').explicitSelectionOnly, undefined);
});

test('without the shell\'s list the panels are still there, and it is said once', async () => {
    const t = await setup({failActions: true});
    const results = await t.search('wifi');
    assert(results.length > 0 && results.every(result => result.data.kind === 'panel'), 'panels only');
    assertEquals(t.log.lines.filter(line => line.includes('no shell')).length, 1);
});

test('activating an action asks the shell for exactly that action', async () => {
    const t = await setup();
    const [lock] = (await t.search('verrou')).filter(result => result.data.kind === 'action');
    await t.provider.activate(lock);
    assertEquals(t.actions.activated, ['lock-screen']);
});

test('activating a panel opens that panel, and only if it is installed', async () => {
    const t = await setup();
    const results = await t.search('x');
    await t.provider.activate(results.find(result => result.id === 'panel:gnome-sound-panel.desktop'));
    assertEquals(t.panels[1].launched, ['gnome-sound-panel.desktop']);
    assertEquals(t.panels[0].launched, []);
    let failure = null;
    try {
        await t.provider.activate({id: 'panel:gnome-gone-panel.desktop', data: {kind: 'panel', panel: 'gnome-gone-panel.desktop'}});
    } catch (error) {
        failure = error.message;
    }
    assert(failure?.includes('not installed'), `got ${failure}`);
});

test('anything else is refused and runs nothing', async () => {
    const t = await setup();
    const refused = async result => {
        try {
            await t.provider.activate(result);
        } catch (error) {
            return error.message;
        }
        return null;
    };
    for (const result of [
        {id: 'action:format-disk', data: {kind: 'action', action: 'format-disk'}},
        {id: 'action:lock-screen', data: {kind: 'action', action: 'power-off'}},
        {id: 'action:power-off', data: {kind: 'panel', action: 'power-off'}},
        {id: 'x', data: {}}, {id: 'x'}, {id: 'panel:x', data: {kind: 'panel', panel: 5}},
        {id: 'panel:gnome-wifi-panel.desktop', data: {kind: 'panel', panel: 'gnome-sound-panel.desktop'}},
    ])
        assert(await refused(result) !== null, `accepted ${JSON.stringify(result)}`);
    assertEquals(t.actions.activated, []);
    assertEquals([...t.panels[0].launched, ...t.panels[1].launched], []);
});

test('an action is refused if the shell could not be reached', async () => {
    const t = await setup({failActions: true});
    let failure = null;
    try {
        await t.provider.activate({id: 'action:lock-screen', data: {kind: 'action', action: 'lock-screen'}});
    } catch (error) {
        failure = error.message;
    }
    assert(failure?.includes('not available'), `got ${failure}`);
});

test('typing "re" and pressing Enter can not restart anything: the action is not selected for the user', async () => {
    const t = await setup();
    const results = await t.search('re');
    const system = {id: 'system', name: 'System', priority: 25, topHitEligible: false};
    const scored = results.map(result => ({result, final: scoreResult(result, createMatcher('re'), null, 0)?.final ?? 0})).filter(entry => entry.final > 0);
    const merged = mergeResults([{provider: system, scored}]);
    assert(merged.topHit?.result.data.kind !== 'action', 'an action is never the top hit');
    const restart = merged.items.find(item => item.result.data.action === 'restart');
    assert(restart !== undefined, 'the action is listed');
    assert(restart.result.explicitSelectionOnly === true, 'and marked');
});

test('no action nor quick setting asks to be the top hit: only the panels do', async () => {
    const t = await setup();
    for (const query of ['re', 'sombre', 'eteindre', 'wifi', 'son']) {
        for (const result of await t.search(query)) {
            if (result.data.kind === 'panel')
                assertEquals(typeof result.topHitMin, 'number', result.id);
            else
                assert(!('topHitMin' in result), `${result.id} for ${query}`);
        }
    }
});

test('the destroyed provider forgets everything', async () => {
    const t = await setup();
    t.provider.destroy();
    assertEquals(await t.search('wifi'), []);
});

test('a quick setting is read only when the text may be about it, and shows its state', async () => {
    const t = await setup();
    await t.search('son');
    assertEquals(t.quick.asked, [], 'a search about something else reads no setting');
    const results = await t.search('sombre');
    assertEquals(t.quick.asked, [['dark']]);
    const dark = results.find(result => result.id === 'quick:dark');
    assertEquals([dark.title, dark.badge, dark.subtitle], ['Dark Style', {text: 'On', on: true}, 'Quick setting · Enter switches to the light style']);
    assertEquals((await t.search('wifi')).filter(result => result.id.startsWith('quick:')), [], 'a computer without Wi-Fi offers none');
});

test('Enter turns a quick setting the other way from what its row showed', async () => {
    const t = await setup();
    const [dark] = (await t.search('sombre')).filter(result => result.id === 'quick:dark');
    await t.provider.activate(dark);
    const [night] = (await t.search('veilleuse')).filter(result => result.id === 'quick:night-light');
    await t.provider.activate(night);
    assertEquals(t.quick.turned, [['dark', false], ['night-light', true]]);
    let refused = null;
    try {
        await t.provider.activate({id: 'quick:wifi', data: {kind: 'quick', setting: 'dark', on: true}});
    } catch (error) {
        refused = error.message;
    }
    assertEquals(refused, 'unknown system item', 'a row that does not say what it is does nothing');
    assertEquals(t.quick.turned.length, 2);
});

test('the shell\'s actions and the panels are handed over before the quick settings are read', async () => {
    const t = await setup();
    const early = [];
    await t.provider.search('wifi', {cancellable: new Gio.Cancellable(), limit: 4, emit: batch => early.push(ids(batch))});
    assertEquals(early, [['panel:gnome-wifi-panel.desktop', 'panel:gnome-sound-panel.desktop']]);
});

test('an action is also found by its own title and by the usual words, which the shell\'s keywords miss', async () => {
    const t = await setup();
    const actionsOf = async query => (await t.search(query)).filter(result => result.data.kind === 'action').map(result => result.data.action);
    assertEquals(await actionsOf('fermer la session'), ['logout'], 'its own title');
    assertEquals(await actionsOf('logout'), ['logout'], 'English, in a session in French');
    assertEquals(await actionsOf('lock'), ['lock-screen']);
    assertEquals(await actionsOf('shutdown'), ['power-off']);
    assertEquals(await actionsOf('sleep'), ['suspend']);
    assertEquals(await actionsOf('quitter'), ['logout']);
    assertEquals(await actionsOf('lo'), [], 'two letters ask the shell only');
    assertEquals(await actionsOf('switch user'), [], 'not offered when it is not available');
    assertEquals(await actionsOf('zzzz'), []);
    assertEquals(await actionsOf('ecran'), ['lock-screen'], 'a word of the title, which no usual word has');
    assertEquals(await actionsOf('shtdwn'), [], 'letters here and there are not a word');
    assertEquals(await actionsOf('lgout'), [], 'nor a typo');
});

test('an action the computer cannot do is never offered by its words', async () => {
    const actions = fakeActions();
    actions.canLogout = false;
    const t = await setup({actions});
    assertEquals((await t.search('logout')).filter(result => result.data.kind === 'action'), []);
});

test('a usual word typed in full puts its action before the others, and the title does not', async () => {
    const t = await setup();
    const veille = (await t.search('veille')).find(result => result.data.action === 'suspend');
    assertEquals(veille.providerScore, 0.95, 'the word in full');
    const partial = (await t.search('vei')).find(result => result.data.action === 'suspend');
    assertEquals(partial.providerScore, 0.8, 'the shell found it, no more than that');
});

test('a panel is found by the words of both languages, whatever the language of the session', async () => {
    const t = await setup({panels: [panel('gnome-display-panel.desktop', 'Écrans'), panel('gnome-sound-panel.desktop', 'Son'), panel('gnome-background-panel.desktop', 'Arrière-plan')]});
    const results = await t.search('x');
    const found = (id, query) => scoreResult(results.find(result => result.id === id), createMatcher(query), null, 0) !== null;
    assert(found('panel:gnome-display-panel.desktop', 'affichage'), 'affichage');
    assert(found('panel:gnome-display-panel.desktop', 'display'), 'display');
    assert(found('panel:gnome-sound-panel.desktop', 'sound'), 'sound');
    assert(found('panel:gnome-background-panel.desktop', 'fond d ecran'), 'fond d écran');
    assert(found('panel:gnome-background-panel.desktop', 'wallpaper'), 'wallpaper');
    assert(!found('panel:gnome-sound-panel.desktop', 'display'), 'not for another panel');
});

test('the title the shell gives is searched too, whatever the words people usually type', async () => {
    const actions = fakeActions();
    const name = actions.getName;
    actions.getName = id => id === 'restart' ? 'Relancer l’ordinateur' : name(id);
    const t = await setup({actions});
    assertEquals((await t.search('relancer')).filter(result => result.data.kind === 'action').map(result => result.data.action), ['restart']);
    assertEquals((await t.search('ordinateur')).filter(result => result.data.kind === 'action').map(result => result.data.action), ['restart'], 'a word inside the title');
});
