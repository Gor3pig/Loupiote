// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {Provider} from '../core/provider.js';
import {fileIsOfType} from '../core/type-filter.js';
import {dateRange, matchTextOf, readFileSyntax} from '../core/file-syntax.js';
import {fileActionList, hasExcluded, isLocalFileUri, parseFileSearch, pathOfUrl, rowsToResults, withoutLoneLetters} from './files-query.js';
import {InstalledTerminals, currentTerminal} from './terminals.js';
import {nobodyAnswers} from './index-status.js';

const LOCALSEARCH_BUS_NAME = 'org.freedesktop.LocalSearch3';

// The user's text reaches this query only as the bound value ~terms, never as
// part of the SPARQL text. Files and folders come from this one query: the index answers its
// queries one after the other, so two of them (one for files, one for folders) took three times
// as long. The index keeps a folder as a file whose content is an nfo:Folder. LIMIT leaves room for
// the rows that exclusions drop, for both lists.
const QUERY = `
SELECT ?url ?name ?modified ?rank ?isFolder ?size
WHERE {
    {
        SELECT ?f ?url ?name ?modified (fts:rank(?f) AS ?rank) (EXISTS { ?folder nie:isStoredAs ?f ; a nfo:Folder } AS ?isFolder)
        WHERE {
            ?f a nfo:FileDataObject ;
               nie:url ?url ;
               nfo:fileName ?name ;
               nfo:fileLastModified ?modified ;
               fts:match ~terms .
            # time
        }
        ORDER BY DESC(?rank)
        LIMIT 200
    }
    OPTIONAL { ?f nfo:fileSize ?size }
}
ORDER BY DESC(?rank)`;

// How many rows of each list (files, folders) are kept from that query.
const LIST_ROWS = 40;

// The same, for a search restricted to one type of file ("/pdf ..."): with the MIME type the index
// knows (when it knows one), and more rows, since many are left out by the type.
const TYPED_QUERY = `
SELECT ?url ?name ?modified ?rank ?mime ?size
WHERE {
    {
        SELECT ?f ?url ?name ?modified (fts:rank(?f) AS ?rank) ?mime
        WHERE {
            ?f a nfo:FileDataObject ;
               nie:url ?url ;
               nfo:fileName ?name ;
               nfo:fileLastModified ?modified ;
               fts:match ~terms .
            # time
            OPTIONAL { ?content nie:isStoredAs ?f ; nie:mimeType ?mime }
        }
        ORDER BY DESC(?rank)
        LIMIT 300
    }
    OPTIONAL { ?f nfo:fileSize ?size }
}
ORDER BY DESC(?rank)`;

// The documents whose content holds the words (the index reads the text of documents it knows):
// the passage where they are, between two markers (SNIPPET_START and SNIPPET_END, given to the
// index as escapes), and the file that holds it.
const CONTENT_QUERY = `
SELECT ?url ?name ?modified ?rank ?snippet ?size
WHERE {
    {
        SELECT ?f ?url ?name ?modified (fts:rank(?c) AS ?rank) (fts:snippet(?c, "\\u0002", "\\u0003", "…", 12) AS ?snippet)
        WHERE {
            ?c fts:match ~terms ;
               nie:isStoredAs ?f .
            ?f nie:url ?url ;
               nfo:fileName ?name ;
               nfo:fileLastModified ?modified .
            # time
            FILTER NOT EXISTS { ?c a nfo:Folder }
        }
        ORDER BY DESC(?rank)
        LIMIT 40
    }
    OPTIONAL { ?f nfo:fileSize ?size }
}
ORDER BY DESC(?rank)`;

// Where a time said ("last week") puts its condition on the date the file changed (see withTime). The
// mark is a comment, which the index ignores, so a search with no time runs the very same text as before.
const TIME_MARK = '            # time\n';

// A moment as the index reads it, to the second, in UTC: "2027-03-08T23:00:00Z".
function momentText(ms) {
    if (!Number.isSafeInteger(ms) || ms < 0)
        throw new Error('not a moment');
    const text = new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(text))
        throw new Error('not a moment the index can read');
    return text;
}

