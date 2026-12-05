// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

// Longest text the search field takes (typed or pasted); a query is a few words.
const MAX_QUERY_LENGTH = 256;

/**
 * The search field of the launcher: the search icon, the type of file the
 * search is restricted to ("PDF"), the place of a remembered search ("2 of 3")
 * and, in grey after the text, the rest of a path typed. What the keys do is
 * the launcher's business.
 */
export class SearchField {
    #entry;
    #typeLabel;
    #hint;
    // The time read in the text ("Last week"), at the end of the field; a click on it leaves the time out.
    #dateChip;
    #onDateClear = null;
    // The rest of a path typed, in grey after the text: what Tab would add.
    #ghost;

    /** @param {(text: string) => string} gettext */
    constructor(gettext) {
        const _ = gettext;
        const entry = new St.Entry({
            style_class: 'loupiote-entry',
            hint_text: _('Search applications and files'),
            can_focus: true,
            x_expand: true,
        });
        const prefix = new St.BoxLayout({y_align: Clutter.ActorAlign.CENTER});
        prefix.add_child(new St.Icon({
            style_class: 'loupiote-entry-icon',
            icon_name: 'edit-find-symbolic',
        }));
        const typeLabel = new St.Label({style_class: 'loupiote-type-chip', y_align: Clutter.ActorAlign.CENTER, visible: false});
        prefix.add_child(typeLabel);
        entry.set_primary_icon(prefix);
        entry.accessible_name = _('Search');
        // Shown while a remembered search is on screen.
        const hint = new St.Label({style_class: 'loupiote-history-hint', y_align: Clutter.ActorAlign.CENTER, visible: false});
        const dateChip = new St.Button({
            style_class: 'loupiote-type-chip loupiote-date-chip', y_align: Clutter.ActorAlign.CENTER, visible: false, reactive: true, can_focus: false,
            accessible_name: _('Time read in the search'),
        });
        dateChip.connect('clicked', () => this.#onDateClear?.());
        const end = new St.BoxLayout({y_align: Clutter.ActorAlign.CENTER});
        end.add_child(hint);
        end.add_child(dateChip);
        entry.set_secondary_icon(end);
        entry.clutter_text.max_length = MAX_QUERY_LENGTH;

        // The field, with the rest of a path typed shown in grey over it, after the text.
        const box = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true});
        box.add_child(entry);
        // Over the field, a layer of its size where the grey text is put where the text ends.
        // (Bound to the field itself: laid out by its own content, it would move when that changes.)
        const ghostLayer = new Clutter.Actor();
        ghostLayer.add_constraint(new Clutter.BindConstraint({source: entry, coordinate: Clutter.BindCoordinate.ALL}));
        const ghost = new St.Label({style_class: 'loupiote-entry-ghost', visible: false});
        ghostLayer.add_child(ghost);
        box.add_child(ghostLayer);

        this.actor = box;
        this.#entry = entry;
        this.#typeLabel = typeLabel;
        this.#hint = hint;
        this.#dateChip = dateChip;
        this.#ghost = ghost;
    }

    /** @returns {St.Entry} */
    get entry() {
        return this.#entry;
    }

    /** The label of the type of file in the field ("PDF"), or null for none. */
    setType(label) {
        if (label === null) {
            this.#typeLabel.hide();
        } else {
            this.#typeLabel.set_text(label);
            this.#typeLabel.show();
        }
    }

    /**
     * The time read in the text, as the chip says it ("Last week ×"), or null for none.
     *
     * @param {string | null} label
     */
    setDate(label) {
        if (label === null) {
            this.#dateChip.hide();
            return;
        }
        this.#dateChip.set_label(`${label} ×`);
        this.#dateChip.show();
    }

    /** What to do when the chip is clicked. */
    onDateClear(callback) {
        this.#onDateClear = callback;
    }

    /** What is said of a remembered search on screen ("Previous search 2 of 3"), or null for nothing. */
    setHistoryHint(text) {
        if (text === null) {
            this.#hint.hide();
            return;
        }
        this.#hint.set_text(text);
        this.#hint.show();
    }

    /** Puts a completion in the field, the cursor at its end. */
    completeWith(text) {
        this.#entry.set_text(text);
        this.#entry.clutter_text.set_cursor_position(-1);
    }

    /**
     * Shows `rest` in grey after the text, where the text ends ("~/Doc" + "uments/"). Nothing when
     * it is empty, when the cursor is not at the end, or when the field scrolled (the text is too long).
     */
    showRest(rest) {
        const ghost = this.#ghost;
        const text = this.#entry.clutter_text;
        const value = text.get_text();
        const atEnd = text.get_cursor_position() === -1 || text.get_cursor_position() === value.length;
        const [found, x, y] = rest !== '' && atEnd ? text.position_to_coords(-1) : [false, 0, 0];
        if (!found) {
            ghost.hide();
            return;
        }
        // Just past the cursor (2 pixels wide unless the theme says otherwise), not under it.
        const after = x + (text.cursor_size > 0 ? text.cursor_size : 2) + 1;
        const [textX, textY] = text.get_transformed_position();
        const [layerX, layerY] = ghost.get_parent().get_transformed_position();
        const room = text.get_transformed_size()[0] - after;
        ghost.set_text(rest);
        ghost.set_position(Math.round(textX - layerX + after), Math.round(textY - layerY + y));
        // Only what fits in the field is shown.
        ghost.set_width(Math.max(0, Math.floor(room)));
        ghost.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        ghost.visible = room > 8;
    }
}
