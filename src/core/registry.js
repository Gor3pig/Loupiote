// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {validateProvider} from './provider.js';

/**
 * Knows the available providers by identifier, and starts the enabled ones.
 * Providers are only instantiated by start(), never when they are registered:
 * nothing is created at load time.
 */
export class ProviderRegistry {
    #factories = new Map();
    #active = [];
    #log;
    // Counts the stops: a start that sees it change was overtaken by a stop.
    #run = 0;

    constructor({log}) {
        this.#log = log;
    }

    /**
     * @param {string} id
     * @param {() => import('./provider.js').Provider} create
     */
    register(id, create) {
        if (this.#factories.has(id))
            throw new Error(`provider "${id}" is already registered`);
        this.#factories.set(id, create);
    }

    get ids() {
        return [...this.#factories.keys()];
    }

    /** Started providers, in the order they were asked for. */
    get providers() {
        return [...this.#active];
    }

    /**
     * Creates and initialises the providers in `enabledIds`, in that order. A
     * provider that fails is logged and skipped; the others still start.
     *
     * @param {object} context - handed to every provider's init()
     * @param {string[]} enabledIds
     */
    async start(context, enabledIds) {
        const run = this.#run;
        for (const id of enabledIds) {
            // Stopped while a provider was starting (the extension turned off): nothing more is started.
            if (run !== this.#run)
                return;
            const create = this.#factories.get(id);
            if (!create) {
                this.#log.warn(`unknown provider "${id}" skipped`);
                continue;
            }
            let provider = null;
            try {
                provider = create();
                validateProvider(provider);
                await provider.init(context);
                if (run !== this.#run) {
                    this.#destroyOne(provider);
                    return;
                }
                this.#active.push(provider);
            } catch (error) {
                this.#log.error(`provider "${id}" could not start`, error);
                this.#destroyOne(provider);
            }
        }
    }

    /** Destroys the started providers, last started first. Safe to call twice. */
    stop() {
        this.#run++;
        while (this.#active.length > 0)
            this.#destroyOne(this.#active.pop());
    }

    #destroyOne(provider) {
        if (!provider || typeof provider.destroy !== 'function')
            return;
        try {
            provider.destroy();
        } catch (error) {
            this.#log.error(`provider "${provider.id}" failed to clean up`, error);
        }
    }
}

// The sources that come with another one, never chosen on their own: the paths typed, with the files.
const FOLLOWERS = Object.freeze({files: 'paths'});
// The sources always started, which no setting switches off: a web address typed, a timer asked for,
// an alias of the user's own, the help of "?".
const ALWAYS = Object.freeze(['web', 'timer', 'aliases', 'help']);

/**
 * The sources to start: those enabled, each followed by the one that comes with it.
 *
 * @param {string[]} enabledIds
 * @returns {string[]}
 */
export function withFollowers(enabledIds) {
    if (!Array.isArray(enabledIds))
        return [];
    const followers = new Set([...Object.values(FOLLOWERS), ...ALWAYS]);
    const ids = [];
    for (const id of enabledIds) {
        if (followers.has(id) || ids.includes(id))
            continue;
        ids.push(id);
        if (Object.hasOwn(FOLLOWERS, id))
            ids.push(FOLLOWERS[id]);
    }
    return [...ids, ...ALWAYS.filter(id => !ids.includes(id))];
}