/**
 * The text of a query with the condition of a time: the files that changed in a range of moments.
 * The index does not compare a date bound as a value with the date a file changed, so the two
 * moments are written in the text, and only after being made, here, from whole numbers: nothing
 * the user typed is ever part of the text (what the user typed stays the bound value ~terms).
 *
 * @param {string} query
 * @param {{from: number, to: number} | null} range
 */
export function withTime(query, range) {
    if (!range)
        return query;
    const from = momentText(range.from);
    const to = momentText(range.to);
    return query.replace(TIME_MARK,
        `            FILTER(?modified >= "${from}"^^xsd:dateTime && ?modified < "${to}"^^xsd:dateTime)\n`);
}

// An index that could not be reached is tried again after this long, at the next search: not at every
// keystroke, yet the search of files comes back once the user turns it on in GNOME's settings.
const RETRY_MS = 30_000;

// A search in the content needs a few letters: fewer find too much to be of use.
const MIN_CONTENT_LETTERS = 3;

/**
 * Connects to the user's LocalSearch index, without blocking the main loop. Its library is loaded
 * here, at the first search of files, not with the extension: without it, only the files are
 * unavailable (said as an index that cannot be reached), the rest of Loupiote works.
 */
async function openLocalSearch(cancellable) {
    const {default: Tracker} = await import('gi://Tracker');
    return new Promise((resolve, reject) => {
        Tracker.SparqlConnection.bus_new_async(LOCALSEARCH_BUS_NAME, null, Gio.DBus.session, cancellable,
            (_source, result) => {
                try {
                    resolve(Tracker.SparqlConnection.bus_new_finish(result));
                } catch (error) {
                    reject(error);
                }
            });
    });
}

/** Whether the file or folder is still there, asked without blocking. */
function uriExists(uri, cancellable) {
    return new Promise(resolve => {
        Gio.File.new_for_uri(uri).query_info_async('standard::name', Gio.FileQueryInfoFlags.NONE,
            GLib.PRIORITY_DEFAULT, cancellable, (file, result) => {
                try {
                    file.query_info_finish(result);
                    resolve(true);
                } catch {
                    resolve(false);
                }
            });
    });
}

// Linux open() flags: a handle on the file itself (a file or a folder), not on its content, never
// passed on to programs started later.
const O_PATH = 0o10000000;
const O_CLOEXEC = 0o2000000;

// GNOME's own "Open With" window: the desktop portal asked to open the file with ask set, so the user
// chooses among all the applications that can (and may make one the default). The portal takes the
// file as a handle, not as an address; the handle is closed once the request is sent.
function openWithChooser(uri, cancellable) {
    return new Promise((resolve, reject) => {
        const fd = GLib.open(Gio.File.new_for_uri(uri).get_path(), O_PATH | O_CLOEXEC, 0);
        if (fd < 0) {
            reject(new Error('the file cannot be opened'));
            return;
        }
        const handles = Gio.UnixFDList.new();
        try {
            handles.append(fd);
        } catch (error) {
            reject(error);
            return;
        } finally {
            GLib.close(fd);
        }
        Gio.DBus.session.call_with_unix_fd_list('org.freedesktop.portal.Desktop', '/org/freedesktop/portal/desktop',
            'org.freedesktop.portal.OpenURI', 'OpenFile',
            new GLib.Variant('(sha{sv})', ['', 0, {ask: new GLib.Variant('b', true)}]),
            null, Gio.DBusCallFlags.NONE, 5000, handles, cancellable, (bus, result) => {
                try {
                    bus.call_with_unix_fd_list_finish(result);
                    resolve();
                } catch (error) {
                    reject(error);
                }
            });
    });
}

