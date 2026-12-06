// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {aliasKey, findAlias, readAliases} from '../core/aliases.js';
import {Disposables} from '../core/disposables.js';
import {Provider} from '../core/provider.js';
import {appActionList, declaredActionOf, declaredActions} from './apps-index.js';
import {FOLDER_ICON, isLocalFileUri} from './files-query.js';

// What a file or folder is, asked without blocking: {folder, icon, name}, or null when it is not there.
function describeUri(uri, cancellable) {
    return new Promise(resolve => {
        Gio.File.new_for_uri(uri).query_info_async('standard::type,standard::icon,standard::display-name',
            Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, cancellable, (file, result) => {
                try {
                    const info = file.query_info_finish(result);
                    resolve({folder: info.get_file_type() === Gio.FileType.DIRECTORY, icon: info.get_icon(), name: info.get_display_name()});
                } catch {
                    resolve(null);
                }
            });
    });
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

/** The address of a path as the user wrote it ("~/Documents", "/etc"), or null for anything else. */
export function uriOfPath(path, home) {
    if (typeof path !== 'string')
        return null;
    let full = path;
    if (path === '~')
        full = home;
    else if (path.startsWith('~/'))
        full = `${home}${path.slice(1)}`;
    return full.startsWith('/') ? Gio.File.new_for_path(full).get_uri() : null;
}

/**
 * The personal aliases: the word typed alone, as the user named it, brings its target (an
 * application, a file or a folder) first. Nothing is searched: the list is in the settings, read
 * again when it changes. A target that is gone is still shown, said missing, and is not opened.
 * Not a category of its own, and never started apart from the others.
 */
export class AliasesProvider extends Provider {
    #lookupApp;
    #describe;
    #open;
    #home;
    #settings = null;
    #aliases = [];
    #disposables = new Disposables();
    #gettext = text => text;
    #log = null;
    #lifetime = new Gio.Cancellable();

    /**
     * @param {object} options
     * @param {(id: string) => object | null} options.lookupApp - the installed application of that desktop id
     * @param {(uri: string, cancellable: Gio.Cancellable) => Promise<object | null>} [options.describe] - for tests
     * @param {(uri: string, cancellable: Gio.Cancellable) => Promise<unknown>} [options.openUri] - for tests
     * @param {string} [options.home] - for tests
     */
    constructor({lookupApp, describe = describeUri, openUri: open = openUri, home = GLib.get_home_dir()}) {
        super();
        this.#lookupApp = lookupApp;
        this.#describe = describe;
        this.#open = open;
        this.#home = home;
    }

    get id() {
        return 'aliases';
    }

    get name() {
        return this.#gettext('Alias');
    }

    // Before every other section: a word the user chose for something is what they are after.
    get priority() {
        return 0;
    }

    get isCategory() {
        return false;
    }

    get maxResults() {
        return 1;
    }

    get timeoutMs() {
        return 300;
    }

    async init({settings, gettext, log}) {
        this.#gettext = gettext ?? (text => text);
        this.#log = log ?? null;
        this.#settings = settings;
        this.#read();
        this.#disposables.connect(settings, 'changed::aliases', () => this.#read());
    }

    destroy() {
        this.#lifetime.cancel();
        this.#disposables.dispose();
        this.#aliases = [];
        this.#settings = null;
    }

    // Only a single word can be an alias: a sentence is never looked up.
    wants(query) {
        return this.#aliases.length > 0 && aliasKey(query) !== null;
    }

    #read() {
        try {
            this.#aliases = readAliases(this.#settings.get_value('aliases').deepUnpack());
        } catch (error) {
            this.#aliases = [];
            this.#log?.warn(`the aliases could not be read: ${error.message}`);
        }
    }

    async search(query, {cancellable}) {
        const alias = findAlias(this.#aliases, query);
        return alias ? [await this.#resultOf(alias, cancellable)] : [];
    }

    async #resultOf(alias, cancellable) {
        const _ = this.#gettext;
        const base = {
            id: alias.key,
            // The word typed, matched as a whole: what puts the result first.
            matchFields: [{text: alias.name, weight: 1, folded: alias.key}],
            providerScore: 1,
            data: {kind: alias.kind, target: alias.target},
        };
        if (alias.kind === 'app') {
            const app = this.#lookupApp(alias.target);
            if (!app)
                return {...base, title: alias.name, subtitle: _('Application not found'), icon: 'dialog-warning-symbolic', data: {...base.data, missing: true}};
            return {...base, title: app.get_name(), subtitle: _('Alias'), icon: app.get_icon(), frecencyKey: `apps:${alias.target}`, dedupeKey: `app:${alias.target}`};
        }
        const uri = uriOfPath(alias.target, this.#home);
        const info = uri !== null && isLocalFileUri(uri) ? await this.#describe(uri, cancellable) : null;
        if (!info)
            return {...base, title: alias.name, subtitle: _('Not found'), icon: 'dialog-warning-symbolic', data: {...base.data, missing: true}};
        return {...base, title: info.name, subtitle: _('Alias'), icon: info.folder ? FOLDER_ICON : info.icon, dedupeKey: uri, data: {...base.data, uri}};
    }

    async activate(result) {
        const data = result.data;
        if (!data || data.missing)
            throw new Error('the target of this alias is not there');
        if (data.kind === 'app') {
            const app = this.#lookupApp(data.target);
            if (!app)
                throw new Error(`application ${data.target} is no longer installed`);
            app.activate();
            return;
        }
        // Looked at again: it may have gone since it was listed.
        if (!await this.#describe(data.uri, this.#lifetime))
            throw new Error('the target of this alias is no longer there');
        await this.#open(data.uri, this.#lifetime);
    }

    /** The menu of an alias of an application is the application's own: what it declares (a new window...). */
    async actions(result) {
        const data = result.data;
        return data?.kind === 'app' && !data.missing ? appActionList(declaredActions(this.#lookupApp(data.target))) : [];
    }

    async activateAction(result, action) {
        const data = result.data;
        const app = data?.kind === 'app' && !data.missing ? this.#lookupApp(data.target) : null;
        // An application that is gone declares nothing: nothing is launched.
        const name = declaredActionOf(app, action);
        if (name === null)
            throw new Error(`unknown action ${action?.id}`);
        app.launch_action(name, global.get_current_time(), -1);
    }
}
