// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// The texts of a translation file (src/po/<language>.po), so that a test can say what a session in
// that language reads. Reads what the files hold: no plurals, no contexts (Loupiote has none).

import Gio from 'gi://Gio';

const decoder = new TextDecoder();

const unquote = text => JSON.parse(text);

/** A function that turns a text of the source into its translation, as gettext would. */
export function translator(language) {
    const file = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().get_child('src').get_child('po').get_child(`${language}.po`);
    const lines = decoder.decode(file.load_contents(null)[1]).split('\n');
    const texts = new Map();
    let id = null;
    let target = null;
    let current = null;
    for (const line of lines) {
        if (line.startsWith('msgid ')) {
            id = unquote(line.slice(6));
            target = 'id';
        } else if (line.startsWith('msgstr ')) {
            current = unquote(line.slice(7));
            target = 'str';
        } else if (line.startsWith('"')) {
            if (target === 'id')
                id += unquote(line);
            else if (target === 'str')
                current += unquote(line);
        } else if (line.trim() === '' && target === 'str') {
            texts.set(id, current);
            target = null;
        }
    }
    if (target === 'str')
        texts.set(id, current);
    return text => (texts.get(text) || text);
}
