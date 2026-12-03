// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import St from 'gi://St';

/** The bar under the results: what Enter, Space and Ctrl+K do for the chosen result. */
export class HelpBar {
    constructor() {
        this.actor = new St.BoxLayout({style_class: 'loupiote-help-bar', x_expand: true, visible: false});
    }

    /** @param {Array<{label: string, key: string}>} items - see core/help-bar.js; none hides the bar */
    show(items) {
        const bar = this.actor;
        bar.destroy_all_children();
        // The bar spans the window (its line above too), its words on the right.
        bar.add_child(new St.Widget({x_expand: true}));
        for (const {label, key} of items) {
            const pair = new St.BoxLayout({style_class: 'loupiote-help-item'});
            pair.add_child(new St.Label({text: label, style_class: 'loupiote-help-label', y_align: Clutter.ActorAlign.CENTER}));
            pair.add_child(new St.Label({text: key, style_class: 'loupiote-help-key', y_align: Clutter.ActorAlign.CENTER}));
            bar.add_child(pair);
        }
        bar.visible = items.length > 0;
    }
}