// The desktop's file manager (Files) shows a file in its folder, selected: the standard
// org.freedesktop.FileManager1 interface, asked with the file's address and nothing else.
function callFileManager(method, uri, cancellable) {
    return new Promise((resolve, reject) => {
        Gio.DBus.session.call('org.freedesktop.FileManager1', '/org/freedesktop/FileManager1',
            'org.freedesktop.FileManager1', method, new GLib.Variant('(ass)', [[uri], '']),
            null, Gio.DBusCallFlags.NONE, 5000, cancellable, (bus, result) => {
                try {
                    bus.call_finish(result);
                    resolve();
                } catch (error) {
                    reject(error);
                }
            });
    });
}

const showItemInFolder = (uri, cancellable) => callFileManager('ShowItems', uri, cancellable);

// Its properties window (name, type, size, dates, permissions): the same interface.
const showItemProperties = (uri, cancellable) => callFileManager('ShowItemProperties', uri, cancellable);

// Whether a file manager answers to that name, running or ready to be started by the bus. The
// "Properties" entry is offered only then.
function fileManagerAvailable(cancellable) {
    const ask = (method, args, type) => new Promise(resolve => {
        Gio.DBus.session.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', method,
            args, new GLib.VariantType(type), Gio.DBusCallFlags.NONE, 1000, cancellable, (bus, result) => {
                try {
                    resolve(bus.call_finish(result).deepUnpack()[0]);
                } catch {
                    resolve(null);
                }
            });
    });
    const name = 'org.freedesktop.FileManager1';
    return ask('NameHasOwner', new GLib.Variant('(s)', [name]), '(b)')
        .then(owned => owned === true || ask('ListActivatableNames', null, '(as)').then(names => Array.isArray(names) && names.includes(name)));
}

function openUri(uri, cancellable) {
    return new Promise((resolve, reject) => {
        Gio.AppInfo.launch_default_for_uri_async(uri, null, cancellable, (_source, result) => {
            try {
                resolve(Gio.AppInfo.launch_default_for_uri_finish(result));
            } catch (error) {
                reject(error);
            }
        });
    });
}

/**
 * Runs the query for some full-text terms and reads the rows asynchronously.
 * The cursor is always closed before the promise settles.
 *
 * @returns {Promise<Array<{url: string, name: string, modified: string, rank: number}>>}
 */
function runQuery(connection, terms, cancellable, {typed = false, content = false, range = null} = {}) {
    return new Promise((resolve, reject) => {
        let statement;
        try {
            statement = connection.query_statement(withTime(content ? CONTENT_QUERY : typed ? TYPED_QUERY : QUERY, range), null);
            statement.bind_string('terms', terms);
        } catch (error) {
            reject(error);
            return;
        }
        statement.execute_async(cancellable, (_source, result) => {
            let cursor;
            try {
                cursor = statement.execute_finish(result);
            } catch (error) {
                reject(error);
                return;
            }
            const rows = [];
            const done = error => {
                try {
                    cursor.close();
                } catch {
                    // Already closed; nothing to release.
                }
                if (error)
                    reject(error);
                else
                    resolve(rows);
            };
            const readNext = () => cursor.next_async(cancellable, (_cursor, step) => {
                try {
                    if (!cursor.next_finish(step)) {
                        done(null);
                        return;
                    }
                    rows.push({
                        url: cursor.get_string(0)[0],
                        name: cursor.get_string(1)[0],
                        modified: cursor.get_string(2)[0],
                        rank: cursor.get_double(3),
                        size: cursor.is_bound(5) ? cursor.get_integer(5) : null,
                        ...(typed ? {mime: cursor.is_bound(4) ? cursor.get_string(4)[0] : null} : {}),
                        ...(content ? {snippet: cursor.is_bound(4) ? cursor.get_string(4)[0] : null} : {}),
                        // A folder: said by the names' query, or known by its type.
                        folder: typed
                            ? cursor.is_bound(4) && cursor.get_string(4)[0] === 'inode/directory'
                            : !content && cursor.get_boolean(4),
                    });
                    readNext();
                } catch (error) {
                    done(error);
                }
            });
            readNext();
        });
    });
}

