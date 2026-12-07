// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';

import {GRID_COLUMNS, emojiResults, emojiTable, emojiTerm, findEmoji, gridMove, isEmojiQuery} from '../src/core/emoji.js';
import {EmojiProvider, readEmojiTable} from '../src/providers/emoji.js';
import {recordingLog} from './fakes/provider.js';
import {assert, assertEquals, test} from './harness.js';

const ROWS = [
    ['💙', 'cœur bleu', 'blue heart', 'coeur bleu|bleu|cœur|coeur', 'blue|heart'],
    ['❤️', 'cœur rouge', 'red heart', 'coeur rouge|amour|cœur|coeur', 'heart|love|red'],
    ['→', 'flèche vers la droite', 'right-pointing arrow', 'droite|flèche', 'arrow|right'],
    ['€', 'euro', 'euro', 'devise|EUR', 'currency|EUR'],
    ['🥰', 'visage souriant avec cœurs', 'smiling face with hearts', 'visage souriant avec coeurs|amour|coeur', 'heart|love'],
];
const TABLE = emojiTable(ROWS);
const chars = found => found.map(({entry}) => entry.char);

test('emoji are asked for with ":", or with their chip chosen', () => {
    assertEquals(emojiTerm(':coeur'), 'coeur');
    assertEquals(emojiTerm('  : coeur '), 'coeur');
    assertEquals(emojiTerm(':'), '');
    assertEquals(emojiTerm('coeur'), null);
    assertEquals(emojiTerm('coeur', true), 'coeur', 'the chip chosen: any text is a name');
    assertEquals(emojiTerm(`:${'x'.repeat(100)}`).length, 40);
    assertEquals(emojiTerm(null), null);
    assertEquals([isEmojiQuery(':a'), isEmojiQuery(' :a'), isEmojiQuery('a:b')], [true, true, false]);
});

test('a name finds its emoji, in French and English, "coeur" for "cœur", the commonest first among equals', () => {
    assertEquals(chars(findEmoji(TABLE, 'coeur', 10)), ['❤️', '💙', '🥰']);
    assertEquals(chars(findEmoji(TABLE, 'heart', 10)), ['❤️', '💙', '🥰']);
    assertEquals(chars(findEmoji(TABLE, 'fleche', 10)), ['→']);
    assertEquals(chars(findEmoji(TABLE, 'euro', 10)), ['€'], 'the whole name first');
    assertEquals(chars(findEmoji(TABLE, 'amour', 10)), ['❤️', '🥰'], 'by a word');
    assertEquals(chars(findEmoji(TABLE, 'droite', 10)), ['→']);
    assertEquals(chars(findEmoji(TABLE, 'love', 10)), ['❤️', '🥰'], 'by an English word');
    const suits = emojiTable([['💙', 'cœur bleu', 'blue heart', 'coeur bleu', ''], ['♥', 'cœur', 'heart suit', 'coeur', '']]);
    assertEquals(chars(findEmoji(suits, 'coeur', 10)), ['♥', '💙'], 'the whole name before a name that only begins so');
    assertEquals(chars(findEmoji(TABLE, 'coeur', 1)), ['❤️']);
    assertEquals(findEmoji(TABLE, 'zzz', 10), []);
    assert(findEmoji(TABLE, 'euro', 1)[0].score > findEmoji(TABLE, 'devise', 1)[0].score, 'a name counts more than a word');
});

test('":" alone shows the commonest ones', () => {
    assertEquals(chars(findEmoji(TABLE, '', 10)), ['❤️']);
});

test('only sound lines of the table are kept', () => {
    const table = emojiTable([...ROWS, ['', 'a', 'b', '', ''], ['x', '', 'b', '', ''], ['x', 'a', '', '', ''], ['x', 'a'], ['x', 1, 'b', '', ''], null, 'line']);
    assertEquals(table.length, ROWS.length);
    assertEquals(emojiTable({}), []);
});

test('a result shows the character big and its name in the session\'s language', () => {
    const [french] = emojiResults(findEmoji(TABLE, 'rouge', 1), ':rouge', 'fr', text => text);
    assertEquals([french.title, french.glyph, french.data.copy, french.activationConfirmation], ['cœur rouge', '❤️', '❤️', 'Copied']);
    assertEquals(french.matchFields, [':rouge'], 'it answers the text typed as a whole');
    const [english] = emojiResults(findEmoji(TABLE, 'rouge', 1), ':rouge', 'en', text => text);
    assertEquals(english.title, 'red heart');
});

// A grid of 14 emoji between a row before and a row after.
const ITEMS = [
    {key: 'before', providerId: 'calc', result: {}},
    ...Array.from({length: 14}, (_, i) => ({key: `e${i}`, providerId: 'emoji', result: {glyph: String(i)}})),
    {key: 'after', providerId: 'apps', result: {}},
];

