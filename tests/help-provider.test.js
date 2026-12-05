// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';

import {asksForHelp, syntaxHelp} from '../src/core/syntax-help.js';
import {validateProvider} from '../src/core/provider.js';
import {readFileSyntax} from '../src/core/file-syntax.js';
import {parseTimer} from '../src/core/timer-parse.js';
import {CalcProvider} from '../src/providers/calc.js';
import {HelpProvider} from '../src/providers/help.js';
import {assert, assertEquals, test} from './harness.js';
import {translator} from './po.js';

const options = () => ({cancellable: new Gio.Cancellable(), limit: 10, emit() {}});

async function setup(language = 'en') {
    const provider = new HelpProvider();
    await provider.init({gettext: translator(language)});
    return provider;
}

test('help: only a question mark alone asks for it', () => {
    assertEquals(['?', ' ? ', '?\n'].map(asksForHelp), [true, true, true]);
    for (const text of ['', '??', '? ?', 'what?', '?x', 'a ? b', '/?'])
        assertEquals(asksForHelp(text), false, JSON.stringify(text));
    for (const value of [null, undefined, 3, {}])
        assertEquals(asksForHelp(value), false);
});

test('help source: it honours the contract, answers only to its keyword, and has no chip', async () => {
    const provider = await setup();
    validateProvider(provider);
    assertEquals([provider.id, provider.isCategory, provider.topHitEligible], ['help', false, false]);
    assertEquals(provider.wants('?'), true);
    assertEquals(provider.wants('firefox'), false);
    assertEquals(await provider.search('firefox', options()), []);
    assertEquals(await provider.search('??', options()), []);
});

test('help source: one line per syntax, in order, each completing the field with its example', async () => {
    const provider = await setup();
    const results = await provider.search('?', options());
    assertEquals(results.map(r => r.id), syntaxHelp(text => text).map(line => `help:${line.id}`));
    assert(results.length >= 5, 'a help of several lines');
    for (const [index, result] of results.entries()) {
        assert(typeof result.completesTo === 'string' && result.completesTo.trim() !== '', 'an example to try');
        assertEquals(result.title, result.completesTo.trimEnd());
        assert(result.subtitle !== '' && result.subtitle !== undefined, 'a description');
        assertEquals(result.highlight, false);
        assert(index === 0 || results[index - 1].providerScore > result.providerScore, 'in the order of the list');
    }
    // The ids are unique.
    assertEquals(new Set(results.map(r => r.id)).size, results.length);
});

test('help source: the lines are read in the language of the session', async () => {
    const english = await (await setup('en')).search('?', options());
    const french = await (await setup('fr')).search('?', options());
    assertEquals(english.map(r => r.id), french.map(r => r.id));
    for (const [index, result] of french.entries()) {
        if (result.id === 'help:path' || result.id === 'help:type')
            continue;
        assert(result.subtitle !== english[index].subtitle, `${result.id}: the description is translated`);
        assert(result.completesTo !== english[index].completesTo, `${result.id}: the example is written for French`);
    }
});

// An example that does nothing is worse than no help: each one is understood, in both languages.
for (const language of ['en', 'fr']) {
    test(`help examples: every one is understood in ${language}`, async () => {
        const lines = syntaxHelp(translator(language));
        const byId = Object.fromEntries(lines.map(line => [line.id, line.example]));
        assert(readFileSyntax(byId.time).time !== null, `the period of "${byId.time}" is not understood`);
        assert(readFileSyntax(byId.time).rest.trim() !== '', 'a word to search for beside the time');
        assertEquals(readFileSyntax(byId.phrase).phrases.length, 1);
        assertEquals(readFileSyntax(byId.exclude).exclude.length, 1);
        assertEquals(parseTimer(byId.timer)?.kind, 'start');
        assert(byId.type.startsWith('/') && byId.type.endsWith(' '), 'a type to choose, then a space');
        assertEquals(byId.path, '~/');
        const calc = new CalcProvider({copyText() {}, decimal: language === 'fr' ? ',' : '.'});
        await calc.init({gettext: text => text});
        const answers = await calc.search(byId.convert, options());
        assert(answers.length > 0, `"${byId.convert}" gets no answer`);
    });
}
