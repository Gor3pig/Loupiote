// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Which mutants a quick run checks: those whose code was changed (with a margin), those that are new
// in their specification, and a random share of the others, so untouched code is still watched over
// time. Pure functions, used by run.js and tested on their own.

/**
 * The lines a unified diff with no context (git diff -U0) touches in the new file, as [first, last]
 * ranges (1-based). A hunk that only removes lines touches the line where they were.
 *
 * @param {string} diff
 * @returns {Array<[number, number]>}
 */
export function changedLineRanges(diff) {
    const ranges = [];
    for (const line of String(diff).split('\n')) {
        const match = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
        if (!match)
            continue;
        const start = Number(match[1]);
        const count = match[2] === undefined ? 1 : Number(match[2]);
        ranges.push(count === 0 ? [Math.max(1, start), Math.max(1, start)] : [start, start + count - 1]);
    }
    return ranges;
}

/**
 * The lines [first, last] (1-based) a piece of text occupies in a file, or null when it is not there
 * exactly once.
 */
export function linesOf(text, piece) {
    if (typeof text !== 'string' || typeof piece !== 'string' || piece === '')
        return null;
    const at = text.indexOf(piece);
    if (at < 0 || text.indexOf(piece, at + 1) >= 0)
        return null;
    const first = text.slice(0, at).split('\n').length;
    return [first, first + piece.split('\n').length - 1];
}

/** Whether [first, last] comes within `margin` lines of any of the ranges. */
export function touches([first, last], ranges, margin = 3) {
    return ranges.some(([start, end]) => first <= end + margin && last >= start - margin);
}

/** A small deterministic random generator, so a sample can be drawn again from its seed. */
function generator(seed) {
    let state = (Number(seed) >>> 0) || 1;
    return () => {
        state ^= state << 13;
        state >>>= 0;
        state ^= state >>> 17;
        state ^= state << 5;
        state >>>= 0;
        return state / 0x100000000;
    };
}

/**
 * A random share of the items (at least one when there are any and the share is above zero), the
 * same for the same seed.
 */
export function sample(items, share, seed) {
    if (!Array.isArray(items) || items.length === 0 || !(share > 0))
        return [];
    const random = generator(seed);
    const count = Math.min(items.length, Math.max(1, Math.ceil(items.length * share)));
    const pool = [...items];
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, count);
}

/** Whether a mutant is not in the earlier version of its specification (new, or changed). */
export function isNew(mutant, earlierMutants) {
    if (!Array.isArray(earlierMutants))
        return true;
    return !earlierMutants.some(earlier => earlier.file === mutant.file && earlier.old === mutant.old &&
        earlier.new === mutant.new && JSON.stringify(earlier.also ?? null) === JSON.stringify(mutant.also ?? null) &&
        JSON.stringify(earlier.command ?? null) === JSON.stringify(mutant.command ?? null));
}

/**
 * What a mutant's result depends on, as one text to hash: the whole tree of sources and tests (as a
 * fingerprint), the edits, the test that judges it, and the versions of the shell and of GJS. Its
 * label does not count. The same text means the same code, the same tests and the same programs:
 * a mutant the tests noticed then is noticed again.
 */
export function cacheKey({tree, mutant, command, versions}) {
    return JSON.stringify([
        String(tree), mutant.file, mutant.old, mutant.new, mutant.also ?? null, command, versions ?? null,
    ]);
}

/**
 * The relative modules a JavaScript text imports: `import … from`, `export … from`, a bare
 * `import '…'` and `import('…')` with a plain string. Anything that only looks like one (a comment
 * naming a type, say) counts too: an extra dependency only makes a test run when it need not.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function importedPaths(text) {
    const found = new Set();
    const patterns = [
        /\bfrom\s*(['"])([^'"\n]+)\1/g,
        /\bimport\s*(['"])([^'"\n]+)\1/g,
        /\bimport\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g,
    ];
    for (const pattern of patterns) {
        for (const match of String(text).matchAll(pattern)) {
            if (match[2].startsWith('.'))
                found.add(match[2]);
        }
    }
    return [...found];
}

/** Where `specifier`, imported by the file `from` (both relative to the project), points to. */
export function resolveImport(from, specifier) {
    const parts = from.split('/').slice(0, -1);
    for (const part of specifier.split('/')) {
        if (part === '..')
            parts.pop();
        else if (part !== '.' && part !== '')
            parts.push(part);
    }
    return parts.join('/');
}

// What test code does to look at a file other than by a plain import: such a test is always run.
// An import() of a written path is followed like any import; one of a computed path is a read.
const READS_FILES = /load_contents|enumerate_children|new_for_path|new_for_uri|\bimport\s*\(\s*[^'"\s]/;

/**
 * The test files that can notice a change to the file `target`, in the order worth running them:
 * those that import it, then those that reach it through other modules, then those that read files
 * themselves (they may look at it without importing it). A test that neither imports the file, even
 * indirectly, nor reads files cannot see the change: leaving it out never lets a mutant go unnoticed
 * that the whole suite would notice. A test whose imports cannot all be read is kept, to be safe.
 *
 * @param {string[]} tests - the test files, relative to the project ("tests/calc.test.js")
 * @param {string} target - the file a mutant changes, relative to the project
 * @param {(path: string) => string | null} readText - a file's text, or null when it cannot be read
 * @returns {string[] | null} the tests to run, or null when every test must (a target that is not
 *   a JavaScript module, such as a stylesheet, is only ever read)
 */
export function testsToRun(tests, target, readText) {
    if (!String(target).endsWith('.js'))
        return null;
    const texts = new Map();
    const textOf = path => {
        if (!texts.has(path))
            texts.set(path, readText(path));
        return texts.get(path);
    };
    const direct = [];
    const indirect = [];
    const readers = [];
    for (const test of tests) {
        const seen = new Set([test]);
        const queue = [test];
        let reaches = false;
        let reads = false;
        while (queue.length > 0) {
            const path = queue.shift();
            const text = textOf(path);
            if (text === null) {
                reads = true;
                continue;
            }
            if (path.startsWith('tests/') && READS_FILES.test(text))
                reads = true;
            for (const imported of importedPaths(text).map(specifier => resolveImport(path, specifier))) {
                if (imported === target)
                    reaches = true;
                if (!seen.has(imported)) {
                    seen.add(imported);
                    queue.push(imported);
                }
            }
        }
        const importsDirectly = importedPaths(textOf(test) ?? '').some(specifier => resolveImport(test, specifier) === target);
        if (importsDirectly)
            direct.push(test);
        else if (reaches)
            indirect.push(test);
        else if (reads)
            readers.push(test);
    }
    return [...direct, ...indirect, ...readers];
}
