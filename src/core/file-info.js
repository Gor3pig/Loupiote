// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// What the grey line under a file says besides its folder: when it was last changed and how big it
// is ("yesterday · 184 kB"). A folder has only a date. Pure: the time, the zone, the language and
// the translation come in as arguments.

import {formatBytes} from './answers.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// The formatters, made once for each language and time zone: making one costs far more than using it,
// and a search shows a line for each of up to two hundred files.
const formatters = new Map();

function formatter(kind, key, make) {
    const id = `${kind}\u0000${key}`;
    let made = formatters.get(id);
    if (!made) {
        // A handful at most (the user's language and zone); bounded all the same.
        if (formatters.size >= 32)
            formatters.clear();
        made = make();
        formatters.set(id, made);
    }
    return made;
}

// The day a moment falls on in a time zone, as a day count (so that two moments can be told apart by whole days).
function dayNumber(ms, zone) {
    const days = formatter('day', zone, () => new Intl.DateTimeFormat('en-CA', {timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit'}));
    const [year, month, day] = days.format(ms).split('-').map(Number);
    return Math.round(Date.UTC(year, month - 1, day) / DAY_MS);
}

/**
 * When a file changed: "today", "yesterday", "3 days ago", "2 weeks ago" up to four weeks, then the
 * date ("14 Oct 2026"). Null when the date is not one.
 *
 * @param {string | number | Date} modified
 * @param {{now: number, zone: string, locale: string}} context
 */
export function formatWhen(modified, {now, zone, locale}) {
    const ms = new Date(modified).getTime();
    if (!Number.isFinite(ms) || !Number.isFinite(now))
        return null;
    const days = dayNumber(now, zone) - dayNumber(ms, zone);
    if (days >= 0 && days < 28) {
        const relative = formatter('relative', locale, () => new Intl.RelativeTimeFormat(locale, {numeric: 'auto'}));
        return days < 7 ? relative.format(-days, 'day') : relative.format(-Math.floor(days / 7), 'week');
    }
    return formatter('date', `${locale}\u0000${zone}`, () => new Intl.DateTimeFormat(locale, {timeZone: zone, day: 'numeric', month: 'short', year: 'numeric'})).format(ms);
}

/**
 * The text added to the folder of a file or of a folder: "yesterday · 184 kB". Null when nothing is known.
 *
 * @param {{modified?: string, size?: number | null, folder?: boolean}} row
 * @param {{now: number, zone: string, locale: string, gettext: (text: string) => string, date?: boolean, size?: boolean}} context - date and size: false leaves that one out
 */
export function fileInfoParts(row, {now, zone, locale, gettext, date = true, size = true}) {
    const parts = [];
    const when = date && row.modified ? formatWhen(row.modified, {now, zone, locale}) : null;
    if (when)
        parts.push(when);
    if (size && !row.folder && Number.isFinite(row.size) && row.size >= 0) {
        const symbols = {B: gettext('B'), kB: gettext('kB'), MB: gettext('MB'), GB: gettext('GB'), TB: gettext('TB')};
        parts.push(formatBytes(row.size, locale, symbols));
    }
    return parts;
}

/** The same, as one text: "yesterday · 184 kB" (null when there is nothing to say). */
export function fileInfo(row, context) {
    const parts = fileInfoParts(row, context);
    return parts.length ? parts.join(' · ') : null;
}

/**
 * The line "folder · yesterday · 184 kB" cut in two, so that the folder may be shortened to make
 * room and what comes after it never is: {head: the folder, tail: " · yesterday · 184 kB"}. Null when
 * the line does not end with the tail (a result of another source), which is then shown as one text.
 *
 * @param {unknown} subtitle
 * @param {unknown} tail - what fileInfo said, without the separator
 */
export function splitSubtitle(subtitle, tail) {
    if (typeof subtitle !== 'string' || typeof tail !== 'string' || tail === '')
        return null;
    const suffix = ` · ${tail}`;
    if (!subtitle.endsWith(suffix) || subtitle.length === suffix.length)
        return null;
    return {head: subtitle.slice(0, subtitle.length - suffix.length), tail: suffix};
}
