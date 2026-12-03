// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Pango from 'gi://Pango';
import St from 'gi://St';

import {placeTip, tipAnchor} from '../core/layout.js';
import * as compat from '../shell/compat.js';

/**
 * The whole path of a row whose folder is cut short: a small text over the launcher, next to the
 * pointer, shown after the pointer rested still on the row. It takes no event (the pointer goes
 * through it), and is made when first needed and destroyed with the launcher.
 */
export class PathTip {
    #actor = null;

    /**
     * @param {string} text - the whole path
     * @param {{x: number, y: number}} point - where the pointer is, on the screen
     */
    show(text, point) {
        const monitor = compat.activeMonitor();
        if (!monitor)
            return;
        if (!this.#actor) {
            const actor = new St.Label({style_class: 'loupiote-tip', reactive: false, visible: false});
            actor.clutter_text.line_wrap = true;
            actor.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
            actor.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            compat.addToUiGroup(actor);
            this.#actor = actor;
        }
        const actor = this.#actor;
        actor.text = text;
        actor.show();
        const [, width] = actor.get_preferred_width(-1);
        const [, height] = actor.get_preferred_height(width);
        const {x, y} = placeTip(tipAnchor(point), {width, height}, monitor);
        actor.set_position(Math.round(x), Math.round(y));
    }

    hide() {
        this.#actor?.hide();
    }

    destroy() {
        this.#actor?.destroy();
        this.#actor = null;
    }
}
