// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Which terminal opens a folder, and how. Each installed terminal says, in its desktop entry, how it
// is started (Exec) and how it is told a folder to open in (X-TerminalArgDir, the key of the
// xdg-terminal-exec specification); the system may list the terminals it prefers, in order
// (xdg-terminals.list). This chooses one and builds its argument list, never a command line a shell
// would read. Pure functions.

// The terminals of GNOME, looked for in this order when nothing says which one, and how each opens
// in a folder when its entry does not say so.
export const KNOWN_TERMINALS = Object.freeze([
    // In a new window: without it, Ptyxis may add a tab to a window on another workspace.
    Object.freeze({id: 'org.gnome.Ptyxis.desktop', program: 'ptyxis', extra: Object.freeze(['--new-window']), argDir: '--working-directory='}),
    Object.freeze({id: 'org.gnome.Console.desktop', program: 'kgx', extra: Object.freeze([]), argDir: '--working-directory='}),
    Object.freeze({id: 'org.gnome.Terminal.desktop', program: 'gnome-terminal', extra: Object.freeze([]), argDir: '--working-directory='}),
]);

// The most entries read from a list of preferred terminals, and the longest line kept.
const MAX_LIST_ENTRIES = 64;
const MAX_LIST_LINE = 256;
const DESKTOP_ID = /^[A-Za-z0-9._-]+\.desktop$/;
// A line of the list may start with "+" or "-" (other directives of the specification), or "/" (a
// path): none of them names a terminal to use.
const DESCRIPTOR_PREFIXES = new Set(['+', '-', '/']);

/**
 * The desktop entries named in a list of preferred terminals (xdg-terminals.list), in order: one
 * per line, "#" starts a comment, an action after ":" is left out ("ghostty.desktop:new-window").
 *
 * @param {string} text
 * @returns {string[]}
 */
export function parseTerminalList(text) {
    if (typeof text !== 'string')
        return [];
    const ids = [];
    for (const raw of text.split('\n')) {
        const line = raw.trim();
        // A comment ("#") is not shaped like a desktop entry's name, and is left out below.
        if (line === '' || line.length > MAX_LIST_LINE)
            continue;
        const id = line.split(':')[0];
        if (DESCRIPTOR_PREFIXES.has(id[0]))
            continue;
        if (DESKTOP_ID.test(id) && !ids.includes(id))
            ids.push(id);
        if (ids.length >= MAX_LIST_ENTRIES)
            break;
    }
    return ids;
}

/**
 * The arguments a desktop entry's Exec gives, without its field codes (%f, %U...): a terminal is
 * started on its own, not on files. Null when nothing is left to start.
 *
 * @param {string[]} argv - Exec, already split into arguments
 * @returns {string[] | null}
 */
export function execWithoutFieldCodes(argv) {
    if (!Array.isArray(argv) || argv.some(arg => typeof arg !== 'string'))
        return null;
    const kept = argv
        .filter(arg => !/^%[a-zA-Z]$/.test(arg))
        .map(arg => arg.replaceAll('%%', '%'));
    return kept.length > 0 && kept[0] !== '' ? kept : null;
}

/**
 * The terminals that can open in a folder, from the installed desktop entries: the program found,
 * and the argument for the folder from the entry, or from KNOWN_TERMINALS for GNOME's own.
 *
 * @param {Array<{id: string, name: string, exec: string[], argDir?: string | null}>} entries
 * @param {(program: string) => string | null} findProgram - a program's full path, or null
 * @returns {Array<{id: string, name: string, argv: string[], argDir: string}>}
 */
export function usableTerminals(entries, findProgram) {
    if (!Array.isArray(entries))
        return [];
    const usable = [];
    for (const entry of entries) {
        if (typeof entry?.id !== 'string' || typeof entry.name !== 'string' || entry.name === '')
            continue;
        const exec = execWithoutFieldCodes(entry.exec);
        if (!exec)
            continue;
        const path = findProgram(exec[0]);
        // Only a program found as a full path is started.
        if (typeof path !== 'string' || !path.startsWith('/'))
            continue;
        const program = exec[0].slice(exec[0].lastIndexOf('/') + 1);
        const known = KNOWN_TERMINALS.find(t => t.program === program);
        const argDir = typeof entry.argDir === 'string' && entry.argDir.trim() !== '' ? entry.argDir.trim() : known?.argDir;
        if (!argDir)
            continue;
        const extra = known ? known.extra.filter(arg => !exec.includes(arg)) : [];
        if (usable.some(t => t.id === entry.id))
            continue;
        usable.push({id: entry.id, name: entry.name, argv: [path, ...exec.slice(1), ...extra], argDir});
    }
    return usable;
}

/**
 * The terminal to use: the one chosen when it is usable; otherwise ("" or one no longer there) the
 * first usable one the system prefers, then GNOME's own in their order, then the first by name.
 *
 * @param {ReturnType<typeof usableTerminals>} usable
 * @param {string} choice - a desktop entry id, or "" for automatic
 * @param {string[]} preferred - from the lists of preferred terminals, in order
 * @returns {{id: string, name: string, argvFor: (dir: string) => string[]} | null}
 */
export function chooseTerminal(usable, choice, preferred = []) {
    if (!Array.isArray(usable) || usable.length === 0)
        return null;
    const byId = id => usable.find(t => t.id === id);
    const picked = (choice ? byId(choice) : null) ??
        (Array.isArray(preferred) ? preferred : []).map(byId).find(Boolean) ??
        KNOWN_TERMINALS.map(t => byId(t.id)).find(Boolean) ??
        [...usable].sort((a, b) => a.name.localeCompare(b.name))[0];
    return {id: picked.id, name: picked.name, argvFor: dir => folderArgv(picked, dir)};
}

/**
 * The arguments that open a terminal in a folder: "--working-directory=" is joined to the folder,
 * "--working-directory" takes it as the next argument, as the specification says.
 */
export function folderArgv(terminal, dir) {
    const argDir = terminal.argDir;
    return argDir.endsWith('=') ? [...terminal.argv, `${argDir}${dir}`] : [...terminal.argv, argDir, dir];
}
