// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Tests the files provider against a real TinySPARQL database kept in memory,
// with the standard ontology: the real query, the real full-text matching.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Tracker from 'gi://Tracker';

import {KNOWN_TERMINALS, chooseTerminal, usableTerminals} from '../src/core/terminal.js';
import {FilesProvider, SharedNameSearch, keepType, withTime} from '../src/providers/files.js';
import {InstalledTerminals} from '../src/providers/terminals.js';
import {recordingLog} from './fakes/provider.js';
import {assert, assertEquals, test} from './harness.js';

const nextIdle = () => new Promise(resolve => GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
    resolve();
    return GLib.SOURCE_REMOVE;
}));

// A folder is listed with a trailing "/" in its name here; the index keeps it as a file whose
// content is an nfo:Folder of type inode/directory, as LocalSearch does.
function memoryDatabase(files) {
    const connection = Tracker.SparqlConnection.new(
        Tracker.SparqlConnectionFlags.NONE, null, Tracker.sparql_get_ontology_nepomuk(), null);
    for (const [folder, listed, text, modified = '2026-11-01T10:00:00Z'] of files) {
        const isFolder = listed.endsWith('/');
        const name = isFolder ? listed.slice(0, -1) : listed;
        const url = `file://${folder}/${encodeURIComponent(name)}`;
        const escaped = name.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        connection.update(
            `INSERT DATA { <${url}> a nfo:FileDataObject ; nie:url "${url}" ; nfo:fileName "${escaped}" ; ` +
            `nfo:fileLastModified "${modified}" . }`, null);
        if (isFolder) {
            connection.update(
                `INSERT DATA { <${url}#content> a nfo:Folder ; nie:isStoredAs <${url}> ; nie:mimeType "inode/directory" . }`, null);
        } else if (text) {
            connection.update(
                `INSERT DATA { <${url}#content> a nfo:Document ; nie:isStoredAs <${url}> ; nie:plainTextContent "${text}" . }`, null);
        }
    }
    return connection;
}

const FILES = [
    ['/home/me/Documents', 'Rapport annuel.odt'],
    ['/home/me/Documents', 'rapport-brouillon.txt'],
    ['/home/me/Documents', 'Facture mars.pdf'],
    ['/home/me/Documents', 'build.tmp'],
    ['/home/me/.cache', 'rapport-cache.txt'],
    ['/home/me/project/node_modules/lib', 'rapport.js'],
    ['/home/me/Documents', 'say "hi" now.txt'],
];

function setupProvider({files = FILES, excludedFolders = [], excludedTypes = [], openConnection, missing = [], chooserFails = false, noFileManager = false, fileManagerFails = false, kind = 'files', terminals = [], terminalChoice = '', nameSearch, now, zone, onIndexDown, onIndexUp} = {}) {
    const log = recordingLog();
    const database = openConnection ? null : memoryDatabase(files);
    const opened = [];
    const launched = [];
    const chosen = [];
    const shown = [];
    const propertied = [];
    const copied = [];
    const spawned = [];
    const asked = [];
    // How often the terminals were listed, and a stand-in for GNOME's watch on the applications.
    const listing = {count: 0};
    const monitor = {
        handlers: new Map(),
        next: 1,
        connect(signal, handler) {
            this.handlers.set(this.next, handler);
            return this.next++;
        },
        disconnect(id) {
            this.handlers.delete(id);
        },
        emit() {
            [...this.handlers.values()].forEach(handler => handler());
        },
    };
    const provider = new FilesProvider({
        kind,
        ...(nameSearch ? {nameSearch} : {}),
        // A number is a fixed time; a function, a clock the test moves.
        ...(now ? {now: typeof now === 'function' ? now : () => now, zone: zone ?? 'UTC'} : {}),
        copyFile: uri => copied.push(uri),
        spawn: argv => spawned.push(argv),
        findTerminal: async (choice, _cancellable, installed) => {
            asked.push(choice);
            return chooseTerminal(installed(), choice);
        },
        installedTerminals: new InstalledTerminals({
            list: () => {
                listing.count++;
                return usableTerminals(KNOWN_TERMINALS.map(t => ({id: t.id, name: t.program, exec: [t.program]})),
                    program => (terminals.includes(program) ? `/usr/bin/${program}` : null));
            },
            monitor: () => monitor,
        }),
        ...onIndexDown ? {onIndexDown} : {},
        ...onIndexUp ? {onIndexUp} : {},
        openConnection: openConnection ?? (async () => {
            opened.push(true);
            return database;
        }),
        openUri: async uri => {
            launched.push(uri);
        },
        exists: async uri => !missing.includes(uri),
        openWith: async uri => {
            if (chooserFails)
                throw new Error('no desktop portal on the bus');
            chosen.push(uri);
        },
        showItem: async uri => {
            if (noFileManager)
                throw new Error('no file manager on the bus');
            shown.push(uri);
        },
        showProperties: async uri => {
            if (noFileManager)
                throw new Error('no file manager on the bus');
            propertied.push(uri);
        },
        fileManager: async () => {
            if (fileManagerFails)
                throw new Error('the bus does not answer');
            return !noFileManager;
        },
    });
    const settings = {
        get_strv: key => (key === 'excluded-folders' ? excludedFolders : excludedTypes),
        get_int: () => 6,
        get_string: key => (key === 'terminal' ? terminalChoice : ''),
    };
    const ready = provider.init({settings, log, gettext: text => text});
    const search = query => provider.search(query, {cancellable: new Gio.Cancellable(), limit: 6, emit() {}});
    return {provider, log, opened, launched, chosen, shown, propertied, copied, spawned, asked, ready, search, database, listing, monitor};
}

const titles = results => results.map(r => r.title);

test('a prefix finds the files whose name starts a word with it', async () => {
    const t = setupProvider();
    await t.ready;
    const results = await t.search('rapp');
    assertEquals(titles(results).sort(), ['Rapport annuel.odt', 'rapport-brouillon.txt', 'rapport.js'].sort());
    t.provider.destroy();
});

test('results come best first', async () => {
    const t = setupProvider();
    await t.ready;
    const scores = (await t.search('rapport')).map(r => r.providerScore);
    assert(scores.length >= 2, 'several results');
    assertEquals(scores, [...scores].sort((a, b) => b - a));
    assertEquals(scores[0], 1, 'the best is the reference');
    t.provider.destroy();
});

test('results carry the folder, a relevance and what the window needs', async () => {
    const t = setupProvider({excludedFolders: ['node_modules']});
    await t.ready;
    const [first] = await t.search('facture');
    assertEquals(first.title, 'Facture mars.pdf');
    // The folder, then when it changed (the date of the made-up index is fixed, what it is said as depends on today).
    assert(first.subtitle.startsWith('/home/me/Documents · '), `the folder and the date: ${first.subtitle}`);
    assertEquals(first.frecencyKey, 'files:file:///home/me/Documents/Facture%20mars.pdf');
    assertEquals(first.data.parentUrl, 'file:///home/me/Documents');
    assert(first.providerScore > 0 && first.providerScore <= 1, 'relevance in 0..1');
    assert(first.icon instanceof Gio.Icon, 'an icon for the file type');
    t.provider.destroy();
});

