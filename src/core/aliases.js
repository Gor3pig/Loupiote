// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Personal aliases: a short word the user chose ("ff", "docs") that stands for an application, a
// file or a folder. Typed alone, it brings that target to the top. Pure: the list comes from the
// settings as [name, kind, target] triples and is checked here, whatever was written there.

import {fold, wordStarts} from './text.js';

export const MAX_ALIASES = 50;
export const MAX_NAME_LENGTH = 24;
const MAX_TARGET_LENGTH = 1024;
export const KINDS = Object.freeze(['app', 'path']);

/** The form an alias is compared in: folded, no space around; null when it is not usable. */
export function aliasKey(name) {
    if (typeof name !== 'string')
        return null;
    const key = fold(name).trim();
    // One word: letters, digits and a few signs; no space, so that it is never a sentence typed.
    return key.length <= MAX_NAME_LENGTH && /^[\p{L}\p{N}._+#-]+$/u.test(key) ? key : null;
}

/**
 * The aliases of the settings, as {name, key, kind, target}: what is malformed is left out, and so is
 * a second alias with the same name (the first stays), and whatever goes beyond MAX_ALIASES.
 *
 * @param {unknown} value
 */
export function readAliases(value) {
    if (!Array.isArray(value))
        return [];
    const seen = new Set();
    const aliases = [];
    for (const entry of value) {
        if (aliases.length >= MAX_ALIASES)
            break;
        if (!Array.isArray(entry) || entry.length !== 3)
            continue;
        const [name, kind, target] = entry;
        const key = aliasKey(name);
        if (key === null || seen.has(key) || !KINDS.includes(kind))
            continue;
        if (typeof target !== 'string' || target.trim() === '' || target.length > MAX_TARGET_LENGTH)
            continue;
        seen.add(key);
        aliases.push({name: name.trim(), key, kind, target: target.trim()});
    }
    return aliases;
}

/** The alias a text is, whole (any letter case or accent), or null. */
export function findAlias(aliases, text) {
    const key = aliasKey(text);
    return key === null ? null : aliases.find(alias => alias.key === key) ?? null;
}

/**
 * The list with one alias added or replaced (the same name), as triples for the settings; null when
 * the alias is not valid or the list is full.
 */
export function withAlias(value, name, kind, target) {
    const key = aliasKey(name);
    const [candidate] = readAliases([[name, kind, target]]);
    if (key === null || !candidate)
        return null;
    const others = readAliases(value).filter(alias => alias.key !== key);
    if (others.length >= MAX_ALIASES)
        return null;
    return [...others, candidate].map(alias => [alias.name, alias.kind, alias.target]);
}

/** The list without the alias of that name, as triples for the settings. */
export function withoutAlias(value, name) {
    const key = aliasKey(name);
    return readAliases(value).filter(alias => alias.key !== key).map(alias => [alias.name, alias.kind, alias.target]);
}

/**
 * The first application the word is already the beginning of (of its name, or of one of its
 * words): typed in Loupiote it would already bring that one up, so the alias will go in front of
 * it. Only a warning: the alias can still be added. A single letter says nothing and is left alone.
 *
 * @param {string} name - what is being typed as an alias
 * @param {string[]} appNames - the names of the installed applications
 * @returns {string | null}
 */
export function appItShadows(name, appNames) {
    const key = aliasKey(name);
    if (key === null || key.length < 2 || !Array.isArray(appNames))
        return null;
    for (const appName of appNames) {
        if (typeof appName !== 'string')
            continue;
        const folded = fold(appName);
        if (folded.startsWith(key) || wordStarts(folded).some(start => folded.startsWith(key, start)))
            return appName;
    }
    return null;
}
