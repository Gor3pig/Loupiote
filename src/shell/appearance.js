// SPDX-FileCopyrightText: 2026 Luciole contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Shell from 'gi://Shell';

import {backgroundWithAlpha} from '../core/appearance.js';

const BLUR_NAME = 'luciole-blur';

/**
 * Draws an actor's background (the one its stylesheet gives it) at an opacity, in percent. At 100
 * the actor is left to its stylesheet.
 */
export function setBackgroundOpacity(actor, opacity) {
    // The stylesheet's colour is read without any opacity set before.
    actor.set_style(null);
    actor.ensure_style();
    const css = backgroundWithAlpha(actor.get_theme_node().get_background_color(), opacity);
    if (css !== null)
        actor.set_style(`background-color: ${css};`);
}

/**
 * Blurs what is behind an actor (the shell's own blur, as on the lock screen) by a radius in
 * pixels, or stops with 0.
 */
export function setBackgroundBlur(actor, radius) {
    const effect = actor.get_effect(BLUR_NAME);
    if (radius > 0 && !effect) {
        actor.add_effect_with_name(BLUR_NAME, new Shell.BlurEffect({
            mode: Shell.BlurMode.BACKGROUND,
            radius,
            brightness: 1,
        }));
    } else if (radius > 0) {
        effect.radius = radius;
    } else if (effect) {
        actor.remove_effect(effect);
    }
}

/** Whether an actor's background is blurred now. */
export function hasBackgroundBlur(actor) {
    return actor.get_effect(BLUR_NAME) !== null;
}