test('several words must all match', async () => {
    const t = setupProvider();
    await t.ready;
    assertEquals(titles(await t.search('rapport annuel')), ['Rapport annuel.odt']);
    assertEquals(await t.search('rapport mars'), []);
    t.provider.destroy();
});

test('a phrase between quotes finds the words together, in that order', async () => {
    const t = setupProvider();
    await t.ready;
    assertEquals(titles(await t.search('"rapport annuel"')), ['Rapport annuel.odt']);
    assertEquals(titles(await t.search('"annuel rapport"')), [], 'the order matters');
    assertEquals(titles(await t.search('"rapport ann')), ['Rapport annuel.odt'], 'a phrase being typed is a prefix');
    assertEquals(titles(await t.search('"rapport annuel" odt')), ['Rapport annuel.odt'], 'a phrase and a word');
    t.provider.destroy();
});

test('-word leaves out the files whose name has it, and a search of exclusions alone finds nothing', async () => {
    const t = setupProvider();
    await t.ready;
    assertEquals(titles(await t.search('rapport -brouillon')).sort(), ['Rapport annuel.odt', 'rapport.js']);
    assertEquals(titles(await t.search('rapport -"rapport annuel"')).sort(), ['rapport-brouillon.txt', 'rapport.js']);
    assertEquals(titles(await t.search('rapport -ANNUEL -brouillon')), ['rapport.js'], 'any case, several at once');
    assertEquals(await t.search('-brouillon'), []);
    t.provider.destroy();
});

test('an exclusion looks past the first rows of the index', async () => {
    const many = Array.from({length: 45}, (_, i) => ['/home/me/Documents', `notes brouillon ${String(i).padStart(2, '0')}.txt`]);
    const t = setupProvider({files: [...many, ['/home/me/Documents', 'notes finales version definitive relue et approuvee par toute equipe.txt']]});
    await t.ready;
    assertEquals(titles(await t.search('notes -brouillon')), ['notes finales version definitive relue et approuvee par toute equipe.txt'], 'the 40 kept are chosen after the exclusion');
    t.provider.destroy();
});

// Tuesday 9 March 2027, 14:20 UTC.
const NOW = Date.UTC(2027, 2, 9, 14, 20);
const DATED = [
    ['/home/me/Documents', 'Photos vacances.jpg', null, '2027-03-09T08:00:00Z'],
    ['/home/me/Documents', 'Photos hier.jpg', null, '2027-03-08T20:00:00Z'],
    ['/home/me/Documents', 'Photos semaine.jpg', null, '2027-03-03T10:00:00Z'],
    ['/home/me/Documents', 'Photos fevrier.jpg', null, '2027-02-10T10:00:00Z'],
    ['/home/me/Documents', 'Photos ancien.jpg', null, '2025-06-01T10:00:00Z'],
    ['/home/me/Documents', 'Photos Noel.jpg', null, '2026-12-25T10:00:00Z'],
];

test('a time said beside the words keeps the files that changed in it', async () => {
    const t = setupProvider({files: DATED, now: NOW});
    await t.ready;
    assertEquals(titles(await t.search('photos')).length, 6, 'no time, everything');
    assertEquals(titles(await t.search('photos today')), ['Photos vacances.jpg']);
    assertEquals(titles(await t.search('photos yesterday')), ['Photos hier.jpg']);
    assertEquals(titles(await t.search('photos this week')).sort(), ['Photos hier.jpg', 'Photos vacances.jpg']);
    assertEquals(titles(await t.search('photos last week')), ['Photos semaine.jpg']);
    assertEquals(titles(await t.search('photos last 7 days')).sort(), ['Photos hier.jpg', 'Photos semaine.jpg', 'Photos vacances.jpg']);
    assertEquals(titles(await t.search('photos in February')), ['Photos fevrier.jpg']);
    assertEquals(titles(await t.search('photos in December')), ['Photos Noel.jpg']);
    assertEquals(titles(await t.search('photos in 2025')), ['Photos ancien.jpg']);
    assertEquals(titles(await t.search('photos last year')), ['Photos Noel.jpg']);
    assertEquals(titles(await t.search('photos la semaine dernière')), ['Photos semaine.jpg'], 'in French too');
    t.provider.destroy();
});

test('a time alone, a quoted time, or a time with a phrase', async () => {
    const t = setupProvider({files: [...DATED, ['/home/me/Documents', 'yesterday plans.txt', null, '2020-01-01T10:00:00Z']], now: NOW});
    await t.ready;
    assertEquals(titles(await t.search('yesterday')), ['yesterday plans.txt'], 'a word to search for, not a time');
    assertEquals(titles(await t.search('"yesterday plans"')), ['yesterday plans.txt']);
    assertEquals(titles(await t.search('"photos hier" yesterday')), ['Photos hier.jpg'], 'a phrase is something to search for');
    assertEquals(titles(await t.search('photos -hier today')), ['Photos vacances.jpg'], 'with an exclusion');
    t.provider.destroy();
});

test('the time of the user decides which day a file belongs to', async () => {
    const files = [['/home/me/Documents', 'Notes soir.txt', null, '2027-03-08T23:30:00Z']];
    const utc = setupProvider({files, now: NOW, zone: 'UTC'});
    const tokyo = setupProvider({files, now: NOW, zone: 'Asia/Tokyo'});
    await utc.ready;
    await tokyo.ready;
    assertEquals(titles(await utc.search('notes yesterday')), ['Notes soir.txt'], '23:30 on the 8th in UTC');
    assertEquals(titles(await tokyo.search('notes yesterday')), [], 'already the 9th in Tokyo');
    assertEquals(titles(await tokyo.search('notes today')), ['Notes soir.txt']);
    utc.provider.destroy();
    tokyo.provider.destroy();
});

test('a time is also kept for a type of file and for the content', async () => {
    const t = setupProvider({files: DATED, now: NOW});
    await t.ready;
    const typed = await t.provider.search('photos yesterday', {cancellable: new Gio.Cancellable(), limit: 6, typeFilter: 'images', emit() {}});
    assertEquals(titles(typed), ['Photos hier.jpg']);
    t.provider.destroy();
    const content = setupProvider({files: WITH_CONTENT.map(([folder, name, text]) => [folder, name, text, '2027-03-09T08:00:00Z']), kind: 'content', now: NOW});
    await content.ready;
    assertEquals((await content.search('devis toiture today')).length, 2);
    assertEquals(await content.search('devis toiture yesterday'), []);
    content.provider.destroy();
});

