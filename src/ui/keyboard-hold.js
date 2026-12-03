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

    constructor(log) {
        this.#log = log;
    }

    /**
     * Takes the keyboard for `actor`. False (logged) when GNOME refuses it.
     *
     * @param {object} actor
     */
    take(actor) {
        try {
            this.#grab = compat.pushModal(actor);
        } catch (error) {
            this.#log.error('could not grab the keyboard', error);
            return false;
        }
        return true;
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
