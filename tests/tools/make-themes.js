// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Writes the stylesheets of the themes into src/themes (see `make themes`). They are generated
// from src/core/themes.js and kept in the repository; a test checks that they are up to date.
//
//   gjs -m tests/tools/make-themes.js

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {generatedStylesheets} from '../../src/core/themes.js';

const root = GLib.path_get_dirname(GLib.path_get_dirname(GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0])));
const dir = Gio.File.new_for_path(GLib.build_filenamev([root, 'src', 'themes']));
try {
    dir.make_directory_with_parents(null);
} catch (error) {
    if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS))
        throw error;
}
const sheets = generatedStylesheets();
const wanted = new Set(Object.keys(sheets));
// A sheet no longer generated is removed, so the directory holds exactly what the code makes.
const children = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
for (let info = children.next_file(null); info; info = children.next_file(null)) {
    if (info.get_name().endsWith('.css') && !wanted.has(info.get_name()))
        dir.get_child(info.get_name()).delete(null);
}
for (const [name, css] of Object.entries(sheets))
    dir.get_child(name).replace_contents(new TextEncoder().encode(css), null, false, Gio.FileCreateFlags.NONE, null);
print(`${wanted.size} stylesheets written to src/themes`);