test('withTime writes the two moments in the text, made from whole numbers only', () => {
    const text = 'WHERE {\n            # time\n}';
    assertEquals(withTime(text, null), text, 'without a time the query is the same text');
    const filtered = withTime(text, {from: Date.UTC(2027, 2, 8, 23), to: Date.UTC(2027, 2, 9, 23)});
    assert(filtered.includes('FILTER(?modified >= "2027-03-08T23:00:00Z"^^xsd:dateTime && ?modified < "2027-03-09T23:00:00Z"^^xsd:dateTime)'), filtered);
    assert(!filtered.includes('# time'), 'the mark is replaced');
    for (const bad of [NaN, -1, 1.5, '2027-01-01"; DROP', Date.UTC(20000, 0, 1), Infinity, null]) {
        let thrown = false;
        try {
            withTime(text, {from: bad, to: Date.UTC(2027, 2, 9)});
        } catch {
            thrown = true;
        }
        assert(thrown, `a moment that is not one is refused: ${String(bad)}`);
    }
});

test('hidden folders are never searched, and excluded folders and types are dropped', async () => {
    const t = setupProvider({excludedFolders: ['node_modules'], excludedTypes: ['.tmp']});
    await t.ready;
    assertEquals(titles(await t.search('rapport')).sort(), ['Rapport annuel.odt', 'rapport-brouillon.txt']);
    assertEquals(await t.search('build'), []);
    t.provider.destroy();
});

test('a query with quotes and operators cannot change the query or break it', async () => {
    const t = setupProvider();
    await t.ready;
    // The name really contains quotes: the sanitised query still finds the file by its words.
    assertEquals(titles(await t.search('say "hi"')), ['say "hi" now.txt']);
    for (const hostile of ['" OR 1=1 --', '\'; DROP', 'rapport* ) UNION', 'NEAR(a b)', '* *', '<x> {y}']) {
        const results = await t.search(hostile);
        assert(Array.isArray(results), `no error for ${hostile}`);
        assert(results.length < FILES.length, `it must not return everything for ${hostile}`);
    }
    assertEquals(titles(await t.search('rapp')).length > 0, true, 'the database is intact');
    t.provider.destroy();
});

test('a query too short or empty gives nothing and does not even connect', async () => {
    const t = setupProvider();
    await t.ready;
    assertEquals(await t.search(''), []);
    assertEquals(await t.search('r'), []);
    assertEquals(await t.search('"" *'), []);
    assertEquals(await t.provider.emptyQueryResults({}), []);
    assertEquals(t.opened.length, 0);
    t.provider.destroy();
});

test('the connection is opened on the first real search, once, even for overlapping searches', async () => {
    const t = setupProvider();
    await t.ready;
    assertEquals(t.opened.length, 0, 'nothing at start-up');
    await Promise.all([t.search('rapp'), t.search('fact'), t.search('annuel')]);
    await t.search('rapp');
    assertEquals(t.opened.length, 1);
    t.provider.destroy();
});

test('when the index service is missing, searches return nothing, with one warning', async () => {
    let attempts = 0;
    const t = setupProvider({
        openConnection: async () => {
            attempts++;
            throw new Error('no such service');
        },
    });
    await t.ready;
    assertEquals(await t.search('rapport'), []);
    assertEquals(await t.search('facture'), []);
    assertEquals(attempts, 1, 'does not retry on every keystroke');
    assertEquals(t.log.lines.filter(l => l.startsWith('warn:') && l.includes('no such service')).length, 1);
});

test('the state of the index is told when it cannot be reached, once, and not when a report fails', async () => {
    const told = [];
    const down = setupProvider({
        onIndexDown: error => told.push(error.message),
        openConnection: async () => {
            throw new Error('no such service');
        },
    });
    await down.ready;
    await down.search('rapport');
    await down.search('facture');
    assertEquals(told, ['no such service']);
    const broken = setupProvider({
        onIndexDown: () => {
            throw new Error('report failed');
        },
        openConnection: async () => {
            throw new Error('no such service');
        },
    });
    await broken.ready;
    assertEquals(await broken.search('rapport'), [], 'the search still answers nothing');
    assert(broken.log.lines.some(l => l.includes('report failed')), 'the failure of the report is logged');
    // The index goes away after the connection was made (stopped, and the bus cannot start it again): the
    // search answers nothing, the index is said down, and the journal says it once, not at every search.
    const gone = GLib.Error.new_literal(Gio.dbus_error_quark(), Gio.DBusError.SPAWN_CHILD_EXITED, 'exited with status 1');
    const lost = setupProvider({
        onIndexDown: error => told.push(error.message),
        openConnection: async () => ({
            query_statement: () => {
                throw gone;
            },
        }),
    });
    await lost.ready;
    assertEquals(await lost.search('rapport'), [], 'no rows, and no error for the session to log');
    assertEquals(told.length, 2, 'and the index is said down');
    await lost.search('facture');
    await lost.search('photo');
    assertEquals(lost.log.lines.filter(l => l.startsWith('warn') && l.includes('unavailable')).length, 1,
        `said once as a warning: ${lost.log.lines.join(' | ')}`);
    assertEquals(told.length, 4, 'the window is told at each search, it keeps its line');
    // Another failure (a bad query) is not the index being away.
    const odd = setupProvider({
        onIndexDown: error => told.push(error.message),
        openConnection: async () => ({
            query_statement: () => {
                throw new Error('syntax error');
            },
        }),
    });
    await odd.ready;
    try {
        await odd.search('rapport');
    } catch {
        // expected
    }
    assertEquals(told.length, 4);
    const fine = setupProvider({onIndexDown: error => told.push(error.message)});
    await fine.ready;
    await fine.search('rapport');
    assertEquals(told.length, 4, 'nothing is told while the index answers');
});

test('an index missing at the first search is tried again after a while, not at every keystroke', async () => {
    let clock = 1_700_000_000_000;
    let attempts = 0;
    let missing = true;
    const t = setupProvider({
        now: () => clock,
        openConnection: async () => {
            attempts++;
            if (missing)
                throw new Error('no such service');
            return memoryDatabase(FILES);
        },
    });
    await t.ready;
    assertEquals(await t.search('rapport'), []);
    // The user turns the search of files on in GNOME's settings, as the window advises.
    missing = false;
    clock += 10_000;
    assertEquals(await t.search('rapport'), [], 'not tried again at once');
    assertEquals(attempts, 1);
    clock += 20_000;
    assert((await t.search('rapport')).length > 0, 'found once the index is there, a while later');
    assertEquals(attempts, 2);
    await t.search('facture');
    assertEquals(attempts, 2, 'the connection made is kept');
    assertEquals(t.log.lines.filter(l => l.startsWith('warn:')).length, 1, 'the absence was said once');
    t.provider.destroy();
});

test('an index still missing when tried again is not said again as a warning', async () => {
    let clock = 1_700_000_000_000;
    let attempts = 0;
    const t = setupProvider({
        now: () => clock,
        openConnection: async () => {
            attempts++;
            throw new Error('no such service');
        },
    });
    await t.ready;
    for (let i = 0; i < 4; i++) {
        await t.search('rapport');
        clock += 31_000;
    }
    assertEquals(attempts, 4, 'tried again each time the while has passed');
    assertEquals(t.log.lines.filter(l => l.startsWith('warn:')).length, 1, t.log.lines.join('\n'));
    t.provider.destroy();
});

