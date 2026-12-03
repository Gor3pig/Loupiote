// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// How see-through the launcher is. Pure arithmetic: the shell reads the background its stylesheet
// gives the window (or the menu), and draws it again with this much of it let through. Only the
// background: the text and the icons stay as they are.

export const OPACITY_MIN = 60;
export const OPACITY_MAX = 100;

/** A whole percentage between OPACITY_MIN and OPACITY_MAX; anything else is fully opaque. */
export function normalizeOpacity(value) {
    if (!Number.isInteger(value) || value > OPACITY_MAX)
        return OPACITY_MAX;
    return Math.max(OPACITY_MIN, value);
}

/**
 * The background to draw for a colour of the stylesheet ({red, green, blue, alpha}, 0 to 255) at an
 * opacity, as CSS; null when it is drawn as the stylesheet says (fully opaque).
 */
export function backgroundWithAlpha(color, opacity) {
    const percent = normalizeOpacity(opacity);
    if (percent === OPACITY_MAX)
        return null;
    const alpha = Math.round((color.alpha / 255) * percent) / 100;
    return `rgba(${color.red}, ${color.green}, ${color.blue}, ${alpha})`;
}

// How far the blur spreads, in pixels, for each strength (medium is the lock screen's).
export const BLUR_RADII = Object.freeze({light: 15, medium: 30, strong: 40});
export const DEFAULT_BLUR_STRENGTH = 'medium';

/** The radius of the blur for a strength ('light', 'medium', 'strong'); anything else is medium. */
export function blurRadius(strength) {
    return Object.hasOwn(BLUR_RADII, strength) ? BLUR_RADII[strength] : BLUR_RADII[DEFAULT_BLUR_STRENGTH];
}

/** Whether the background behind is blurred: asked for, and something of it shows through. */
export function blurApplies(blur, opacity) {
    return blur === true && normalizeOpacity(opacity) < OPACITY_MAX;
}

/**
 * The look of the menu of actions: the window's own when the menu is asked to be as see-through as
 * the window and the window is blurred; else fully opaque. Without the blur, the results under the
 * menu would read through it, mixed with its lines.
 *
 * @param {boolean} transparent - the setting "Transparent Menu of Actions"
 * @param {{opacity: number, blur: number}} windowLook - the window's opacity (percent) and blur radius
 * @returns {{opacity: number, blur: number}}
 */
export function menuLook(transparent, windowLook) {
    if (transparent === true && windowLook?.blur > 0)
        return windowLook;
    return {opacity: OPACITY_MAX, blur: 0};
}
