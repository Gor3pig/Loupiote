// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// A path typed in the field ("~/Doc", "/etc/ho"): the entries of that folder that begin so, read
// from the disk (not from the index: a path works for a file the index does not know). Opened,
// previewed and given actions as the files are. Started with the files, and only with them.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {completionOf, isTypedPath, matchEntries, parseTypedPath} from '../core/typed-path.js';
import {FOLDER_ICON, displayFolder, parentUrl} from './files-query.js';
import {FilesProvider} from './files.js';

const ATTRIBUTES = 'standard::name,standard::type,standard::is-hidden,standard::icon';
// A folder is read by batches, and no further than this many entries: a huge folder costs no
// more than a few milliseconds, and the beginning of a name is enough to narrow it down.
const BATCH = 200;
const MAX_ENTRIES = 5000;

function enumerate(dir, cancellable) {
    return new Promise((resolve, reject) => {
        dir.enumerate_children_async(ATTRIBUTES, Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, cancellable, (source, result) => {
            try {
                resolve(source.enumerate_children_finish(result));
            } catch (error) {
                reject(error);
            }
        });
    });
}

function nextBatch(enumerator, cancellable) {
    return new Promise((resolve, reject) => {
        enumerator.next_files_async(BATCH, GLib.PRIORITY_DEFAULT, cancellable, (source, result) => {
            try {
                resolve(source.next_files_finish(result));
            } catch (error) {
                reject(error);
            }
        });
    });
}

/** The entries of a folder as {name, folder, hidden, icon}, at most MAX_ENTRIES of them. */
export async function readFolder(path, cancellable) {
    const enumerator = await enumerate(Gio.File.new_for_path(path), cancellable);
    const entries = [];
    try {
        while (entries.length < MAX_ENTRIES) {
            const batch = await nextBatch(enumerator, cancellable);
            if (batch.length === 0)
                break;
            for (const info of batch) {
                entries.push({
                    name: info.get_name(),
                    folder: info.get_file_type() === Gio.FileType.DIRECTORY,
                    hidden: info.get_is_hidden(),
                    icon: info.get_icon(),
                });
            }
        }
    } finally {
        enumerator.close_async(GLib.PRIORITY_DEFAULT, null, null);
    }
    return entries;
}

export class PathsProvider extends FilesProvider {
    #readFolder;
    #home;
    #gettextOf = text => text;

    /**
     * @param {object} [options] - those of FilesProvider, and:
     * @param {(path: string, cancellable: Gio.Cancellable) => Promise<object[]>} [options.readFolder] - for tests
     * @param {string} [options.home] - for tests
     */
    constructor({readFolder: read = readFolder, home = GLib.get_home_dir(), ...options} = {}) {
        super(options);
        this.#readFolder = read;
        this.#home = home;
    }

    get id() {
        return 'paths';
    }

    claimsQuery(text) {
        return isTypedPath(text);
    }

    get name() {
        const _ = this.#gettextOf;
        return _('Path');
    }

    // Before every other section: a path typed is what the user is after.
    get priority() {
        return 0;
    }

    get scoreWeight() {
        return 1;
    }

    // Its own section, not a top hit, and no category of its own: it follows the files.
    get topHitEligible() {
        return false;
    }

    get isCategory() {
        return false;
    }

    get debounceMs() {
        return 0;
    }

    get timeoutMs() {
        return 300;
    }

    async init(context) {
        await super.init(context);
        this.#gettextOf = context.gettext ?? (text => text);
    }

    async emptyQueryResults() {
        return [];
    }

    async search(query, {cancellable, limit}) {
        const typed = parseTypedPath(query, this.#home);
        if (!typed)
            return [];
        let entries;
        try {
            entries = await this.#readFolder(typed.dir, cancellable);
        } catch (error) {
            // A folder that is not there (yet: the name is being typed) or cannot be read: nothing.
            if (error instanceof GLib.Error && !error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                return [];
            throw error;
        }
        // A path typed is the user going there on purpose, as in a file chooser: the excluded
        // folders and the hidden files (when the name begins with a dot) are shown too.
        return matchEntries(entries, typed.prefix, limit).map(entry => {
            const url = Gio.File.new_for_path(`${typed.dir}${entry.name}`).get_uri();
            return {
                id: url,
                title: entry.name,
                // The folder it is in, from the home folder ("~/Documents"): the name is the title.
                subtitle: displayFolder(url, this.#home),
                icon: entry.folder ? FOLDER_ICON : entry.icon ?? undefined,
                // The folder decides what is shown, not how well the name is spelt.
                providerScore: 1,
                frecencyKey: `files:${url}`,
                dedupeKey: url,
                data: {url, parentUrl: parentUrl(url), folder: entry.folder},
                previewable: !entry.folder,
                tabCompletesTo: completionOf(typed.typedDir, entry),
            };
        });
    }
}