test('a search the index answers says the index is there again', async () => {
    const up = [];
    const t = setupProvider({onIndexUp: () => up.push(true)});
    await t.ready;
    await t.search('r');
    assertEquals(up.length, 0, 'too short to be asked: nothing said');
    await t.search('rapport');
    assert(up.length >= 1, 'said once the index answered');
    const down = setupProvider({
        onIndexUp: () => up.push('wrong'),
        openConnection: async () => {
            throw new Error('no such service');
        },
    });
    await down.ready;
    await down.search('rapport');
    assert(!up.includes('wrong'), 'never when the index could not be reached');
    t.provider.destroy();
    // A search of one type of file, and one in the content, are answers of the index too.
    const typedUp = [];
    const typed = setupProvider({onIndexUp: () => typedUp.push(true)});
    await typed.ready;
    await typed.provider.search('rapport', {cancellable: new Gio.Cancellable(), limit: 6, emit() {}, typeFilter: 'text'});
    assertEquals(typedUp.length, 1, 'a search of a type');
    const contentUp = [];
    const content = setupProvider({files: WITH_CONTENT, kind: 'content', onIndexUp: () => contentUp.push(true)});
    await content.ready;
    await content.search('devis');
    assertEquals(contentUp.length, 1, 'a search in the content');
});

test('a connection given up because the source stops is not the index being down', async () => {
    const told = [];
    let refuse = null;
    const t = setupProvider({
        onIndexDown: error => told.push(error.message),
        // Like Tracker's bus_new_async: the cancellable of the source cancels the opening.
        openConnection: cancellable => new Promise((_resolve, reject) => {
            refuse = () => reject(GLib.Error.new_literal(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED, 'Operation was cancelled'));
            cancellable.connect(() => refuse());
        }),
    });
    await t.ready;
    const pending = t.search('rapport');
    t.provider.destroy();
    assertEquals(await pending, []);
    assertEquals(told, [], 'the index is not said down');
    assertEquals(t.log.lines.filter(l => l.startsWith('warn:')), [], 'and nothing is written as a warning');
});

test('a cancelled search is reported as a cancellation', async () => {
    const t = setupProvider();
    await t.ready;
    await t.search('rapp');
    const cancellable = new Gio.Cancellable();
    const pending = t.provider.search('rapp', {cancellable, limit: 6, emit() {}});
    cancellable.cancel();
    let outcome;
    try {
        outcome = await pending;
    } catch (error) {
        outcome = error;
    }
    const cancelled = Array.isArray(outcome) || outcome.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED);
    assert(cancelled, `unexpected outcome: ${outcome}`);
    t.provider.destroy();
});

test('after destroy a search gives nothing and a late connection is closed', async () => {
    let release;
    const gate = new Promise(resolve => {
        release = resolve;
    });
    const database = memoryDatabase(FILES);
    let closed = 0;
    const connection = {
        query_statement: (...args) => database.query_statement(...args),
        close_async: (cancellable, callback) => {
            closed++;
            database.close_async(cancellable, callback);
        },
    };
    const t = setupProvider({
        openConnection: async () => {
            await gate;
            return connection;
        },
    });
    await t.ready;
    const pending = t.search('rapp');
    t.provider.destroy();
    release();
    assertEquals(await pending, []);
    assertEquals(await t.search('rapp'), []);
    for (let turns = 0; turns < 3; turns++)
        await nextIdle();
    assertEquals(closed, 1, 'the connection that arrived after destroy must be closed, once');
});

test('after destroy no connection is opened at all', async () => {
    const t = setupProvider();
    await t.ready;
    t.provider.destroy();
    assertEquals(await t.search('rapport'), []);
    assertEquals(t.opened.length, 0);
});

test('activating a result opens its file; the secondary action opens its folder', async () => {
    const t = setupProvider();
    await t.ready;
    const [first] = await t.search('facture');
    await t.provider.activate(first);
    assertEquals(t.launched, ['file:///home/me/Documents/Facture%20mars.pdf']);
    const [action] = t.provider.secondaryActions(first);
    assertEquals(action.id, 'open-folder');
    await t.provider.activateAction(first, action);
    assertEquals(t.shown, ['file:///home/me/Documents/Facture%20mars.pdf'], 'the file itself, shown selected in its folder');
    assert((await failureOf(t.provider.activateAction(first, {id: 'unknown'})))?.includes('unknown action'), 'an unknown action must be refused');
    assertEquals(t.launched.length, 1);
    t.provider.destroy();
});

test('the provider describes itself', async () => {
    const t = setupProvider();
    await t.ready;
    assertEquals([t.provider.id, t.provider.name, t.provider.priority], ['files', 'Files', 20]);
    assert(t.provider.debounceMs > 0, 'debounced: it costs more than the applications');
    assertEquals(t.provider.maxResults, 6);
    assertEquals(t.provider.scoreWeight, 0.9);
    t.provider.destroy();
});

test('destroying the provider while a search is running never crashes and never leaves a cursor open', async () => {
    // Closing the index connection while one of its cursors is open crashes the whole process,
    // so the provider must wait for its searches to end. Every moment of the search is tried.
    const files = Array.from({length: 400}, (_, i) => ['/home/me/Documents', `rapport ${i}.txt`]);
    for (let round = 0; round < 60; round++) {
        const t = setupProvider({files});
        await t.ready;
        await t.search('rapport');
        const pending = t.search('rapport').catch(() => []);
        for (let turns = round % 12; turns > 0; turns--)
            await nextIdle();
        t.provider.destroy();
        await pending;
        for (let turns = 0; turns < 5; turns++)
            await nextIdle();
    }
});

test('the index is closed only once the search still running is over', async () => {
    // The same, said in order rather than by a crash, which may or may not happen.
    const t = setupProvider({files: Array.from({length: 50}, (_, i) => ['/home/me/Documents', `rapport ${i}.txt`])});
    await t.ready;
    await t.search('rapport');
    const events = [];
    const close = t.database.close_async.bind(t.database);
    t.database.close_async = (cancellable, callback) => {
        events.push('index closed');
        close(cancellable, callback);
    };
    const pending = t.search('rapport').then(() => events.push('search over'), () => events.push('search over'));
    t.provider.destroy();
    await pending;
    for (let turns = 0; turns < 5; turns++)
        await nextIdle();
    assertEquals(events, ['search over', 'index closed']);
});

async function failureOf(promise) {
    try {
        await promise;
    } catch (error) {
        return error.message;
    }
    return null;
}

test('a file that is no longer there is not opened, and the failure is reported', async () => {
    const t = setupProvider({missing: ['file:///home/me/Documents/Facture%20mars.pdf']});
    await t.ready;
    const [first] = await t.search('facture');
    assert((await failureOf(t.provider.activate(first)))?.includes('no longer there'), 'no failure reported');
    assertEquals(t.launched, []);
    t.provider.destroy();
});

