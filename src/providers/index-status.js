// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {indexState} from '../core/index-state.js';

const MINER_NAME = 'org.freedesktop.Tracker3.Miner.Files';
const MINER_PATH = '/org/freedesktop/Tracker3/Miner/Files';
const MINER_INTERFACE = 'org.freedesktop.Tracker3.Miner';
const CALL_TIMEOUT_MS = 1000;
// What was read stays true this long: a search after another does not ask again.
const REUSE_MS = 3000;

// The errors of the bus that mean nobody is there to answer, and none can be started (turned off in
// the settings of GNOME, not installed). A timeout, a refusal or anything else says nothing of the sort.
const NOBODY = [
    'SERVICE_UNKNOWN', 'NAME_HAS_NO_OWNER', 'SPAWN_SERVICE_NOT_FOUND', 'SPAWN_SERVICE_NOT_VALID', 'SPAWN_EXEC_FAILED',
    'SPAWN_FORK_FAILED', 'SPAWN_CHILD_EXITED', 'SPAWN_CHILD_SIGNALED', 'SPAWN_FAILED', 'SPAWN_FILE_INVALID',
].map(name => Gio.DBusError[name]).filter(code => code !== undefined);

/** Whether an error of the bus means that nobody answers for that name. */
export function nobodyAnswers(error) {
    return error instanceof GLib.Error && NOBODY.some(code => error.matches(Gio.DBusError, code));
}

// One read-only question to the indexer: {value} or {error}.
function ask(method, type, cancellable) {
    return new Promise(resolve => {
        Gio.DBus.session.call(MINER_NAME, MINER_PATH, MINER_INTERFACE, method, null, new GLib.VariantType(type),
            Gio.DBusCallFlags.NONE, CALL_TIMEOUT_MS, cancellable, (bus, result) => {
                try {
                    resolve({value: bus.call_finish(result).deepUnpack()[0]});
                } catch (error) {
                    resolve({error});
                }
            });
    });
}

/** Whether the index answers, from the answer to a question to it ({value} or {error}): null when not known. */
export function endpointFrom(answer) {
    if (answer && 'value' in answer)
        return true;
    return nobodyAnswers(answer?.error) ? false : null;
}

// What the indexer says, read only (it is started by the bus if it can be, as the first search would
// have done): whether it answers (null: not known), what it does and how far it is.
async function indexerFacts(cancellable) {
    const [status, progress] = await Promise.all([ask('GetStatus', '(s)', cancellable), ask('GetProgress', '(d)', cancellable)]);
    return {endpoint: endpointFrom(status), status: status.value ?? null, progress: progress.value ?? null};
}

/**
 * The state of the file index, read from the bus without touching the indexer (two read-only
 * questions, each with a short timeout). A read is shared while it runs and kept a few seconds;
 * whatever fails is "not known", which says nothing to the user.
 */
export class IndexStatus {
    #facts;
    #now;
    #lifetime = new Gio.Cancellable();
    #entry = null;
    // The files could not reach the index (see markDown): said at once, until they try again.
    #down = false;

    /**
     * @param {object} [options]
     * @param {(cancellable: Gio.Cancellable) => Promise<{endpoint: boolean | null, status: string | null, progress: number | null}>} [options.facts] - for tests
     * @param {() => number} [options.now] - milliseconds, for tests
     */
    constructor({facts = indexerFacts, now = () => GLib.get_monotonic_time() / 1000} = {}) {
        this.#facts = facts;
        this.#now = now;
    }

    /** @returns {Promise<{state: string, percent: number | null}>} */
    read() {
        if (this.#down)
            return Promise.resolve({state: 'unavailable', percent: null});
        const current = this.#entry;
        if (current && (current.endedAt === null || this.#now() - current.endedAt < REUSE_MS))
            return current.promise;
        const entry = {endedAt: null, promise: null};
        entry.promise = this.#facts(this.#lifetime).then(indexState, () => indexState({endpoint: null, status: null, progress: null}));
        this.#entry = entry;
        entry.promise.then(() => {
            entry.endedAt = this.#now();
        });
        return entry.promise;
    }

    /** The search of files could not reach the index: that is what "unavailable" is, whatever the indexer says. */
    markDown() {
        this.#down = true;
    }

    /**
     * A search of files got its answer from the index: it is there again, whatever was said before.
     * Called at every such search, so a read still fresh is kept when nothing was down.
     */
    answered() {
        if (!this.#down)
            return;
        this.#down = false;
        this.#entry = null;
    }

    /** The sources start anew and will try again. */
    markUp() {
        this.#down = false;
        this.#entry = null;
    }

    destroy() {
        this.#lifetime.cancel();
        this.#entry = null;
    }
}