test('the arrows go through the grid by rows, and out of it past its first and last rows', () => {
    assertEquals(GRID_COLUMNS, 6);
    assertEquals(gridMove(ITEMS, 'e0', 'right'), 'e1');
    assertEquals(gridMove(ITEMS, 'e0', 'left'), 'e0', 'not out of the grid sideways');
    assertEquals(gridMove(ITEMS, 'e13', 'right'), 'e13');
    assertEquals(gridMove(ITEMS, 'e1', 'down'), 'e7');
    assertEquals(gridMove(ITEMS, 'e7', 'up'), 'e1');
    assertEquals(gridMove(ITEMS, 'e2', 'up'), 'before', 'from the first row, to what is above');
    assertEquals(gridMove(ITEMS, 'e9', 'down'), 'e13', 'nothing right below: the last one');
    assertEquals(gridMove(ITEMS, 'e13', 'down'), 'after', 'from the last row, to what is below');
    assertEquals(gridMove(ITEMS, 'e12', 'down'), 'after');
    assertEquals(gridMove(ITEMS, 'before', 'down'), null, 'not in a grid: the list as usual');
    assertEquals(gridMove(ITEMS.slice(1, 3), 'e0', 'up'), 'e0', 'nothing above');
    assertEquals(gridMove(ITEMS.slice(1, 3), 'e1', 'down'), 'e1', 'nothing below');
    assertEquals(gridMove(null, 'e0', 'down'), null);
    const twoGrids = [{key: 'a', providerId: 'emoji', result: {glyph: 'a'}}, {key: 'b', providerId: 'other', result: {glyph: 'b'}}];
    assertEquals(gridMove(twoGrids, 'a', 'right'), 'a', 'the grid of another source is another grid');
});

test('the source answers ":" alone, reads its table once, and copies the character', async () => {
    const copied = [];
    let reads = 0;
    const provider = new EmojiProvider({copyText: text => copied.push(text), readTable: async () => {
        reads++;
        return ROWS;
    }, language: 'fr'});
    await provider.init({gettext: text => text, log: recordingLog()});
    const search = (query, chosen = false) => provider.search(query, {cancellable: new Gio.Cancellable(), limit: 18, chosen, emit() {}});
    assertEquals(await search('coeur'), [], 'not asked for');
    assertEquals(reads, 0, 'the table is not read for a search that is not about emoji');
    const results = await search(':coeur');
    assertEquals(results.map(r => r.glyph), ['❤️', '💙', '🥰']);
    assertEquals((await search('euro', true)).map(r => r.glyph), ['€'], 'its chip chosen');
    assertEquals(reads, 1, 'read once');
    await provider.activate(results[0]);
    assertEquals(copied, ['❤️']);
    assertEquals([provider.id, provider.name, provider.topHitEligible, provider.maxResults], ['emoji', 'Emoji', false, 18]);
    provider.destroy();
});

test('a table that cannot be read leaves the emoji out, said once', async () => {
    const log = recordingLog();
    const provider = new EmojiProvider({copyText: () => {}, readTable: async () => {
        throw new Error('no such file');
    }});
    await provider.init({gettext: text => text, log});
    assertEquals(await provider.search(':a', {limit: 5}), []);
    assertEquals(await provider.search(':b', {limit: 5}), []);
    assertEquals(log.lines.filter(line => line.includes('could not be read')).length, 1);
    provider.destroy();
});

test('turned off while the table is being read: nothing is said in the log', async () => {
    const log = recordingLog();
    const provider = new EmojiProvider({copyText: () => {}, readTable: cancellable => new Promise((_resolve, reject) => {
        cancellable.connect(() => reject(new Gio.IOErrorEnum({code: Gio.IOErrorEnum.CANCELLED, message: 'Operation was cancelled'})));
    })});
    await provider.init({gettext: text => text, log});
    const searching = provider.search(':a', {limit: 5});
    provider.destroy();
    await searching;
    assertEquals(log.lines.filter(line => line.includes('could not be read')).length, 0);
});

test('the table that comes with Loupiote is read, and is sound', async () => {
    const rows = await readEmojiTable();
    const table = emojiTable(rows);
    assert(table.length > 2000 && table.length === rows.length, `${table.length} of ${rows.length}`);
    assertEquals(chars(findEmoji(table, 'coeur rouge', 1)), ['❤️']);
    assertEquals(chars(findEmoji(table, 'france', 1)), ['🇫🇷']);
    assertEquals(chars(findEmoji(table, 'red heart', 1)), ['❤️']);
    assertEquals(chars(findEmoji(table, 'heart', 1)), ['❤️'], 'the red heart before the heart suit');
    const hearts = chars(findEmoji(table, 'heart', 12));
    assert(!hearts.includes('😉'), `the winking face ("heartbreaker") is not among the twelve shown: ${hearts.join(' ')}`);
    const licence = new TextDecoder().decode(Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().get_child('src').get_child('data').get_child('emoji-LICENSE.txt').load_contents(null)[1]);
    assert(licence.includes('Unicode') && licence.includes('PERMISSION'), 'the licence comes with the table');
});

test('emoji: the source claims ":" and a word, and nothing else', () => {
    const provider = new EmojiProvider({copyText: () => {}, readTable: async () => []});
    assertEquals([':coeur', 'coeur', 'a:b'].map(text => provider.claimsQuery(text)), [true, false, false]);
});