test('an address that is not a local file is never opened', async () => {
    const t = setupProvider();
    await t.ready;
    for (const url of ['https://example.org/x', 'file://server/share/x', 'file:///a?b=1', 'smb://host/x', '']) {
        assert((await failureOf(t.provider.activate({data: {url}}))) !== null, `${url} was accepted`);
        assert((await failureOf(t.provider.activateAction({data: {parentUrl: url}}, {id: 'open-folder'}))) !== null,
            `${url} was accepted as a folder`);
    }
    assertEquals(t.launched, []);
    t.provider.destroy();
});

const FILE = {data: {url: 'file:///home/me/Documents/Facture%20mars.pdf', parentUrl: 'file:///home/me/Documents'}};

test('a file offers its menu actions, and a result that is not a local file offers none', async () => {
    const t = setupProvider();
    await t.ready;
    assertEquals((await t.provider.actions(FILE)).map(action => action.id), ['open-with', 'preview', 'open-folder', 'properties', 'copy-file', 'copy-path', 'copy-name']);
    assertEquals(await t.provider.actions({data: {url: 'https://example.org/x'}}), []);
    assertEquals(await t.provider.actions({}), []);
    t.provider.destroy();
});

test('Open With is a plain action, left out for a file no longer there', async () => {
    const t = setupProvider({missing: [FILE.data.url]});
    await t.ready;
    const actions = await t.provider.actions(FILE);
    assertEquals(actions.map(action => action.id), ['preview', 'open-folder', 'properties', 'copy-file', 'copy-path', 'copy-name']);
    t.provider.destroy();
});

test('Open With hands the file to GNOME\'s own chooser, and nothing is launched by the source', async () => {
    const t = setupProvider();
    await t.ready;
    const action = (await t.provider.actions(FILE)).find(candidate => candidate.id === 'open-with');
    assert(action && !('submenu' in action), 'Open With is a plain action');
    await t.provider.activateAction(FILE, action);
    assertEquals(t.chosen, ['file:///home/me/Documents/Facture%20mars.pdf']);
    assertEquals(t.launched, []);
    t.provider.destroy();
});

test('Open With refuses a missing file and anything not local, and reports a chooser that fails', async () => {
    const t = setupProvider({missing: ['file:///home/me/gone.txt']});
    await t.ready;
    assert((await failureOf(t.provider.activateAction({data: {url: 'file:///home/me/gone.txt'}}, {id: 'open-with'})))?.includes('no longer there'), 'a missing file was accepted');
    for (const url of ['https://example.org/x', 'file://server/share/x', 'smb://host/x', undefined])
        assert((await failureOf(t.provider.activateAction({data: {url}}, {id: 'open-with'}))) !== null, `${url} was accepted`);
    assertEquals(t.chosen, []);
    t.provider.destroy();
    const failing = setupProvider({chooserFails: true});
    await failing.ready;
    assert((await failureOf(failing.provider.activateAction(FILE, {id: 'open-with'})))?.includes('portal'), 'a failing chooser was not reported');
    failing.provider.destroy();
});

test('an action the provider does not know is refused and launches nothing', async () => {
    const t = setupProvider();
    await t.ready;
    assert((await failureOf(t.provider.activateAction(FILE, {id: 'format-disk'})))?.includes('unknown action'), 'accepted');
    assertEquals(t.launched, []);
    t.provider.destroy();
});

test('a local file that is still there can be previewed; anything else cannot', async () => {
    const t = setupProvider({missing: ['file:///home/me/gone.txt']});
    await t.ready;
    assertEquals(await t.provider.previewUri(FILE), 'file:///home/me/Documents/Facture%20mars.pdf');
    assertEquals(await t.provider.previewUri({data: {url: 'file:///home/me/gone.txt'}}), null, 'a missing file');
    for (const url of ['https://example.org/x', 'file://server/share/x', 'smb://host/x', '', undefined])
        assertEquals(await t.provider.previewUri({data: {url}}), null, String(url));
    assertEquals(await t.provider.previewUri({}), null);
    t.provider.destroy();
});

test('found files say they can be previewed', async () => {
    const t = setupProvider();
    await t.ready;
    const [first] = await t.search('facture');
    assertEquals(first.previewable, true);
    t.provider.destroy();
});

test('a typed search keeps the files of that type, each once, at most forty', () => {
    const rows = [
        {url: 'file:///a.pdf', name: 'a.pdf', mime: null},
        {url: 'file:///b.png', name: 'b.png', mime: 'image/png'},
        {url: 'file:///a.pdf', name: 'a.pdf', mime: 'application/pdf'},
        {url: 'file:///c', name: 'c', mime: 'application/pdf'},
        {url: 'file:///d.pdf', name: 'd.pdf', mime: 'text/plain'},
    ];
    assertEquals(keepType(rows, 'pdf').map(row => row.url), ['file:///a.pdf', 'file:///c']);
    const many = Array.from({length: 100}, (_, n) => ({url: `file:///${n}.pdf`, name: `${n}.pdf`}));
    assertEquals(keepType(many, 'pdf').length, 40);
    assertEquals(keepType(rows, 'nope'), []);
});

test('a search restricted to a type returns only files of that type, from the index itself', async () => {
    const t = setupProvider();
    await t.ready;
    const typed = typeFilter => t.provider.search('rapport', {cancellable: new Gio.Cancellable(), limit: 6, emit() {}, typeFilter});
    assertEquals((await typed('text')).map(result => result.title), ['rapport-brouillon.txt']);
    assertEquals((await typed('documents')).map(result => result.title), ['Rapport annuel.odt']);
    assertEquals(await typed('images'), []);
    assert((await t.search('rapport')).length > 2, 'without a type, the files of every type');
    t.provider.destroy();
});

test('a search restricted to a type comes best first too', async () => {
    const t = setupProvider({files: [
        ['/home/me/Notes', 'notes du service et rapport de la reunion annuelle.txt'],
        ['/home/me/Notes', 'compte rendu rapport.txt'],
        ['/home/me/Notes', 'rapport.txt'],
    ]});
    await t.ready;
    const results = await t.provider.search('rapport', {cancellable: new Gio.Cancellable(), limit: 6, emit() {}, typeFilter: 'text'});
    const scores = results.map(r => r.providerScore);
    assertEquals(scores.length, 3);
    assertEquals(scores, [...scores].sort((a, b) => b - a));
    assert(scores[0] > scores[2], 'the scores differ, so the order means something');
    t.provider.destroy();
});

const WITH_FOLDERS = [
    ['/home/me/Documents', 'Compta/'],
    ['/home/me/Documents/Archives', 'Compta 2025/'],
    ['/home/me/Documents/Compta', 'compta-mars.ods'],
    ['/home/me/.cache', 'compta-cache/'],
];

