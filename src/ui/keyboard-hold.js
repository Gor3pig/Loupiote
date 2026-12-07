// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import * as compat from '../shell/compat.js';

/**
 * The keyboard held by the launcher while it is on screen (GNOME's modal grab),
 * and the watch on where the keyboard focus goes meanwhile.
 */
export class KeyboardHold {
    #log;
    #grab = null;
    #stopFocusWatch = null;
    // The actor holding the keyboard, and the watch on its destruction (see take).
    #actor = null;
    #destroyId = 0;

    constructor(log) {
        this.#log = log;
    }

    /**
     * Takes the keyboard for `actor`. False (logged) when GNOME refuses it.
     *
     * @param {object} actor
     */
    take(actor) {
        // Watched before the grab, so this runs before the shell's own watch: an actor destroyed while
        // it holds the keyboard (the shell stopping) has its grab given back by the shell itself.
        // Giving it back here too, as the focus moves meanwhile, would pop it twice.
        const destroyId = actor.connect('destroy', () => this.#lost());
        try {
            this.#grab = compat.pushModal(actor);
        } catch (error) {
            actor.disconnect(destroyId);
            this.#log.error('could not grab the keyboard', error);
            return false;
        }
        this.#actor = actor;
        this.#destroyId = destroyId;
        return true;
    }

    // The actor is going away with the grab: nothing to give back, nothing more to watch.
    #lost() {
        const stop = this.#stopFocusWatch;
        this.#stopFocusWatch = null;
        stop?.();
        this.#grab = null;
        this.#actor = null;
        this.#destroyId = 0;
    }

    /**
     * Calls `onFocusMoved` whenever the keyboard focus moves, until release().
     *
     * @param {() => void} onFocusMoved
     */
    watchFocus(onFocusMoved) {
        this.#stopFocusWatch = compat.connectKeyFocus(onFocusMoved);
    }

    /** Gives the keyboard back and stops watching the focus. Safe to call twice. */
    release() {
        const stop = this.#stopFocusWatch;
        this.#stopFocusWatch = null;
        if (stop)
            stop();
        if (this.#actor) {
            this.#actor.disconnect(this.#destroyId);
            this.#actor = null;
            this.#destroyId = 0;
        }
        const grab = this.#grab;
        this.#grab = null;
        if (!grab)
            return;
        try {
            compat.popModal(grab);
        } catch (error) {
            this.#log.error('could not release the keyboard', error);
        }
    }
}