/**
 * The rows of one type of file, each file once (a file the index describes twice comes back twice
 * from the MIME type join), at most as many as an untyped search reads.
 */
export function keepType(rows, typeId) {
    const seen = new Set();
    const kept = [];
    for (const row of rows) {
        if (seen.has(row.url) || !fileIsOfType(typeId, {mime: row.mime, name: row.name}))
            continue;
        seen.add(row.url);
        kept.push(row);
        if (kept.length >= 40)
            break;
    }
    return kept;
}

// A search of the names just over is still good for this long: Files and Folders, started together,
// may not ask at the very same moment.
const REUSE_MS = 1000;

/**
 * The search of the names that Files and Folders share: the first of them to search some terms
 * runs the query, the other one takes its rows. The search of the content waits for it to end,
 * so that it never holds back the names in the index, which answers one query at a time.
 */
export class SharedNameSearch {
    #entry = null;
    #now;

    /** @param {{now?: () => number}} [options] - the time in milliseconds, for tests */
    constructor({now = () => GLib.get_monotonic_time() / 1000} = {}) {
        this.#now = now;
    }

    /**
     * The rows for these terms: from the search already running for them or just over, else
     * from a new one, run by `run`.
     *
     * @param {string} terms
     * @param {() => Promise<object[]>} run
     * @returns {Promise<object[]>}
     */
    rows(terms, run) {
        const current = this.#entry;
        if (current && current.terms === terms && (current.endedAt === null || this.#now() - current.endedAt < REUSE_MS))
            return current.promise;
        const entry = {terms, endedAt: null, promise: null};
        entry.promise = run();
        this.#entry = entry;
        entry.promise.then(() => {
            entry.endedAt = this.#now();
        }, () => {
            // A failed search is never given to anyone else.
            if (this.#entry === entry)
                this.#entry = null;
        });
        return entry.promise;
    }

    /** Resolves once the search of the names for these terms, if one is running, is over. */
    settled(terms) {
        const current = this.#entry;
        if (!current || current.terms !== terms || current.endedAt !== null)
            return Promise.resolve();
        return current.promise.then(() => {}, () => {});
    }
}

function unavailable() {
    throw new Error('not available here');
}

function iconForName(name) {
    const [type] = Gio.content_type_guess(name, null);
    return Gio.content_type_get_icon(type);
}

/**
 * Files found through the LocalSearch index (TinySPARQL): the user's own
 * index, no indexing of our own. The connection is opened the first time a
 * file search is needed, never at start-up; if the service is missing the
 * provider turns itself off for the session and says so once.
 */
export class FilesProvider extends Provider {
    #openConnection;
    #onIndexDown;
    #onIndexUp;
    #open;
    #exists;
    #openWith;
    #showItem;
    #showProperties;
    #fileManager;
    #copyFile;
    #spawn;
    #findTerminal;
    #installedTerminals;
    #connection = null;
    #now;
    #zone;
    #connecting = null;
    // When the last attempt to reach the index failed (see #connect), or null; and whether that was said.
    #failedAt = null;
    #toldUnavailable = false;
    #destroyed = false;
    #settings = null;
    #log = null;
    #gettext = null;
    #lifetime = new Gio.Cancellable();
    // Searches that have started and not ended. Closing the connection while one of them
    // still holds a cursor (or is about to query) crashes the process or hangs it, so
    // destroy() waits for them all.
    #running = new Set();
    // 'files', or 'folders': the same index, the folders in a source of their own.
    #kind;
    #names;

    /**
     * @param {object} [options]
     * @param {'files' | 'folders'} [options.kind] - which of the two this source lists
     * @param {(cancellable: Gio.Cancellable) => Promise<object>} [options.openConnection] - for tests
     * @param {(uri: string, cancellable: Gio.Cancellable) => Promise<void>} [options.openUri] - for tests
     * @param {(uri: string, cancellable: Gio.Cancellable) => Promise<boolean>} [options.exists] - for tests
     * @param {(uri: string, cancellable: Gio.Cancellable) => Promise<void>} [options.openWith] - GNOME's "Open With" window, for tests
     * @param {(uri: string, cancellable: Gio.Cancellable) => Promise<void>} [options.showItem] - for tests
     * @param {(uri: string, cancellable: Gio.Cancellable) => Promise<void>} [options.showProperties] - for tests
     * @param {(cancellable: Gio.Cancellable) => Promise<boolean>} [options.fileManager] - whether a file manager can show properties, for tests
     * @param {(uri: string) => void} [options.copyFile] - puts a file on the clipboard, for Files to paste
     * @param {(argv: string[]) => void} [options.spawn] - starts a program from its arguments, no shell
     * @param {(choice: string, cancellable: Gio.Cancellable, installed: () => object[]) => Promise<{name: string, argvFor: (dir: string) => string[]} | null>} [options.findTerminal] -
     *   the terminal chosen in the preferences ("" for automatic), or null when none is installed
     * @param {InstalledTerminals} [options.installedTerminals] - the usable terminals, kept between uses
     * @param {SharedNameSearch} [options.nameSearch] - the search of the names, shared by Files, Folders and the content
     * @param {() => number} [options.now] - the time now, in milliseconds, for tests
     * @param {string} [options.zone] - the time zone, for tests (the session's by default)
     * @param {(error: Error) => void} [options.onIndexDown] - told when the index cannot be reached
     * @param {() => void} [options.onIndexUp] - told when the index answered a search
     */
    constructor({kind = 'files', openConnection = openLocalSearch, openUri: open = openUri, exists = uriExists, openWith = openWithChooser, showItem = showItemInFolder, showProperties = showItemProperties, fileManager = fileManagerAvailable,
        copyFile = unavailable, spawn = unavailable, findTerminal = currentTerminal, installedTerminals = new InstalledTerminals(),
        nameSearch = new SharedNameSearch(), now = () => Date.now(), zone = null, onIndexDown = () => {}, onIndexUp = () => {}} = {}) {
        super();
        this.#now = now;
        this.#zone = zone;
        this.#onIndexDown = onIndexDown;
        this.#onIndexUp = onIndexUp;
        this.#kind = ['folders', 'content'].includes(kind) ? kind : 'files';
        this.#openConnection = openConnection;
        this.#open = open;
        this.#exists = exists;
        this.#openWith = openWith;
        this.#showItem = showItem;
        this.#showProperties = showProperties;
        this.#fileManager = fileManager;
        this.#copyFile = copyFile;
        this.#spawn = spawn;
        this.#findTerminal = findTerminal;
        this.#installedTerminals = installedTerminals;
        this.#names = nameSearch;
    }

    get id() {
        return this.#kind;
    }

    get searchSyntax() {
        return true;
    }

    get name() {
        const _ = this.#gettext ?? (text => text);
        if (this.#kind === 'content')
            return _('In Contents');
        return this.#kind === 'folders' ? _('Folders') : _('Files');
    }

    // Folders come right after files; what was found in the content, after everything else: it is
    // the least likely to be what is looked for, and never chosen first.
    get priority() {
        return {files: 20, folders: 22, content: 40}[this.#kind];
    }

    // A file that matches as well as an application is less likely to be what
    // the user is after: applications come first. A file found by its content counts less than
    // one found by its name, which keeps it (shown once, in the files).
    get scoreWeight() {
        return this.#kind === 'content' ? 0.5 : 0.9;
    }

    // The index is the slow part of a search: a word typed again shows its last answer at once.
    get remembersAnswers() {
        return true;
    }

    // The content is searched once the typing pauses a little longer: it is the slower search.
    get debounceMs() {
        return this.#kind === 'content' ? 100 : 50;
    }

    // The content is searched for a few letters at least: fewer find too much to be of use.
    wants(query) {
        return this.#kind !== 'content' || (matchTextOf(readFileSyntax(query)).match(/[\p{L}\p{N}]/gu) ?? []).length >= MIN_CONTENT_LETTERS;
    }

    // The content follows the files: no chip of its own, never the top hit.
    get isCategory() {
        return this.#kind !== 'content';
    }

    get topHitEligible() {
        return this.#kind !== 'content';
    }

    get timeoutMs() {
        return 400;
    }

    get maxResults() {
        // A section of passages under the files: five at most.
        if (this.#kind === 'content')
            return 5;
        return this.#settings ? this.#settings.get_int('max-results') : 6;
    }

    async init({settings, log, gettext}) {
        this.#settings = settings;
        this.#log = log;
        this.#gettext = gettext;
    }

    // What the date and size of a file are said with: the time, the session's zone and language, the translation.
    #info() {
        const options = new Intl.DateTimeFormat().resolvedOptions();
        const shown = key => {
            try {
                return this.#settings?.get_boolean(key) ?? true;
            } catch {
                // Settings from before this could be chosen: shown.
                return true;
            }
        };
        return {
            now: this.#now(), zone: this.#zone ?? options.timeZone ?? 'UTC', locale: options.locale ?? 'en-US', gettext: this.#gettext ?? (text => text),
            date: shown('show-file-date'), size: shown('show-file-size'),
        };
    }

    // The terminal chosen in the preferences, or the automatic one; null when none can be used.
    async #terminal() {
        let choice = '';
        try {
            choice = this.#settings?.get_string('terminal') ?? '';
        } catch {
            // Settings from before the terminal could be chosen: automatic.
        }
        return this.#findTerminal(choice, this.#lifetime, () => this.#installedTerminals.get());
    }

    destroy() {
        this.#destroyed = true;
        this.#lifetime.cancel();
        this.#installedTerminals.destroy();
        const connection = this.#connection;
        this.#connection = null;
        if (!connection)
            return;
        // A search closes its cursor before it settles, in success or failure.
        Promise.allSettled([...this.#running]).then(() => {
            connection.close_async(null, (source, result) => {
                try {
                    source.close_finish(result);
                } catch (error) {
                    this.#log?.warn(`could not close the file index connection: ${error.message}`);
                }
            });
        });
    }

    async search(query, options) {
        // Registered before anything is awaited, so destroy() cannot miss it.
        const search = this.#search(query, options);
        this.#running.add(search);
        try {
            return await search;
        } catch (error) {
            // The index went away since the connection was made (turned off, stopped): said, as when it was
            // never there, and no rows; not an error of this source at every search.
            if (nobodyAnswers(error)) {
                this.#unavailable(error);
                return [];
            }
            throw error;
        } finally {
            this.#running.delete(search);
        }
    }

    // The index answered: what said it was away is out of date.
    #indexAnswered() {
        try {
            this.#onIndexUp();
        } catch (error) {
            this.#log?.warn(`the state of the index could not be reported: ${error.message}`);
        }
    }

    // The index is not there: said to the window, and in the journal once (Files, Folders and Content
    // read the same index: by Files, as a warning); afterwards only in the debug log.
    #unavailable(error) {
        this.#reportIndexDown(error);
        if (this.#kind === 'files' && !this.#toldUnavailable) {
            this.#toldUnavailable = true;
            this.#log.warn(`file search is unavailable: ${error.message}`);
        } else {
            this.#log.debug(`${this.#kind} search is unavailable: ${error.message}`);
        }
    }

    #reportIndexDown(error) {
        try {
            this.#onIndexDown(error);
        } catch (reportError) {
            this.#log?.warn(`the state of the index could not be reported: ${reportError.message}`);
        }
    }

    async #search(query, {cancellable, typeFilter = null}) {
        const {terms, exclude, time} = parseFileSearch(query);
        if (!terms)
            return [];
        const clock = time ? this.#info() : null;
        const range = time ? dateRange(time, clock.now, clock.zone) : null;
        // The names of Files and Folders are shared for one same search: the same words in the same time.
        const key = range ? `${terms}|${range.from}|${range.to}` : terms;
        const connection = await this.#connect();
        if (!connection || this.#destroyed || cancellable.is_cancelled())
            return [];

        // In the content: only for a few letters at least, and not for a type of file; once the names
        // are found, which the index would otherwise make wait.
        if (this.#kind === 'content') {
            if (typeFilter !== null || !this.wants(query))
                return [];
            await this.#names.settled(key);
            if (this.#destroyed || cancellable.is_cancelled())
                return [];
            // A word of one letter is in almost every text: it is left out of what the content is asked.
            const wanted = withoutLoneLetters(terms);
            if (wanted === null)
                return [];
            const rows = await runQuery(connection, wanted, cancellable, {content: true, range});
            this.#indexAnswered();
            return rowsToResults(rows, {
                home: GLib.get_home_dir(),
                excludedFolders: this.#settings.get_strv('excluded-folders'),
                excludedTypes: this.#settings.get_strv('excluded-types'),
                exclude,
                iconFor: iconForName,
                source: 'content',
                answers: matchTextOf(readFileSyntax(query)),
                info: this.#info(),
            });
        }
        // A type of file ("/pdf") is a search of Files; "/folders" is the Folders' own search (or
        // Files', which then keeps its folders, when Folders is not a source).
        const folders = this.#kind === 'folders';
        if (folders && typeFilter !== null && typeFilter !== 'folders')
            return [];
        let rows;
        if (typeFilter !== null && !folders) {
            rows = keepType(await runQuery(connection, terms, cancellable, {typed: true, range}), typeFilter);
            this.#indexAnswered();
        } else {
            const names = await this.#namesFor(key, terms, range, connection, cancellable);
            this.#indexAnswered();
            rows = names.filter(row => row.folder === folders && !hasExcluded(row.name, exclude)).slice(0, LIST_ROWS);
        }
        return rowsToResults(rows, {
            home: GLib.get_home_dir(),
            excludedFolders: this.#settings.get_strv('excluded-folders'),
            excludedTypes: this.#settings.get_strv('excluded-types'),
            exclude,
            iconFor: iconForName,
            source: this.#kind,
            info: this.#info(),
        });
    }

    // The rows of the names: those of the other source when it searched the same terms, else from
    // this source's own query. If the other source's search was stopped for that source alone (it
    // was turned off, or took too long), this one asks again.
    async #namesFor(key, terms, range, connection, cancellable) {
        const run = () => runQuery(connection, terms, cancellable, {range});
        try {
            return await this.#names.rows(key, run);
        } catch (error) {
            if (cancellable.is_cancelled() || this.#destroyed || !error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                throw error;
            return this.#names.rows(key, run);
        }
    }

    // A local file or folder that is still there; else it throws, and nothing is done with it.
    async #checked(uri) {
        if (!isLocalFileUri(uri))
            throw new Error('refusing an address that is not a local file');
        if (!await this.#exists(uri, this.#lifetime))
            throw new Error('the file is no longer there');
    }

    // Only a local file or folder that is still there is opened: the index may be out of date,
    // and nothing but a path on this machine may be handed to the system.
    async #openChecked(uri) {
        await this.#checked(uri);
        await this.#open(uri, this.#lifetime);
    }

    async activate(result) {
        await this.#openChecked(result.data.url);
    }

    // The file's folder, with the file selected by the file manager; only the folder when no file
    // manager offers that (it is said in the log). The file must still be there either way.
    async #showInFolder(result) {
        const url = result.data?.url;
        if (!isLocalFileUri(url))
            throw new Error('refusing to show an address that is not a local file');
        if (!await this.#exists(url, this.#lifetime))
            throw new Error('the file is no longer there');
        try {
            await this.#showItem(url, this.#lifetime);
        } catch (error) {
            this.#log?.warn(`no file manager showed the file, opening its folder instead: ${error.message}`);
            await this.#openChecked(result.data.parentUrl);
        }
    }

    // Properties window of the file manager, for a local file that is still there.
    async #showPropertiesOf(result) {
        const url = result.data?.url;
        if (!isLocalFileUri(url))
            throw new Error('refusing to show the properties of an address that is not a local file');
        if (!await this.#exists(url, this.#lifetime))
            throw new Error('the file is no longer there');
        await this.#showProperties(url, this.#lifetime);
    }

    async #hasFileManager() {
        try {
            return await this.#fileManager(this.#lifetime) === true;
        } catch {
            return false;
        }
    }

