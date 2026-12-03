// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Writes the table of emoji and symbols (src/data/emoji.json) from the Unicode CLDR annotations,
// in French and English, with the Unicode licence next to it (see `make emoji`). The table is kept
// in the repository; run this again when Unicode adds emoji (the package cldr-emoji-annotation on
// Fedora, or a CLDR release unpacked: CLDR=<its common directory>).
//
//   gjs -m tests/tools/make-emoji.js
//
// Each line of the table is [character, French name, English name, French words, English words].

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const root = GLib.path_get_dirname(GLib.path_get_dirname(GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0])));
const cldr = GLib.getenv('CLDR') ?? '/usr/share/unicode/cldr/common';
const licence = GLib.getenv('CLDR_LICENSE') ?? '/usr/share/licenses/cldr-emoji-annotation/LICENSE';
const emojiData = GLib.getenv('EMOJI_DATA') ?? '/usr/share/unicode/ucd/emoji/emoji-data.txt';

function read(path) {
    return new TextDecoder().decode(Gio.File.new_for_path(path).load_contents(null)[1]);
}

const ENTITIES = {'&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': '\''};
const unescape = text => text.replace(/&(amp|lt|gt|quot|apos);/g, entity => ENTITIES[entity]);

// cp -> {name, words}
function annotations(path) {
    const found = new Map();
    for (const match of read(path).matchAll(/<annotation cp="([^"]+)"( type="tts")?>([^<]*)<\/annotation>/g)) {
        const cp = unescape(match[1]);
        const entry = found.get(cp) ?? {name: '', words: []};
        if (match[2])
            entry.name = unescape(match[3]).trim();
        else
            entry.words = unescape(match[3]).split('|').map(word => word.trim()).filter(word => word !== '');
        found.set(cp, entry);
    }
    return found;
}

// The French "œ" and "æ" are typed "oe" and "ae": both forms are kept.
const withPlainLetters = words => [...new Set(words.flatMap(word => (/[œæ]/i.test(word) ? [word, word.replace(/œ/g, 'oe').replace(/Œ/g, 'Oe').replace(/æ/g, 'ae')] : [word])))];

const fr = annotations(`${cldr}/annotations/fr.xml`);
const en = annotations(`${cldr}/annotations/en.xml`);
const frDerived = annotations(`${cldr}/annotationsDerived/fr.xml`);
const enDerived = annotations(`${cldr}/annotationsDerived/en.xml`);
// The flags are two regional indicators; skin tones and other derived sequences are left out.
const FLAG = /^[\u{1F1E6}-\u{1F1FF}]{2}$/u;
const characters = [...[...en.keys()].filter(cp => fr.has(cp)), ...[...enDerived.keys()].filter(cp => FLAG.test(cp) && frDerived.has(cp))];

// The single characters that are emoji but shown as text unless followed by U+FE0F ("❤" is a
// black heart, "❤️" the red one): they are written with it, as emoji keyboards do.
function codePoints(property) {
    const found = new Set();
    for (const line of read(emojiData).split('\n')) {
        const match = /^([0-9A-F]+)(?:\.\.([0-9A-F]+))?\s*;\s*(\w+)/.exec(line);
        if (match?.[3] !== property)
            continue;
        for (let cp = parseInt(match[1], 16); cp <= parseInt(match[2] ?? match[1], 16); cp++)
            found.add(cp);
    }
    return found;
}
const emoji = codePoints('Emoji');
const presentation = codePoints('Emoji_Presentation');
const shownAsEmoji = cp => {
    const points = [...cp];
    const first = points[0].codePointAt(0);
    return points.length === 1 && emoji.has(first) && !presentation.has(first) && first > 0xff ? `${cp}\uFE0F` : cp;
};

const rows = [];
for (const cp of characters) {
    const f = fr.get(cp) ?? frDerived.get(cp);
    const e = en.get(cp) ?? enDerived.get(cp);
    if (!f.name || !e.name)
        continue;
    // The French words with "oe" for "œ" too, the name included ("coeur rouge" for "cœur rouge").
    const frWords = withPlainLetters([f.name, ...f.words]).filter(word => word !== f.name);
    rows.push([shownAsEmoji(cp), f.name, e.name, frWords.join('|'), e.words.filter(word => word !== e.name).join('|')]);
}

const dir = Gio.File.new_for_path(GLib.build_filenamev([root, 'src', 'data']));
try {
    dir.make_directory_with_parents(null);
} catch (error) {
    if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS))
        throw error;
}
const write = (name, text) => dir.get_child(name).replace_contents(new TextEncoder().encode(text), null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
// Invisible characters (the joiner of composed emoji) are written escaped: the file shows no
// character a reader cannot see, and reads back the same.
const visible = text => text.replace(/[\u2028\u2029\u202a-\u202e\u2066-\u2069\u200b-\u200f\ufeff]/gu, char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
write('emoji.json', `[\n${rows.map(row => visible(JSON.stringify(row))).join(',\n')}\n]\n`);
write('emoji-LICENSE.txt', `The table emoji.json is made from the annotations of the Unicode Common Locale Data\nRepository (CLDR), under the licence below.\n\n${read(licence)}`);
print(`${rows.length} characters written to src/data/emoji.json`);
