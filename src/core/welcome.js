// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// The welcome line under the field: shown the first times the window opens, until the user types
// (then it has been understood) or has seen it that many times. Pure: the window draws it, the
// settings keep the count.

/** How many openings show the line. */
export const WELCOME_OPENINGS = 3;

/** The count as it is kept, read safely: a whole number from 0 to WELCOME_OPENINGS (anything else counts as seen). */
export function readSeen(value) {
    return Number.isInteger(value) && value >= 0 && value < WELCOME_OPENINGS ? value : WELCOME_OPENINGS;
}

/**
 * The line to show for an opening, or null when it has been seen enough.
 *
 * @param {number} seen - the openings that showed it so far
 * @param {(text: string) => string} gettext
 */
export function welcomeLine(seen, gettext) {
    return readSeen(seen) < WELCOME_OPENINGS ? gettext('Type to search · ? for help · Esc to close') : null;
}

/** The count once one more opening showed the line. */
export function afterShown(seen) {
    return Math.min(readSeen(seen) + 1, WELCOME_OPENINGS);
}
