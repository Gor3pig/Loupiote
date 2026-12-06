// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Reads what is typed to start a timer: "timer 10 min", "minuteur 1h30 thé", "timer 25m", "timer for 90 s".
// Pure: the text in, what it asks for out. The whole text must be understood: a keyword, one length of
// time, and an optional name, in that order or with the name first. Anything else is not a timer.

import {fold, sanitizeLabel} from './text.js';

export const MIN_SECONDS = 1;
export const MAX_SECONDS = 24 * 3600;
export const MAX_LABEL = 40;

const KEYWORDS = new Set(['minuteur', 'timer']);
// Words that may stand between the keyword and the length, or before the name.
const CONNECTORS = new Set(['de', 'of', 'for', 'pour', 'a', 'to', 'named', 'nomme', ':', '-']);
const UNITS = new Map([
    ['h', 3600], ['hr', 3600], ['hrs', 3600], ['heure', 3600], ['heures', 3600], ['hour', 3600], ['hours', 3600],
    ['m', 60], ['mn', 60], ['min', 60], ['mins', 60], ['minute', 60], ['minutes', 60],
    ['s', 1], ['sec', 1], ['secs', 1], ['seconde', 1], ['secondes', 1], ['second', 1], ['seconds', 1],
]);
const HOURS = new Set(['h', 'hr', 'hrs', 'heure', 'heures', 'hour', 'hours']);
const NUMBER = /^(\d{1,6}(?:[.,]\d{1,3})?)$/;
const GLUED = /^(\d{1,6}(?:[.,]\d{1,3})?)([a-z]+)$/;
const HOURS_AND_MINUTES = /^(\d{1,3})h(\d{1,2})(?:m|mn|min|mins|minutes?)?$/;

const toNumber = text => Number(text.replace(',', '.'));

// A length of time starting at words[start]: {seconds, used} (used: how many words), or null.
function lengthAt(words, start) {
    let seconds = 0;
    let used = 0;
    let lastWasHours = false;
    let any = false;
    while (start + used < words.length) {
        const word = words[start + used];
        const next = words[start + used + 1];
        let match = HOURS_AND_MINUTES.exec(word);
        if (match) {
            if (Number(match[2]) > 59)
                return any ? {seconds, used} : null;
            seconds += Number(match[1]) * 3600 + Number(match[2]) * 60;
            used += 1;
            lastWasHours = false;
            any = true;
            continue;
        }
        match = GLUED.exec(word);
        if (match && UNITS.has(match[2])) {
            seconds += toNumber(match[1]) * UNITS.get(match[2]);
            lastWasHours = HOURS.has(match[2]);
            used += 1;
            any = true;
            continue;
        }
        match = NUMBER.exec(word);
        if (match && next !== undefined && UNITS.has(next)) {
            seconds += toNumber(match[1]) * UNITS.get(next);
            lastWasHours = HOURS.has(next);
            used += 2;
            any = true;
            continue;
        }
        // "1 h 30": minutes without their unit, right after hours.
        if (match && lastWasHours && /^\d{1,2}$/.test(word) && Number(word) <= 59) {
            seconds += Number(word) * 60;
            used += 1;
            lastWasHours = false;
            continue;
        }
        break;
    }
    return any ? {seconds, used} : null;
}

/**
 * What the text asks for: {kind: 'start', seconds, label} for a timer to start (label is '' without a name),
 * {kind: 'list'} for the keyword alone (the running timers), {kind: 'needsUnit'} when there is a number
 * but no unit to go with it ("timer 10"), or null for anything else.
 *
 * @param {string} text
 * @returns {{kind: 'start', seconds: number, label: string} | {kind: 'list'} | {kind: 'needsUnit'} | null}
 */
export function parseTimer(text) {
    if (typeof text !== 'string' || text.length > 80)
        return null;
    const words = text.trim().replace(/[?!.]+$/, '').split(/\s+/).filter(word => word !== '');
    if (words.length === 0)
        return null;
    const folded = words.map(word => fold(word).toLowerCase());
    if (!KEYWORDS.has(folded[0]))
        return null;
    if (words.length === 1)
        return {kind: 'list'};
    // The length is the first one met after the keyword, whatever comes before it is a name.
    for (let start = 1; start < words.length; start++) {
        const found = lengthAt(folded, start);
        if (!found)
            continue;
        const seconds = Math.round(found.seconds);
        if (seconds < MIN_SECONDS || seconds > MAX_SECONDS)
            return null;
        const name = [...words.slice(1, start), ...words.slice(start + found.used)];
        const foldedName = [...folded.slice(1, start), ...folded.slice(start + found.used)];
        // Connectors at the edges of the name ("for", "pour", "-") are not part of it.
        while (foldedName.length > 0 && CONNECTORS.has(foldedName[0])) {
            name.shift();
            foldedName.shift();
        }
        while (foldedName.length > 0 && CONNECTORS.has(foldedName[foldedName.length - 1])) {
            name.pop();
            foldedName.pop();
        }
        const label = sanitizeLabel(name.join(' ')).slice(0, MAX_LABEL).trim();
        return {kind: 'start', seconds, label};
    }
    // "timer 10": a number alone could be minutes or seconds, so nothing is guessed: say what is missing.
    if (folded.slice(1).some(word => NUMBER.test(word)))
        return {kind: 'needsUnit'};
    return null;
}
