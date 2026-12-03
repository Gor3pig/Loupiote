// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// A web address typed in the field: Enter asks the browser to open it. Loupiote itself connects to
// nothing. Only an http or https address is ever handed on.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {Provider} from '../core/provider.js';
import {webAddress} from '../core/web-address.js';

function openInBrowser(url) {
    return new Promise((resolve, reject) => {
        Gio.AppInfo.launch_default_for_uri_async(url, null, null, (_source, result) => {
            try {
                Gio.AppInfo.launch_default_for_uri_finish(result);
                resolve();
            } catch (error) {
                reject(error);
            }
        });
    });
}

/** Whether an address is one to hand to the browser: http or https, with a host. */
export function isWebUrl(url) {
    try {
        const uri = GLib.Uri.parse(url, GLib.UriFlags.NONE);
        return ['http', 'https'].includes(uri.get_scheme()) && Boolean(uri.get_host());
    } catch {
        return false;
    }
}

export class WebProvider extends Provider {
    #open;
    #gettext = text => text;

    /** @param {{open?: (url: string) => Promise<void>}} [options] - for tests */
    constructor({open = openInBrowser} = {}) {
        super();
        this.#open = open;
    }

    get id() {
        return 'web';
    }

    get name() {
        const _ = this.#gettext;
        return _('Web Address');
    }

    // First, in a section of its own, never the top hit, and no chip: it shows only for an address.
    get priority() {
        return 1;
    }

    get topHitEligible() {
        return false;
    }

    get isCategory() {
        return false;
    }

    get maxResults() {
        return 1;
    }

    get timeoutMs() {
        return 100;
    }

    async init({gettext}) {
        this.#gettext = gettext ?? (text => text);
    }

    wants(query) {
        return webAddress(query) !== null;
    }

    async search(query) {
        const address = webAddress(query);
        if (!address || !isWebUrl(address.url))
            return [];
        const _ = this.#gettext;
        return [{
            id: address.url,
            title: _('Open {address}').replace('{address}', () => address.shown),
            subtitle: `${_('In the browser')} · ${address.url}`,
            icon: 'web-browser-symbolic',
            // The text typed answers itself.
            matchFields: [query.trim()],
            providerScore: 1,
            data: {url: address.url},
        }];
    }

    async activate(result) {
        const url = result.data?.url;
        if (!isWebUrl(url))
            throw new Error('refusing an address that is not a web address');
        await this.#open(url);
    }

    async actions(result) {
        const _ = this.#gettext;
        return [{id: 'copy-address', label: _('Copy Address'), copy: result.data.url, confirmation: _('Address copied')}];
    }
}