    // Ctrl+Enter runs the first; Alt+Enter asks for the second ("Properties").
    secondaryActions(_result) {
        const _ = this.#gettext;
        return [{id: 'open-folder', label: _('Show in Folder')}, {id: 'properties', label: _('Properties')}];
    }

    /** The file to show in the previewer: a local file that is still there, or null. */
    async previewUri(result) {
        const url = result.data?.url;
        if (!isLocalFileUri(url) || !await this.#exists(url, this.#lifetime))
            return null;
        return url;
    }

    /** The menu actions of a file, besides Open. */
    async actions(result) {
        const url = result.data?.url;
        const terminal = isLocalFileUri(url) ? await this.#terminal() : null;
        const actions = fileActionList(url, this.#gettext, {
            folder: result.data?.folder === true,
            terminal: terminal?.name ?? null,
            properties: isLocalFileUri(url) && await this.#hasFileManager(),
        });
        // A file no longer there (the index lags behind) has nothing to be opened with.
        if (actions.length > 0 && !await this.#exists(url, this.#lifetime))
            return actions.filter(action => action.id !== 'open-with');
        return actions;
    }

    async activateAction(result, action) {
        if (action.id === 'open-folder') {
            await this.#showInFolder(result);
        } else if (action.id === 'properties') {
            await this.#showPropertiesOf(result);
        } else if (action.id === 'copy-file') {
            await this.#checked(result.data?.url);
            this.#copyFile(result.data.url);
        } else if (action.id === 'terminal') {
            // A folder opens there; a file, in the folder that holds it.
            const folder = result.data?.folder === true ? result.data?.url : result.data?.parentUrl;
            await this.#checked(folder);
            const terminal = await this.#terminal();
            if (!terminal)
                throw new Error('no terminal is installed');
            this.#spawn(terminal.argvFor(pathOfUrl(folder)));
        } else if (action.id === 'open-with') {
            const url = result.data?.url;
            if (!isLocalFileUri(url))
                throw new Error('refusing to open an address that is not a local file');
            if (!await this.#exists(url, this.#lifetime))
                throw new Error('the file is no longer there');
            await this.#openWith(url, this.#lifetime);
        } else {
            throw new Error(`unknown action ${action.id}`);
        }
    }

    // One connection, opened on demand and shared by searches that overlap. If it cannot be opened the
    // failed attempt is kept for RETRY_MS, so there is no retry per keystroke; the next search after
    // that tries again (the index may have been turned on since). The absence is said once as a warning.
    async #connect() {
        if (this.#connection || this.#destroyed)
            return this.#connection;
        // (Either way: a clock set back must not put the next attempt off for as long.)
        if (this.#failedAt !== null && Math.abs(this.#now() - this.#failedAt) >= RETRY_MS) {
            this.#failedAt = null;
            this.#connecting = null;
        }
        if (!this.#connecting) {
            this.#connecting = this.#openConnection(this.#lifetime).then(connection => {
                if (this.#destroyed) {
                    connection.close_async(null, () => {});
                    return null;
                }
                this.#connection = connection;
                return connection;
            }, error => {
                // Given up by destroy() (the sources stop, or start anew): the index is not down, and
                // saying so would come after the sources' restart marked it up again.
                if (this.#destroyed)
                    return null;
                this.#failedAt = this.#now();
                this.#unavailable(error);
                return null;
            });
        }
        return this.#connecting;
    }
}
