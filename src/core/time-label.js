// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// What the chip in the search field says of a time read in the text ("Last week", "March 2025"):
// words of the language of the session. Pure: the translation and the language are given.

/**
 * @param {object | null} time - see readFileSyntax
 * @param {(text: string) => string} gettext
 * @param {string} locale - a BCP 47 tag, for the names of months
 * @returns {string | null}
 */
export function timeLabel(time, gettext, locale = 'en-US') {
    const _ = gettext;
    if (!time)
        return null;
    const by = {
        day: [_('Today'), _('Yesterday')],
        week: [_('This week'), _('Last week')],
        month: [_('This month'), _('Last month')],
        year: [_('This year'), _('Last year')],
    };
    switch (time.kind) {
    case 'day':
    case 'week':
    case 'month':
    case 'year':
        return by[time.kind][time.offset === 0 ? 0 : 1];
    case 'last': {
        const text = {
            day: _('Last %d days'), week: _('Last %d weeks'), month: _('Last %d months'), year: _('Last %d years'),
        }[time.unit];
        return text ? text.replace('%d', String(time.n)) : null;
    }
    case 'month-of': {
        let name;
        try {
            name = new Intl.DateTimeFormat(locale, {month: 'long', timeZone: 'UTC'}).format(new Date(Date.UTC(2001, time.month - 1, 15)));
        } catch {
            return null;
        }
        name = name.charAt(0).toUpperCase() + name.slice(1);
        return time.year === null ? name : `${name} ${time.year}`;
    }
    case 'year-of':
        return String(time.year);
    default:
        return null;
    }
}
