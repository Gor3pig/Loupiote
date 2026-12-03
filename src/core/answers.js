// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// What the calculations on amounts have in common: a set of words, a text with holes to fill, the
// shape of an answer and a few ways to read tokens (quantity.js).

import {plainNumber} from './quantity.js';

export const set = (...words) => new Set(words);

/** Fills "{name}" in a text with values. */
export const fill = (text, values) => text.replace(/\{(\w+)\}/g, (whole, name) => (Object.hasOwn(values, name) ? values[name] : whole));

/** The shape of an answer: what the corpus checks (answer), what is shown (result, detail), what Ctrl+K copies (full). */
export const answer = (calc, fields, result, detail, extra = {}) =>
    ({kind: 'calc', calc, answer: {calc, ...fields}, result, detail, full: `${detail} = ${result}`, ...extra});

export const wordOf = token => (token?.type === 'word' ? token.w : null);

/** The quantities of a kind: [{token, index}]. */
export const quantities = (tokens, kind) => tokens.map((token, index) => ({token, index})).filter(({token}) => token.type === 'qty' && token.unit.kind === kind);

/** A number of seconds as "5 min 20 s", "2 h", "1 h 06 min 40 s", "45 s": what is nought at the end is left out. */
export function formatSeconds(total, locale) {
    const whole = Math.round(total);
    const [hours, minutes, seconds] = [Math.floor(whole / 3600), Math.floor((whole % 3600) / 60), whole % 60];
    const h = new Intl.NumberFormat(locale).format(hours);
    const two = number => String(number).padStart(2, '0');
    if (hours > 0) {
        if (minutes === 0 && seconds === 0)
            return `${h} h`;
        return seconds === 0 ? `${h} h ${two(minutes)} min` : `${h} h ${two(minutes)} min ${two(seconds)} s`;
    }
    if (minutes > 0)
        return `${minutes} min ${two(seconds)} s`;
    return `${seconds} s`;
}

/** A number of bits per second as "88,9 Mb/s" (bits, as telecoms count). */
export function formatRate(bitsPerSecond, locale) {
    const steps = [[1e12, 'Tb/s'], [1e9, 'Gb/s'], [1e6, 'Mb/s'], [1e3, 'kb/s']];
    const [size, name] = steps.find(([limit]) => bitsPerSecond >= limit) ?? [1, 'b/s'];
    return `${plainNumber(bitsPerSecond / size, locale)} ${name}`;
}

/** A number of bytes as "3,24 To" (decimal units, as the Files app counts), with the symbols given by the language. */
export function formatBytes(bytes, locale, symbols) {
    const steps = [[1e12, symbols.TB], [1e9, symbols.GB], [1e6, symbols.MB], [1e3, symbols.kB]];
    const [size, name] = steps.find(([limit]) => bytes >= limit) ?? [1, symbols.B];
    return `${plainNumber(bytes / size, locale)} ${name}`;
}
