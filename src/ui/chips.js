// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Atk from 'gi://Atk';
import St from 'gi://St';

/**
 * The chips under the field: "All" and one per source the search can be
 * restricted to. Hidden when there is nothing to choose.
 */
export class CategoryChips {
    #chips = new Map();

    constructor() {
        this.actor = new St.BoxLayout({style_class: 'loupiote-chips', visible: false});
    }

    /**
     * @param {Array<{id: string | null, name: string}>} categories - "All" (id null) first, or none
     * @param {(id: string | null) => void} onChoose - a chip was clicked
     */
    build(categories, onChoose) {
        this.actor.destroy_all_children();
        this.#chips.clear();
        for (const category of categories) {
            const chip = new St.Button({
                style_class: 'loupiote-chip',
                label: category.name,
                // Reached with Ctrl+digit or the pointer: Tab keeps jumping between sections.
                can_focus: false,
                reactive: true,
                track_hover: true,
            });
            chip.accessible_role = Atk.Role.TOGGLE_BUTTON;
            chip.accessible_name = category.name;
            chip.connect('clicked', () => onChoose(category.id));
            this.actor.add_child(chip);
            this.#chips.set(category.id, chip);
        }
        this.actor.visible = categories.length > 0;
    }

    /** Marks the chip of `id` as the one chosen. */
    mark(id) {
        for (const [chipId, chip] of this.#chips) {
            const selected = chipId === id;
            chip.set_checked(selected);
            if (selected)
                chip.add_accessible_state(Atk.StateType.CHECKED);
            else
                chip.remove_accessible_state(Atk.StateType.CHECKED);
        }
    }
}
