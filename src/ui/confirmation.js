// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import St from 'gi://St';

/** Where "Path copied" (and the like) is said for a moment before the window closes. */
export class Confirmation {
    #rows;

    constructor() {
        this.actor = new St.BoxLayout({style_class: 'loupiote-menu', orientation: Clutter.Orientation.VERTICAL, visible: false});
        this.#rows = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL});
        this.actor.add_child(this.#rows);
    }

    /** Says `text`, with a check mark. */
    say(text) {
        this.#rows.destroy_all_children();
        const row = new St.BoxLayout({style_class: 'loupiote-menu-confirmation'});
        row.add_child(new St.Icon({icon_name: 'object-select-symbolic', style_class: 'loupiote-menu-check'}));
        row.add_child(new St.Label({text, y_align: Clutter.ActorAlign.CENTER}));
        this.#rows.add_child(row);
    }
}
