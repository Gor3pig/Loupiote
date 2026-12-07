// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {fileInfo, fileInfoParts, formatWhen, splitSubtitle} from '../src/core/file-info.js';
import {rowsToResults} from '../src/providers/files-query.js';
import {plainNumber} from '../src/core/quantity.js';
import {assert, assertEquals, test} from './harness.js';
import {translator} from './po.js';

// Wednesday 2 December 2026, 14:20 in Paris.
const NOW = Date.UTC(2026, 11, 2, 13, 20);
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const FR = {now: NOW, zone: 'Europe/Paris', locale: 'fr-FR', gettext: translator('fr')};
const EN = {now: NOW, zone: 'Europe/Paris', locale: 'en-US', gettext: translator('en')};
const plain = text => text.replace(/[\u00a0\u202f]/g, ' ');

test('file info: a recent date is said in days, then in weeks, then as a date', () => {
    const said = (ago, context = FR) => plain(formatWhen(NOW - ago, context));
    assertEquals(said(2 * HOUR), 'aujourd’hui');
    assertEquals(said(DAY), 'hier');
    assertEquals(said(3 * DAY), 'il y a 3 jours');
    assertEquals(said(6 * DAY), 'il y a 6 jours');
    assertEquals(said(7 * DAY), 'la semaine dernière');
    assertEquals(said(20 * DAY), 'il y a 2 semaines');
    assertEquals(said(27 * DAY), 'il y a 3 semaines');
    assertEquals(said(28 * DAY), '4 nov. 2026');
    assertEquals(said(60 * DAY, EN), 'Oct 3, 2026');
    assertEquals(said(3 * DAY, EN), '3 days ago');
    assertEquals(said(DAY, EN), 'yesterday');
});

test('file info: the day is the one of the session\'s zone, not of UTC', () => {
    // 23:30 in Paris the evening before, 22:30 UTC: yesterday for a session in Paris.
    const lateEvening = Date.UTC(2026, 11, 1, 22, 30);
    assertEquals(formatWhen(lateEvening, FR), 'hier');
    assertEquals(formatWhen(lateEvening, {...FR, zone: 'America/Los_Angeles', now: Date.UTC(2026, 11, 2, 7, 0)}), 'aujourd’hui');
});

test('file info: a date that is not one, or that is in the future, is not said as an age', () => {
    assertEquals(formatWhen('not a date', FR), null);
    assertEquals(formatWhen(NOW - DAY, {...FR, now: NaN}), null);
    assertEquals(plain(formatWhen(NOW + 3 * DAY, FR)), '5 déc. 2026');
});

test('file info: the size is told as Files tells it, in the language of the session', () => {
    assertEquals(plain(fileInfo({modified: new Date(NOW - DAY).toISOString(), size: 184000}, FR)), 'hier · 184 ko');
    assertEquals(plain(fileInfo({modified: new Date(NOW - DAY).toISOString(), size: 2400000}, FR)), 'hier · 2,4 Mo');
    assertEquals(plain(fileInfo({modified: new Date(NOW - DAY).toISOString(), size: 2400000}, EN)), 'yesterday · 2.4 MB');
    assertEquals(plain(fileInfo({modified: new Date(NOW - DAY).toISOString(), size: 512}, EN)), 'yesterday · 512 B');
    assertEquals(plain(fileInfo({modified: new Date(NOW - DAY).toISOString(), size: 0}, EN)), 'yesterday · 0 B');
});

test('file info: a folder has no size; what is not known is left out; nothing known is null', () => {
    const modified = new Date(NOW - 3 * DAY).toISOString();
    assertEquals(plain(fileInfo({modified, size: 4096, folder: true}, FR)), 'il y a 3 jours');
    assertEquals(plain(fileInfo({modified, size: null}, FR)), 'il y a 3 jours');
    assertEquals(plain(fileInfo({size: 1500}, FR)), '1,5 ko');
    assertEquals(fileInfo({}, FR), null);
    assertEquals(fileInfo({size: -3}, FR), null);
    assertEquals(fileInfo({size: Number.NaN}, FR), null);
});

const row = (name, extra = {}) => ({url: `file:///home/me/Documents/${name}`, name, rank: 1, modified: new Date(NOW - DAY).toISOString(), size: 184000, ...extra});

test('file info: the results say it after the folder, only when asked to, and never over a passage', () => {
    const [plainResult] = rowsToResults([row('a.odt')], {home: '/home/me'});
    assertEquals(plainResult.subtitle, '~/Documents');
    const [withInfo] = rowsToResults([row('a.odt')], {home: '/home/me', info: EN});
    assertEquals(plain(withInfo.subtitle), '~/Documents · yesterday · 184 kB');
    assertEquals(withInfo.menuSubtitle, '~/Documents');
    assertEquals(plainResult.menuSubtitle, undefined);
    const [folder] = rowsToResults([row('Invoices', {folder: true, size: 4096})], {home: '/home/me', info: EN});
    assertEquals(plain(folder.subtitle), '~/Documents · yesterday');
    const [found] = rowsToResults([row('a.odt', {snippet: 'the \u0002roof\u0003 quote'})], {home: '/home/me', info: EN});
    assert(!found.subtitle.includes('yesterday'), 'a passage is not followed by a date');
    const [unknown] = rowsToResults([{url: 'file:///home/me/Documents/b.odt', name: 'b.odt', rank: 1}], {home: '/home/me', info: EN});
    assertEquals(unknown.subtitle, '~/Documents');
});