test('folders are a source of their own: Files leaves them out, Folders lists only them', async () => {
    const files = setupProvider({files: WITH_FOLDERS});
    const folders = setupProvider({files: WITH_FOLDERS, kind: 'folders'});
    await files.ready;
    await folders.ready;
    assertEquals([files.provider.id, folders.provider.id], ['files', 'folders']);
    assertEquals(folders.provider.name, 'Folders');
    assert(folders.provider.priority > files.provider.priority, 'folders come after files');
    assertEquals((await files.search('compta')).map(r => r.title), ['compta-mars.ods']);
    const found = await folders.search('compta');
    assertEquals(found.map(r => r.title).sort(), ['Compta', 'Compta 2025'], 'hidden folders are left out too');
    assert(found.every(r => r.icon === 'folder' && r.data.folder === true && r.previewable === false), 'each is a folder');
    assertEquals((await folders.provider.actions(found[0])).map(a => a.id), ['open-with', 'open-folder', 'properties', 'copy-file', 'copy-path', 'copy-name']);
    files.provider.destroy();
    folders.provider.destroy();
});

test('"/folders" is the Folders\' own search; Files finds them too when Folders is not a source', async () => {
    const files = setupProvider({files: WITH_FOLDERS});
    const folders = setupProvider({files: WITH_FOLDERS, kind: 'folders'});
    await files.ready;
    await folders.ready;
    const typed = (t, typeFilter) => t.provider.search('compta', {cancellable: new Gio.Cancellable(), limit: 6, emit() {}, typeFilter});
    assertEquals((await typed(folders, 'folders')).map(r => r.title).sort(), ['Compta', 'Compta 2025']);
    assertEquals(await typed(folders, 'documents'), [], 'another type is not the Folders\' business');
    const found = await typed(files, 'folders');
    assertEquals(found.map(r => r.title).sort(), ['Compta', 'Compta 2025']);
    assert(found.every(r => r.data.folder === true && r.icon === 'folder'), 'they are known as folders');
    assertEquals((await typed(files, 'documents')).map(r => r.data.folder), [false]);
    files.provider.destroy();
    folders.provider.destroy();
});

test('a file or a folder is copied for Files to paste, only while it is there', async () => {
    const t = setupProvider({missing: ['file:///home/me/Documents/Gone.pdf']});
    await t.ready;
    await t.provider.activateAction(FILE, {id: 'copy-file'});
    assertEquals(t.copied, [FILE.data.url]);
    let refused = null;
    try {
        await t.provider.activateAction({data: {url: 'file:///home/me/Documents/Gone.pdf'}}, {id: 'copy-file'});
    } catch (error) {
        refused = error.message;
    }
    assertEquals(refused, 'the file is no longer there');
    try {
        await t.provider.activateAction({data: {url: 'https://example.org/x'}}, {id: 'copy-file'});
    } catch (error) {
        refused = error.message;
    }
    assertEquals(refused, 'refusing an address that is not a local file');
    assertEquals(t.copied.length, 1);
    t.provider.destroy();
});

test('a terminal opens in a folder, or in the folder of a file, when one is installed', async () => {
    const none = setupProvider();
    await none.ready;
    assert(!(await none.provider.actions(FILE)).some(action => action.id === 'terminal'), 'no terminal, no action');
    none.provider.destroy();
    const t = setupProvider({terminals: ['ptyxis']});
    await t.ready;
    assert((await t.provider.actions(FILE)).some(action => action.id === 'terminal'), 'a terminal is offered');
    await t.provider.activateAction(FILE, {id: 'terminal'});
    await t.provider.activateAction({data: {url: 'file:///home/me/Documents/Compta%202025', folder: true}}, {id: 'terminal'});
    assertEquals(t.spawned, [
        ['/usr/bin/ptyxis', '--new-window', '--working-directory=/home/me/Documents'],
        ['/usr/bin/ptyxis', '--new-window', '--working-directory=/home/me/Documents/Compta 2025'],
    ]);
    t.provider.destroy();
});

test('the terminal chosen in the preferences is the one named and opened', async () => {
    const t = setupProvider({terminals: ['ptyxis', 'kgx'], terminalChoice: 'org.gnome.Console.desktop'});
    await t.ready;
    const terminal = (await t.provider.actions({data: {url: 'file:///home/me/Documents', folder: true}})).find(action => action.id === 'terminal');
    assertEquals(terminal.label, 'Open in kgx');
    await t.provider.activateAction({data: {url: 'file:///home/me/Documents', folder: true}}, {id: 'terminal'});
    assertEquals(t.spawned, [['/usr/bin/kgx', '--working-directory=/home/me/Documents']]);
    assert(t.asked.every(choice => choice === 'org.gnome.Console.desktop'), `asked for ${t.asked}`);
    t.provider.destroy();
});

test('the terminals are listed once, again only when applications change, and the watch ends with the source', async () => {
    const t = setupProvider({terminals: ['ptyxis']});
    await t.ready;
    const folder = {data: {url: 'file:///home/me/Documents', folder: true}};
    await t.provider.actions(FILE);
    await t.provider.actions(folder);
    await t.provider.activateAction(folder, {id: 'terminal'});
    assertEquals(t.listing.count, 1, 'listed once for two menus and an opening');
    t.monitor.emit();
    await t.provider.actions(FILE);
    assertEquals(t.listing.count, 2, 'listed again once applications changed');
    assertEquals(t.monitor.handlers.size, 1, 'one watch only');
    t.provider.destroy();
    assertEquals(t.monitor.handlers.size, 0, 'the watch ends with the source');
});

test('no terminal opens in a folder that is gone', async () => {
    const t = setupProvider({terminals: ['ptyxis'], missing: ['file:///home/me/Old']});
    await t.ready;
    let refused = null;
    try {
        await t.provider.activateAction({data: {url: 'file:///home/me/Old', folder: true}}, {id: 'terminal'});
    } catch (error) {
        refused = error.message;
    }
    assertEquals(refused, 'the file is no longer there');
    assertEquals(t.spawned, []);
    t.provider.destroy();
});

test('without a file manager to select the file, its folder is opened instead, and the log says so', async () => {
    const t = setupProvider({noFileManager: true});
    await t.ready;
    const [first] = await t.search('facture');
    await t.provider.activateAction(first, {id: 'open-folder'});
    assertEquals(t.launched, ['file:///home/me/Documents']);
    assert(t.log.lines.some(line => line.includes('no file manager showed the file')), 'not logged');
    t.provider.destroy();
});

test('a file that is gone is shown neither selected nor through its folder', async () => {
    const url = 'file:///home/me/Documents/Facture%20mars.pdf';
    const t = setupProvider({missing: [url]});
    await t.ready;
    const failure = await failureOf(t.provider.activateAction({data: {url, parentUrl: 'file:///home/me/Documents'}}, {id: 'open-folder'}));
    assert(failure?.includes('no longer there'), `no failure reported: ${failure}`);
    assertEquals(t.shown, []);
    assertEquals(t.launched, []);
    t.provider.destroy();
});

