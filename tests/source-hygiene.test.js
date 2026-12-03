// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// "Trojan Source": invisible bidirectional characters in a source file make code read
// differently from how it runs. None may appear in the repository, in any text file; where one is
// needed (the code that removes them, the tests that feed them) it is written as an escape.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {assertEquals, test} from './harness.js';

const ROOT = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent();
const TEXT_FILE = /\.(js|json|css|xml|sh|md|po|pot|html)$/;
const SKIP = new Set(['node_modules', '.git', '_local', 'locale', 'dist']);
// Files that are not text: skipped when looking for a retired name (every other file is read).
const BINARY_FILE = /\.(png|mo|zip|gz|jpg|ico|woff2?)$/;
// What the project publishes (the rest of the folder is not part of it): these folders, and these files
// of the root.
const PUBLISHED_FOLDERS = ['src', 'tests', 'docs', 'data', '.github'];
const PUBLISHED_ROOT_FILES = ['README.md', 'README.fr.md', 'Makefile', 'package.json', 'package-lock.json',
    'eslint.config.js', 'LICENSE', '.gitignore', '.gitattributes', '.editorconfig'];
const RISKY = /[\u2028\u2029\u202a-\u202e\u2066-\u2069\u200e\u200f\ufeff\u200b-\u200d]/u;

function* textFiles(dir, accept = name => TEXT_FILE.test(name)) {
    const enumerator = dir.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NONE, null);
    for (let info = enumerator.next_file(null); info; info = enumerator.next_file(null)) {
        const name = info.get_name();
        if (SKIP.has(name))
            continue;
        const child = dir.get_child(name);
        if (info.get_file_type() === Gio.FileType.DIRECTORY)
            yield* textFiles(child, accept);
        else if (accept(name))
            yield child;
    }
}

// Names that must not appear anywhere in the project: in a file, a file name, a comment, a test. Only
// the digest of each is kept here, so this list does not spell them. A name is looked for as a run of
// `length` letters, case and accents ignored, inside any run of letters (so "FooBar", "foo_bar" and
// "FOOBARS" are all found), and the digest is that of the lowercase run.
const RETIRED = [
    {length: 7, sha256: '47bf7ff9ab200eff935f53a5827913116da6ac71c9a1d5a1726f457c5d84eea0'},
];

function digest(text) {
    return GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, text, -1);
}

/** True if a run of letters of `text` holds, anywhere, a retired name. */
function holdsRetiredName(text, retired) {
    const letters = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[a-z]+/g) ?? [];
    const digests = new Map(retired.map(({length, sha256}) => [length, sha256]));
    for (const run of letters) {
        for (const [length, sha256] of digests) {
            for (let at = 0; at + length <= run.length; at++) {
                if (digest(run.slice(at, at + length)) === sha256)
                    return true;
            }
        }
    }
    return false;
}

test('a retired name is found in a text however it is written, and only then', () => {
    const retired = [{length: 7, sha256: digest('zorglub')}];
    assertEquals(holdsRetiredName('zorglub', retired), true);
    assertEquals(holdsRetiredName('The ZORGLUB panel', retired), true);
    assertEquals(holdsRetiredName('zorglubPanel', retired), true);
    assertEquals(holdsRetiredName('my_zorglubs-1', retired), true);
    assertEquals(holdsRetiredName('Zörglub', retired), true);
    assertEquals(holdsRetiredName('zorglu', retired), false);
    assertEquals(holdsRetiredName('zorg lub', retired), false);
    assertEquals(holdsRetiredName('', retired), false);
});

test('no retired name in any file or file name of the project', () => {
    const found = [];
    const published = [];
    for (const name of PUBLISHED_FOLDERS) {
        const folder = ROOT.get_child(name);
        if (folder.query_exists(null))
            published.push(...textFiles(folder, fileName => !BINARY_FILE.test(fileName)));
    }
    for (const name of PUBLISHED_ROOT_FILES) {
        if (ROOT.get_child(name).query_exists(null))
            published.push(ROOT.get_child(name));
    }
    for (const file of published) {
        const path = ROOT.get_relative_path(file);
        const [, bytes] = file.load_contents(null);
        if (holdsRetiredName(path, RETIRED) || holdsRetiredName(new TextDecoder().decode(bytes), RETIRED))
            found.push(path);
    }
    assertEquals(found, []);
});

test('no invisible bidirectional or zero-width character in any source file', () => {
    const found = [];
    for (const file of textFiles(ROOT)) {
        const [, bytes] = file.load_contents(null);
        const text = new TextDecoder().decode(bytes);
        const at = text.search(RISKY);
        if (at >= 0)
            found.push(`${ROOT.get_relative_path(file)}: U+${text.codePointAt(at).toString(16).padStart(4, '0')}`);
    }
    assertEquals(found, []);
});