test('the line of a file is cut into its folder and what follows, when the result says what follows', () => {
    const [result] = rowsToResults([{url: 'file:///home/me/Documents/a.odt', name: 'a.odt', rank: 1, modified: new Date(NOW - DAY).toISOString(), size: 184000}], {home: '/home/me', info: FR});
    assertEquals(plain(result.subtitleTail), 'hier · 184 ko');
    assertEquals(result.menuSubtitle, '~/Documents');
    const parts = splitSubtitle(result.subtitle, result.subtitleTail);
    assertEquals(parts.head, '~/Documents');
    assertEquals(plain(parts.tail), ' · hier · 184 ko');
    assertEquals(parts.head + parts.tail, result.subtitle, 'nothing is lost in the cut');
    const [bare] = rowsToResults([{url: 'file:///home/me/Documents/a.odt', name: 'a.odt', rank: 1}], {home: '/home/me', info: FR});
    assertEquals(bare.subtitleTail, undefined, 'nothing to cut when nothing follows the folder');
});

test('a line that does not end with its tail is shown whole', () => {
    assertEquals(splitSubtitle('~/Documents · hier', 'hier'), {head: '~/Documents', tail: ' · hier'});
    assertEquals(splitSubtitle('~/Documents', 'hier'), null);
    assertEquals(splitSubtitle('~/Documents · hier', undefined), null);
    assertEquals(splitSubtitle('~/Documents · hier', ''), null);
    assertEquals(splitSubtitle(' · hier', 'hier'), null, 'a tail alone is not a folder and a tail');
    assertEquals(splitSubtitle(undefined, 'hier'), null);
});

test('file info: the date and the size can each be left out', () => {
    const entry = {modified: new Date(NOW - DAY).toISOString(), size: 184000};
    assertEquals(plain(fileInfo(entry, {...EN, size: false})), 'yesterday');
    assertEquals(plain(fileInfo(entry, {...EN, date: false})), '184 kB');
    assertEquals(fileInfo(entry, {...EN, date: false, size: false}), null, 'nothing to say');
    assertEquals(plain(fileInfo({...entry, folder: true}, {...EN, size: false})), 'yesterday');
    assertEquals(fileInfo({...entry, folder: true}, {...EN, date: false}), null, 'a folder has no size to show');
});

test('a result with no date and no size keeps its folder alone, told whole for the tip', () => {
    const file = {url: 'file:///home/me/Documents/a.odt', name: 'a.odt', rank: 1, modified: new Date(NOW - DAY).toISOString(), size: 184000};
    const [alone] = rowsToResults([file], {home: '/home/me', info: {...EN, date: false, size: false}});
    assertEquals(alone.subtitle, '~/Documents');
    assertEquals(alone.subtitlePath, '~/Documents');
    assertEquals(alone.subtitleTail, undefined);
    const [full] = rowsToResults([file], {home: '/home/me', info: EN});
    assertEquals(full.subtitlePath, undefined, 'the cut line has its own tail');
    const [found] = rowsToResults([{...file, snippet: 'the \u0002roof\u0003 quote'}], {home: '/home/me', info: EN});
    assertEquals(found.subtitlePath, undefined, 'a passage is not a path');
});

test('the date and the size are also given apart, for the column on the right of the row', () => {
    const file = {url: 'file:///home/me/Documents/a.odt', name: 'a.odt', rank: 1, modified: new Date(NOW - DAY).toISOString(), size: 184000};
    const [result] = rowsToResults([file], {home: '/home/me', info: FR});
    assertEquals(result.subtitleColumn.map(plain), ['hier', '184 ko']);
    const [folder] = rowsToResults([{...file, folder: true}], {home: '/home/me', info: FR});
    assertEquals(folder.subtitleColumn.map(plain), ['hier'], 'a folder has a date only');
    const [bare] = rowsToResults([{...file, modified: undefined, size: undefined}], {home: '/home/me', info: FR});
    assertEquals(bare.subtitleColumn, undefined);
    assertEquals(fileInfoParts({}, FR), []);
});

test('file info: the formatters kept for speed follow each language and zone, one after the other', () => {
    // A date and a size in one language and zone, then in others, then the first again: each its own.
    const old = Date.UTC(2026, 9, 14, 23, 30);
    const sample = {modified: new Date(old).toISOString(), size: 1536};
    const paris = plain(fileInfo(sample, FR));
    const english = plain(fileInfo(sample, EN));
    const tokyo = plain(fileInfo(sample, {...EN, zone: 'Asia/Tokyo'}));
    assertEquals(paris, '15 oct. 2026 · 1,54 ko');
    assertEquals(english, 'Oct 15, 2026 · 1.54 kB');
    assertEquals(tokyo, 'Oct 15, 2026 · 1.54 kB');
    assertEquals(plain(fileInfo(sample, {...EN, zone: 'America/Los_Angeles'})), 'Oct 14, 2026 · 1.54 kB');
    assertEquals(plain(fileInfo(sample, FR)), paris);
    // "Yesterday" in one zone is "today" in another, at the same moment.
    const lateEvening = Date.UTC(2026, 11, 1, 23, 30);
    assertEquals(formatWhen(lateEvening, FR), 'aujourd’hui');
    assertEquals(formatWhen(lateEvening, {...FR, zone: 'America/Los_Angeles', now: Date.UTC(2026, 11, 2, 9, 0)}), 'hier');
    assertEquals(formatWhen(lateEvening, {...EN, zone: 'America/Los_Angeles', now: Date.UTC(2026, 11, 2, 9, 0)}), 'yesterday');
    // The decimals too, in a language not used above: none first, then two.
    assertEquals(plainNumber(3.456, 'de-DE', 0), '3');
    assertEquals(plainNumber(3.456, 'de-DE'), '3,46');
    assertEquals(plainNumber(3.456, 'en-US'), '3.46');
});