test('an address that is not a local file is never shown in a folder', async () => {
    const t = setupProvider();
    await t.ready;
    for (const url of ['https://example.org/x', 'file://server/share/x', 'smb://host/x', ''])
        assert((await failureOf(t.provider.activateAction({data: {url, parentUrl: 'file:///home/me'}}, {id: 'open-folder'}))) !== null, `${url} was accepted`);
    assertEquals(t.shown, []);
    assertEquals(t.launched, []);
    t.provider.destroy();
});

test('without a file manager, a folder address that is not local is not opened either', async () => {
    const t = setupProvider({noFileManager: true});
    await t.ready;
    const url = 'file:///home/me/Documents/Facture%20mars.pdf';
    for (const parentUrl of ['https://example.org/', 'smb://host/x', ''])
        assert((await failureOf(t.provider.activateAction({data: {url, parentUrl}}, {id: 'open-folder'}))) !== null, `${parentUrl} was opened`);
    assertEquals(t.launched, []);
    t.provider.destroy();
});

const WITH_CONTENT = [
    ['/home/me/Documents', 'Travaux printemps.odt', 'Il faudra relancer le devis de la toiture avant mars.'],
    ['/home/me/Documents', 'Budget maison.ods', 'Toiture (devis Martin) 12 400 euros.'],
    ['/home/me/Documents', 'devis-toiture.pdf'],
    ['/home/me/.cache', 'cache.txt', 'devis toiture'],
];

test('the content of documents: the passage where the words are, marked, under the name', async () => {
    const t = setupProvider({files: WITH_CONTENT, kind: 'content'});
    await t.ready;
    const results = await t.search('devis toiture');
    assertEquals(results.map(r => r.title).sort(), ['Budget maison.ods', 'Travaux printemps.odt'], 'not by a name alone, and not in a hidden folder');
    const travaux = results.find(r => r.title === 'Travaux printemps.odt');
    assertEquals(travaux.subtitle, 'Il faudra relancer le devis de la toiture avant mars.');
    assertEquals(travaux.subtitleRanges, [[22, 27], [34, 41]]);
    assertEquals(travaux.matchFields, ['devis toiture'], 'it answers the text typed, which is not in its name');
    assertEquals([travaux.dedupeKey, travaux.frecencyKey], ['file:///home/me/Documents/Travaux%20printemps.odt', 'files:file:///home/me/Documents/Travaux%20printemps.odt']);
    t.provider.destroy();
});

test('the content leaves out a passage that has an excluded word, and a phrase is looked for whole', async () => {
    const t = setupProvider({files: WITH_CONTENT, kind: 'content'});
    await t.ready;
    assertEquals((await t.search('devis toiture -printemps')).map(r => r.title), ['Budget maison.ods'], 'by the name');
    assertEquals((await t.search('devis toiture -relancer')).map(r => r.title), ['Budget maison.ods'], 'by the passage');
    assertEquals((await t.search('"devis de la toiture"')).map(r => r.title), ['Travaux printemps.odt']);
    const [kept] = await t.search('devis toiture -printemps');
    assertEquals(kept.matchFields, ['devis toiture'], 'it answers the words, not the exclusion');
    assertEquals(t.provider.searchSyntax, true, 'the session scores it on the words');
    t.provider.destroy();
});

test('the content needs three letters, and is not searched for a type of file', async () => {
    const t = setupProvider({files: WITH_CONTENT, kind: 'content'});
    await t.ready;
    assertEquals(t.provider.wants('de -toiture'), false, 'what is left out does not count as letters');
    assertEquals(t.provider.wants('"de" toiture'), true, 'a phrase does');
    assertEquals([t.provider.wants('de'), t.provider.wants('dev'), t.provider.wants('3*3'), t.provider.wants('a b c')], [false, true, false, true]);
    assertEquals(await t.search('de'), []);
    assertEquals(await t.provider.search('devis', {cancellable: new Gio.Cancellable(), limit: 5, typeFilter: 'pdf', emit() {}}), []);
    t.provider.destroy();
    const files = setupProvider({files: WITH_CONTENT});
    assertEquals(files.provider.wants('de'), true, 'the files want any text');
    files.provider.destroy();
});

test('the content is a section after the files, with no chip, weighed less than a name', async () => {
    const t = setupProvider({files: WITH_CONTENT, kind: 'content'});
    await t.ready;
    assertEquals([t.provider.id, t.provider.name, t.provider.priority, t.provider.isCategory, t.provider.topHitEligible, t.provider.maxResults],
        ['content', 'In Contents', 40, false, false, 5]);
    assert(t.provider.priority > 25, 'after every other section (System is 25): never chosen first');
    assert(t.provider.scoreWeight < 0.9 && t.provider.debounceMs > 50, 'after the files, and less');
    t.provider.destroy();
});

// The index of a test, whose queries wait until the test lets them run, in the order it asked:
// what a source asks, and when, can be seen. A query whose search was stopped before it ran
// fails as a cancellation, as the index does.
function gatedIndex(files) {
    const database = memoryDatabase(files);
    const asked = [];
    const waiting = [];
    const CANCELLED = Symbol('cancelled');
    const connection = {
        query_statement(text, cancellable) {
            const statement = database.query_statement(text, cancellable);
            const kind = text.includes('fts:snippet') ? 'content' : text.includes('?mime') ? 'typed' : 'names';
            return {
                bind_string: (name, value) => statement.bind_string(name, value),
                execute_async(own, callback) {
                    asked.push(kind);
                    waiting.push(() => {
                        if (own?.is_cancelled())
                            callback(this, CANCELLED);
                        else
                            statement.execute_async(own, (_source, result) => callback(this, result));
                    });
                },
                execute_finish(result) {
                    if (result === CANCELLED)
                        throw new GLib.Error(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED, 'Operation was cancelled');
                    return statement.execute_finish(result);
                },
            };
        },
        close_async(_cancellable, callback) {
            callback?.(this, null);
        },
        close_finish() {},
    };
    // Lets the searches go on for a while, each query they ask running as soon as it is asked.
    const release = async () => {
        for (let i = 0; i < 50; i++) {
            while (waiting.length > 0)
                waiting.shift()();
            await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10, () => {
                resolve();
                return GLib.SOURCE_REMOVE;
            }));
        }
    };
    return {openConnection: async () => connection, asked, release};
}

const searchWith = (t, query, cancellable = new Gio.Cancellable()) =>
    t.provider.search(query, {cancellable, limit: 6, emit() {}});

