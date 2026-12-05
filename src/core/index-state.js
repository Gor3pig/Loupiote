// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// What the user is told when the file index of GNOME cannot be relied on: it is still being built
// (recent files may be missing) or it is not there at all (the search of files answers nothing).
// Pure: the facts come from the bus, read elsewhere. When a fact is unknown the answer is "ok",
// so that nothing is ever said on a doubt.

/**
 * @param {object} facts
 * @param {boolean | null} facts.endpoint - whether the index answers (running, or started by the bus on demand); null when not known
 * @param {string | null} facts.status - what the indexer says it is doing ("Idle"); null when not known
 * @param {number | null} facts.progress - 0..1; null when not known
 * @returns {{state: 'ok' | 'indexing' | 'unavailable', percent: number | null}}
 */
export function indexState({endpoint, status, progress}) {
    if (endpoint === false)
        return {state: 'unavailable', percent: null};
    if (typeof status === 'string' && status !== '' && status !== 'Idle' && Number.isFinite(progress) && progress >= 0 && progress < 1)
        return {state: 'indexing', percent: Math.min(99, Math.floor(progress * 100))};
    return {state: 'ok', percent: null};
}

/**
 * The line to show for a state, or null for none.
 *
 * @param {{state: string, percent: number | null} | null} info
 * @param {(text: string) => string} gettext
 * @param {string} [locale]
 */
export function indexNotice(info, gettext, locale = 'en-US') {
    const _ = gettext;
    if (!info)
        return null;
    if (info.state === 'unavailable')
        return _('Search of files is unavailable: turn it on in Settings › Search.');
    if (info.state === 'indexing') {
        let shown;
        try {
            shown = new Intl.NumberFormat(locale, {style: 'percent'}).format((info.percent ?? 0) / 100);
        } catch {
            shown = `${info.percent ?? 0}%`;
        }
        return _('Indexing in progress (%s): recent files may be missing.').replace('%s', shown);
    }
    return null;
}