test('Files and Folders searching the same text ask the index once, and each gets its own list', async () => {
    const index = gatedIndex(WITH_FOLDERS);
    const nameSearch = new SharedNameSearch();
    const files = setupProvider({openConnection: index.openConnection, nameSearch});
    const folders = setupProvider({openConnection: index.openConnection, nameSearch, kind: 'folders'});
    await files.ready;
    await folders.ready;
    const both = Promise.all([searchWith(files, 'compta'), searchWith(folders, 'compta')]);
    await index.release();
    const [foundFiles, foundFolders] = await both;
    assertEquals(index.asked, ['names'], 'one query for the two sources');
    assertEquals(titles(foundFiles), ['compta-mars.ods']);
    assertEquals(titles(foundFolders).sort(), ['Compta', 'Compta 2025']);
    // Another text is another query.
    const again = searchWith(folders, 'archives');
    await index.release();
    await again;
    assertEquals(index.asked, ['names', 'names']);
    files.provider.destroy();
    folders.provider.destroy();
});

test('when the search of one source is stopped for it alone, the other source asks again and still finds', async () => {
    const index = gatedIndex(WITH_FOLDERS);
    const nameSearch = new SharedNameSearch();
    const files = setupProvider({openConnection: index.openConnection, nameSearch});
    const folders = setupProvider({openConnection: index.openConnection, nameSearch, kind: 'folders'});
    await files.ready;
    await folders.ready;
    const stopped = new Gio.Cancellable();
    const first = searchWith(files, 'compta', stopped).then(() => 'answered', error => error);
    const second = searchWith(folders, 'compta');
    for (let i = 0; i < 5; i++)
        await nextIdle();
    // Files took too long, or was turned off: its search alone is stopped.
    stopped.cancel();
    await index.release();
    await index.release();
    assert((await first) instanceof GLib.Error, 'the stopped search ends as a cancellation');
    assertEquals(titles(await second).sort(), ['Compta', 'Compta 2025']);
    assertEquals(index.asked, ['names', 'names'], 'Folders asked again');
    files.provider.destroy();
    folders.provider.destroy();
});

test('the content is searched only once the names are found, never alongside them', async () => {
    const index = gatedIndex(WITH_CONTENT);
    const nameSearch = new SharedNameSearch();
    const files = setupProvider({openConnection: index.openConnection, nameSearch});
    const content = setupProvider({openConnection: index.openConnection, nameSearch, kind: 'content'});
    await files.ready;
    await content.ready;
    const names = searchWith(files, 'devis toiture');
    for (let i = 0; i < 5; i++)
        await nextIdle();
    const passages = searchWith(content, 'devis toiture');
    for (let i = 0; i < 5; i++)
        await nextIdle();
    assertEquals(index.asked, ['names'], 'the content waits while the names are searched');
    await index.release();
    await index.release();
    assertEquals(index.asked, ['names', 'content']);
    assertEquals(titles(await names), ['devis-toiture.pdf']);
    assertEquals(titles(await passages).sort(), ['Budget maison.ods', 'Travaux printemps.odt']);
    // Another text: the content does not wait for a search of the names that is not its own.
    const alone = searchWith(content, 'relancer devis');
    for (let i = 0; i < 5; i++)
        await nextIdle();
    assertEquals(index.asked, ['names', 'content', 'content']);
    await index.release();
    await alone;
    files.provider.destroy();
    content.provider.destroy();
});

test('the search of the names is shared while it runs and just after, never once it failed', async () => {
    let clock = 0;
    const shared = new SharedNameSearch({now: () => clock});
    let runs = 0;
    const run = () => {
        runs++;
        return Promise.resolve([runs]);
    };
    const first = shared.rows('a*', run);
    assert(shared.rows('a*', run) === first, 'while it runs');
    await first;
    clock = 999;
    assertEquals(await shared.rows('a*', run), [1], 'just after');
    clock = 1000;
    assertEquals(await shared.rows('a*', run), [2], 'not a second later: the index may have changed');
    assertEquals(await shared.rows('b*', run), [3], 'other terms, another search');
    let failed = 0;
    const failing = () => {
        failed++;
        return Promise.reject(new Error('no index'));
    };
    await shared.rows('c*', failing).catch(() => {});
    await shared.rows('c*', failing).catch(() => {});
    assertEquals(failed, 2, 'a failure is never given to another source');
    let settled = false;
    let finish;
    shared.rows('d*', () => new Promise(resolve => {
        finish = resolve;
    }));
    shared.settled('d*').then(() => {
        settled = true;
    });
    await shared.settled('e*');
    await nextIdle();
    assert(!settled, 'the content waits while the names are searched');
    finish([]);
    await nextIdle();
    assert(settled, 'then goes');
});

test('Files and Folders keep forty rows each, as each had its own query before', async () => {
    const many = [];
    for (let i = 0; i < 45; i++) {
        many.push(['/home/me/Documents', `lot-${i}.txt`]);
        many.push(['/home/me/Lots', `lot ${i}/`]);
    }
    const nameSearch = new SharedNameSearch();
    const files = setupProvider({files: many, nameSearch});
    const folders = setupProvider({files: many, nameSearch, kind: 'folders'});
    await files.ready;
    await folders.ready;
    const [foundFiles, foundFolders] = await Promise.all([files.search('lot'), folders.search('lot')]);
    assertEquals([foundFiles.length, foundFolders.length], [40, 40]);
    assert(foundFiles.every(r => !r.data.folder) && foundFolders.every(r => r.data.folder), 'each list its own kind');
    files.provider.destroy();
    folders.provider.destroy();
});

test('Properties is offered when a file manager answers, asks it for the file, and Alt+Enter reaches it', async () => {
    const t = setupProvider();
    await t.ready;
    const [first] = await t.search('facture');
    const [open, properties] = t.provider.secondaryActions(first);
    assertEquals([open.id, properties.id], ['open-folder', 'properties']);
    await t.provider.activateAction(first, properties);
    assertEquals(t.propertied, ['file:///home/me/Documents/Facture%20mars.pdf']);
    assertEquals(t.shown, []);
    t.provider.destroy();
});

test('Properties is left out of the menu when no file manager answers, or the bus fails', async () => {
    for (const options of [{noFileManager: true}, {fileManagerFails: true}]) {
        const t = setupProvider(options);
        await t.ready;
        assert(!(await t.provider.actions(FILE)).some(action => action.id === 'properties'), `offered with ${JSON.stringify(options)}`);
        assertEquals((await t.provider.actions(FILE)).map(action => action.id).includes('open-folder'), true);
        t.provider.destroy();
    }
});

test('the properties of a file that is gone, or that is not a local file, are not asked for', async () => {
    const url = 'file:///home/me/Documents/Facture%20mars.pdf';
    const t = setupProvider({missing: [url]});
    await t.ready;
    const gone = await failureOf(t.provider.activateAction({data: {url, parentUrl: 'file:///home/me/Documents'}}, {id: 'properties'}));
    assert(gone?.includes('no longer there'), `no failure reported: ${gone}`);
    for (const bad of ['https://example.org/x', 'smb://server/share/x', 'file://host/etc/passwd', '']) {
        assert((await failureOf(t.provider.activateAction({data: {url: bad}}, {id: 'properties'}))) !== null, `${bad} was accepted`);
    }
    assertEquals(t.propertied, []);
    t.provider.destroy();
});
