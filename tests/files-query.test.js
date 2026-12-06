// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {
    SNIPPET_END, SNIPPET_START, baseName, buildFtsTerms, displayFolder, fileActionList, hasExcluded, isExcluded, isExcludedType, isLocalFileUri, parentUrl, parseFileSearch, parseSnippet, pathOfUrl, rowsToResults, withoutLoneLetters,
} from '../src/providers/files-query.js';
import {sanitizeLabel} from '../src/core/text.js';
import {assert, assertEquals, test} from './harness.js';

const HOME = '/home/me';

test('every word becomes a prefix', () => {
    assertEquals(buildFtsTerms('annual rep'), 'annual* rep*');
    assertEquals(buildFtsTerms('  Facture   2026 '), 'Facture* 2026*');
});

test('query operators, quotes and wildcards typed by the user are never passed on', () => {
    assertEquals(buildFtsTerms('"report" OR -draft*'), 'report* OR* draft*');
    assertEquals(buildFtsTerms('a* ) ; DROP "x" \' --'), 'a* DROP* x*');
    for (const hostile of ['"', '\'', '*', ')', '(', ':', '^', '\\', 'NEAR(a b)', 'a OR b AND c NOT d']) {
        const terms = buildFtsTerms(`${hostile} test`);
        assert(terms === null || /^[\p{L}\p{N}* ]+$/u.test(terms), `unsafe characters survived: ${terms}`);
    }
});

test('accents are kept and digits count as words', () => {
    assertEquals(buildFtsTerms('éditeur'), 'éditeur*');
    assertEquals(buildFtsTerms('2026'), '2026*');
});

test('nothing worth searching gives null', () => {
    assertEquals(buildFtsTerms(''), null);
    assertEquals(buildFtsTerms('   '), null);
    assertEquals(buildFtsTerms('"" ** --'), null);
    assertEquals(buildFtsTerms('a'), null, 'one letter matches almost everything');
    assertEquals(buildFtsTerms('a b c'), null);
});

test('a short word is fine next to a longer one, and the number of words is capped', () => {
    assertEquals(buildFtsTerms('a report'), 'a* report*');
    assertEquals(buildFtsTerms('one two three four five six seven'), 'one* two* three* four* five*');
});

test('a phrase between quotes is searched as a phrase, after the words', () => {
    assertEquals(parseFileSearch('"annual report"'), {terms: '"annual report"', exclude: [], time: null});
    assertEquals(parseFileSearch('budget "annual report"'), {terms: 'budget* "annual report"', exclude: [], time: null});
    assertEquals(parseFileSearch('"annual report" budget'), {terms: 'budget* "annual report"', exclude: [], time: null},
        'the index refuses a phrase followed by a prefix: the phrase goes last');
    assertEquals(parseFileSearch('"annual report" "tax 2026"'), {terms: '"annual report" "tax 2026"', exclude: [], time: null});
});

test('a phrase still being typed matches its last word as a prefix', () => {
    assertEquals(parseFileSearch('"annual rep'), {terms: '"annual rep*"', exclude: [], time: null});
    assertEquals(parseFileSearch('"annual rep"'), {terms: '"annual rep"', exclude: [], time: null});
    assertEquals(parseFileSearch('"annual'), {terms: '"annual*"', exclude: [], time: null});
});

test('-word and -"a phrase" are exclusions, folded, and only at the start of a word', () => {
    assertEquals(parseFileSearch('budget -Brouillon'), {terms: 'budget*', exclude: ['brouillon'], time: null});
    assertEquals(parseFileSearch('budget -"premier jet"'), {terms: 'budget*', exclude: ['premier jet'], time: null});
    assertEquals(parseFileSearch('-brouillon budget'), {terms: 'budget*', exclude: ['brouillon'], time: null});
    assertEquals(parseFileSearch('wi-fi rapport-final'), {terms: 'wi* fi* rapport* final*', exclude: [], time: null},
        'a hyphen inside a word is not an exclusion');
    assertEquals(parseFileSearch('budget -été'), {terms: 'budget*', exclude: ['ete'], time: null});
    assertEquals(parseFileSearch('budget -x -x -y -z -w -v').exclude, ['x', 'y', 'z', 'w'], 'repeated ones once, at most four');
});

test('an exclusion alone, an empty or a lone short phrase search for nothing', () => {
    assertEquals(parseFileSearch('-brouillon').terms, null);
    assertEquals(parseFileSearch('""').terms, null);
    assertEquals(parseFileSearch('"a"').terms, null);
    assertEquals(parseFileSearch('"').terms, null);
    assertEquals(parseFileSearch('- - -').terms, null);
});

test('without quotes or exclusions the search is the one of buildFtsTerms', () => {
    for (const plain of ['annual rep', '  Facture   2026 ', 'éditeur', 'a report', 'one two three four five six seven', 'a b c', 'wi-fi'])
        assertEquals(parseFileSearch(plain), {terms: buildFtsTerms(plain), exclude: [], time: null}, plain);
});

test('only letters and digits reach the index, in a phrase too', () => {
    for (const hostile of ['"a* OR b" test', '"x" ) ; DROP', '"NEAR(a b)" word', '"a\\" "b', '"\'" word', '"a:b^c" test', '-"a*" word*']) {
        const {terms, exclude} = parseFileSearch(hostile);
        assert(terms === null || /^[\p{L}\p{N}* "]+$/u.test(terms), `unsafe characters survived: ${terms}`);
        assert(exclude.every(item => /^[\p{L}\p{N} ]+$/u.test(item)), `unsafe exclusion: ${exclude}`);
        assert(terms === null || (terms.match(/"/g) ?? []).length % 2 === 0, `unbalanced quotes: ${terms}`);
    }
});

test('hasExcluded looks for the words however the text is written', () => {
    assert(hasExcluded('Rapport-Brouillon.txt', ['brouillon']));
    assert(hasExcluded('Été 2026.pdf', ['ete']));
    assert(hasExcluded('mon premier jet.odt', ['premier jet']));
    assert(!hasExcluded('premier essai, jet.odt', ['premier jet']), 'a phrase is the words together');
    assert(!hasExcluded('premier jets.odt', ['premier jet']), 'a phrase is whole words');
    assert(!hasExcluded('Rapport final.txt', ['brouillon']));
    assert(!hasExcluded('Rapport final.txt', []));
    assert(!hasExcluded(null, ['x']));
});

test('pathOfUrl decodes the url and tolerates a bad escape', () => {
    assertEquals(pathOfUrl('file:///home/me/a%20b.odt'), '/home/me/a b.odt');
    assertEquals(pathOfUrl('file:///home/me/100%.txt'), '/home/me/100%.txt');
});

test('displayFolder shows the folder, with the home directory as ~', () => {
    assertEquals(displayFolder('file:///home/me/Documents/a.odt', HOME), '~/Documents');
    assertEquals(displayFolder('file:///home/me/a.odt', HOME), '~');
    assertEquals(displayFolder('file:///home/meagain/a.odt', HOME), '/home/meagain', 'a longer name is not the home');
    assertEquals(displayFolder('file:///var/log/a.log', HOME), '/var/log');
    assertEquals(displayFolder('file:///a.txt', HOME), '/');
    assertEquals(displayFolder('file:///home/me/Mes%20Docs/a.odt', HOME), '~/Mes Docs');
});

test('parentUrl is the url of the containing folder', () => {
    assertEquals(parentUrl('file:///home/me/Documents/a.odt'), 'file:///home/me/Documents');
    assertEquals(parentUrl('file:///a.txt'), 'file://');
});

test('hidden files and folders are always excluded', () => {
    assert(isExcluded('file:///home/me/.cache/x.txt', [], HOME), 'hidden folder');
    assert(isExcluded('file:///home/me/.bashrc', [], HOME), 'hidden file');
    assert(!isExcluded('file:///home/me/Documents/a.txt', [], HOME), 'normal file');
    assert(!isExcluded('file:///home/me/a.b.txt', [], HOME), 'a dot inside a name is not hidden');
});

test('a rule without a slash excludes that name anywhere', () => {
    const rules = ['node_modules'];
    assert(isExcluded('file:///home/me/p/node_modules/x/LICENSE', rules, HOME), 'folder anywhere');
    assert(!isExcluded('file:///home/me/p/my_node_modules/LICENSE', rules, HOME), 'a longer name is not matched');
});

test('a rule with a slash excludes that folder and everything below it', () => {
    const rules = ['~/Private', '/data/backup/'];
    assert(isExcluded('file:///home/me/Private/a.txt', rules, HOME), '~ expanded');
    assert(isExcluded('file:///home/me/Private', rules, HOME), 'the folder itself');
    assert(isExcluded('file:///data/backup/2026/a.txt', rules, HOME), 'absolute, trailing slash ignored');
    assert(!isExcluded('file:///home/me/PrivateNot/a.txt', rules, HOME), 'a longer name is not matched');
    assert(!isExcluded('file:///home/me/Docs/Private/a.txt', rules, HOME), 'only at that path');
});

test('empty rules are ignored', () => {
    assert(!isExcluded('file:///home/me/a.txt', ['', ''], HOME), 'no effect');
});

test('excluded types match extensions in any spelling and any case', () => {
    assert(isExcludedType('Build.TMP', ['.tmp']), '.tmp');
    assert(isExcludedType('a.o', ['*.o']), '*.o');
    assert(isExcludedType('server.log', ['log']), 'log');
    assert(!isExcludedType('catalog', ['log']), 'a suffix that is not an extension');
    assert(!isExcludedType('a.txt', ['', '.']), 'empty types');
});

const row = (name, rank, folder = '/home/me/Documents') => ({url: `file://${folder}/${name}`, name, rank});

test('rows become results with a relevance rescaled to the best row', () => {
    const results = rowsToResults([row('a.odt', 8), row('b.odt', 4)], {home: HOME});
    assertEquals(results.map(r => r.providerScore), [1, 0.5]);
    assertEquals(results[0], {
        id: 'file:///home/me/Documents/a.odt', title: 'a.odt', subtitle: '~/Documents', icon: undefined,
        providerScore: 1, frecencyKey: 'files:file:///home/me/Documents/a.odt',
        dedupeKey: 'file:///home/me/Documents/a.odt',
        data: {url: 'file:///home/me/Documents/a.odt', parentUrl: 'file:///home/me/Documents', folder: false},
        previewable: true,
    });
});

test('Properties follows "Show in Folder" for a local file or folder, only when asked for', () => {
    const ids = (url, options) => fileActionList(url, text => text, options).map(action => action.id);
    assertEquals(ids('file:///home/me/a.odt', {properties: true}), ['open-with', 'preview', 'open-folder', 'properties', 'copy-file', 'copy-path', 'copy-name']);
    assertEquals(ids('file:///home/me/a.odt'), ['open-with', 'preview', 'open-folder', 'copy-file', 'copy-path', 'copy-name']);
    assertEquals(ids('file:///home/me/Docs', {folder: true, properties: true}), ['open-with', 'open-folder', 'properties', 'copy-file', 'copy-path', 'copy-name']);
    assertEquals(ids('https://example.org/x', {properties: true}), []);
    const [, , , properties] = fileActionList('file:///home/me/a.odt', text => text, {properties: true});
    assertEquals([properties.hint, properties.group], ['Alt+Enter', 'place']);
});

test('a folder has the folder icon, is not previewed, and is remembered under its own source', () => {
    const [folder] = rowsToResults([{...row('Compta', 5), folder: true}], {home: HOME, iconFor: () => 'text-x-generic', source: 'folders'});
    assertEquals(folder.icon, 'folder');
    assertEquals(folder.previewable, false);
    assertEquals(folder.data.folder, true);
    assertEquals(folder.frecencyKey, 'folders:file:///home/me/Documents/Compta');
    const [file] = rowsToResults([row('a.odt', 5)], {home: HOME, iconFor: () => 'text-x-generic'});
    assertEquals([file.icon, file.previewable, file.data.folder], ['text-x-generic', true, false]);
});

test('excluded rows and rows without a url or a name are dropped', () => {
    const rows = [row('keep.odt', 5), row('x.tmp', 5), row('hidden', 5, '/home/me/.cache'), row('lib.js', 5, '/home/me/p/node_modules'), {url: '', name: 'n', rank: 1}, {url: 'file:///a', name: '', rank: 1}];
    const results = rowsToResults(rows, {home: HOME, excludedFolders: ['node_modules'], excludedTypes: ['.tmp']});
    assertEquals(results.map(r => r.title), ['keep.odt']);
});

test('the same file twice is kept once', () => {
    assertEquals(rowsToResults([row('a.odt', 5), row('a.odt', 3)], {home: HOME}).length, 1);
});

test('the relevance of every row being zero does not divide by zero', () => {
    assertEquals(rowsToResults([row('a.odt', 0)], {home: HOME})[0].providerScore, 1);
});

test('the icon comes from the given function, called with the file name', () => {
    const results = rowsToResults([row('a.odt', 1)], {home: HOME, iconFor: name => `icon-of-${name}`});
    assertEquals(results[0].icon, 'icon-of-a.odt');
});

test('no rows give no results', () => {
    assertEquals(rowsToResults([], {home: HOME}), []);
});

test('only a plain local path is a local file address', () => {
    for (const ok of ['file:///home/me/a%20b.odt', 'file:///', 'file:///home/me/Documents', 'file:////odd//double'])
        assert(isLocalFileUri(ok), `${ok} should be accepted`);
    for (const bad of ['file://server/share/x', 'file://localhost/etc/passwd', 'http://example.org/x', 'smb://h/x', 'FILE:///a',
        'file:///a?x=1', 'file:///a#frag', 'file:///a\nb', 'file:///a\u0000b', 'file:///a\u007fb', 'file:/a', 'file:', '', ' file:///a'])
        assert(!isLocalFileUri(bad), `${JSON.stringify(bad)} should be refused`);
    for (const odd of [undefined, null, 5, {}, ['file:///a']])
        assert(!isLocalFileUri(odd), `${JSON.stringify(odd)} should be refused`);
});

const echo = text => text;

test('the name of a file is the last part of its address, decoded', () => {
    assertEquals(baseName('file:///home/me/Documents/Facture%20mars.pdf'), 'Facture mars.pdf');
    assertEquals(baseName('file:///home/me/Documents/'), 'Documents', 'a folder address ending with a slash');
    assertEquals(baseName('file:///x.txt'), 'x.txt');
});

test('a local file has the file actions, in this order, each with what it needs', () => {
    const actions = fileActionList('file:///home/me/Documents/Facture%20mars.pdf', echo);
    assertEquals(actions.map(action => action.id), ['open-with', 'preview', 'open-folder', 'copy-file', 'copy-path', 'copy-name']);
    assertEquals(actions[0].label, 'Open With…');
    assert(!('submenu' in actions[0]), 'Open With is a plain action: GNOME\'s chooser does the rest');
    assertEquals(actions[1].hint, 'Ctrl+Y', 'the key that always previews, as the help bar says');
    assertEquals([actions[2].label, actions[2].hint], ['Show in Folder', 'Ctrl+Enter']);
    assertEquals([actions[3].label, actions[3].hint, actions[3].confirmation], ['Copy File', 'Ctrl+C', 'File copied']);
    assert(!('copy' in actions[3]), 'the file itself is copied by its source, not as text');
    assertEquals(actions[4].copy, '/home/me/Documents/Facture mars.pdf');
    assertEquals(actions[5].copy, 'Facture mars.pdf');
    assertEquals(actions[4].confirmation, 'Path copied');
    assertEquals(actions[5].confirmation, 'Name copied');
});

test('the file actions come in three families, as in Files: open, place, copy', () => {
    const groups = list => list.map(action => action.group).join(' ');
    assertEquals(groups(fileActionList('file:///a/b.txt', echo, {terminal: 'Ghostty'})), 'open open place place copy copy copy');
    assertEquals(groups(fileActionList('file:///a/b', echo, {folder: true, terminal: 'Ghostty'})), 'open place place copy copy copy');
});

test('with a terminal installed, a file offers one in its folder, after Show in Folder', () => {
    const actions = fileActionList('file:///home/me/Documents/a.txt', echo, {terminal: 'Ghostty'});
    assertEquals(actions.map(action => action.id), ['open-with', 'preview', 'open-folder', 'terminal', 'copy-file', 'copy-path', 'copy-name']);
    assertEquals(actions[3].label, 'Open Its Folder in Ghostty', 'the terminal is named, so that what opens is no surprise');
});

test('a folder has the folder actions: shown in the folder that holds it, never previewed', () => {
    const actions = fileActionList('file:///home/me/Documents/Compta', echo, {folder: true});
    assertEquals(actions.map(action => action.id), ['open-with', 'open-folder', 'copy-file', 'copy-path', 'copy-name']);
    assertEquals(actions[1].label, 'Show in Parent Folder');
    assertEquals(actions[1].hint, 'Ctrl+Enter');
    assertEquals([actions[2].label, actions[2].confirmation], ['Copy Folder', 'Folder copied']);
    assertEquals(actions[3].copy, '/home/me/Documents/Compta');
    assertEquals(actions[4].copy, 'Compta');
    const withTerminal = fileActionList('file:///home/me/Documents/Compta', echo, {folder: true, terminal: 'Ghostty'});
    assertEquals(withTerminal.map(action => action.id), ['open-with', 'open-folder', 'terminal', 'copy-file', 'copy-path', 'copy-name']);
    assertEquals(withTerminal[2].label, 'Open in Ghostty');
    assertEquals(fileActionList('file:///a', echo, {folder: true, terminal: 'A $& B'})[2].label, 'Open in A $& B', 'a name is taken as it is');
    assertEquals(fileActionList('file:///a', echo, {folder: true, terminal: ''}).some(action => action.id === 'terminal'), false, 'no name, no terminal');
});

test('the labels are translated', () => {
    const actions = fileActionList('file:///a/b.txt', text => `[${text}]`);
    assertEquals(actions[0].label, '[Open With…]');
    assertEquals(actions[4].confirmation, '[Path copied]');
});

test('what is not a local file has no file actions', () => {
    for (const url of ['https://example.org/x', 'file://server/share/x', 'file:///a?b=1', 'smb://host/x', '', undefined, null, 5])
        assertEquals(fileActionList(url, echo), [], String(url));
});

test('a passage of a document: on one line, the words found marked, cut when long', () => {
    const [a, b] = [SNIPPET_START, SNIPPET_END];
    assertEquals(parseSnippet(`relancer le ${a}devis${b} de la\n\n ${a}toiture${b}…`), {text: 'relancer le devis de la toiture…', ranges: [[12, 17], [24, 31]]});
    assertEquals(parseSnippet(`  x\u202eevil ${a}${b}y`), {text: 'x evil y', ranges: []}, 'control and bidirectional characters left out, empty marks too');
    const long = parseSnippet(`${'mot '.repeat(60)}${a}fin${b}`);
    assertEquals([long.text.length, long.text.endsWith('…'), long.ranges], [111, true, []]);
    assertEquals(parseSnippet(''), null);
    assertEquals(parseSnippet(null), null);
    assertEquals(parseSnippet(`${a}  ${b}`), null);
});

test('a passage stays the same once shown, so the words found stay highlighted', () => {
    const [a, b] = [SNIPPET_START, SNIPPET_END];
    // A soft hyphen (common in hyphenated ODT and PDF text) is in the middle of a word.
    assertEquals(parseSnippet(`fac\u00adture du ${a}loyer${b} mensuel`), {text: 'facture du loyer mensuel', ranges: [[11, 16]]});
    assertEquals(parseSnippet(`un\u0085deux ${a}x\u0090y${b}`), {text: 'un deux xy', ranges: [[8, 10]]});
    // Whatever the character, the labels' own cleaning (sanitizeLabel) changes nothing in a passage.
    for (let code = 0; code < 0x3000; code++) {
        const char = String.fromCharCode(code);
        if (char === a || char === b)
            continue;
        const passage = parseSnippet(`mot${char}mot ${a}fin${b} x`);
        assertEquals(sanitizeLabel(passage.text), passage.text, `U+${code.toString(16)}`);
        assertEquals(passage.text.slice(...passage.ranges[0]), 'fin', `U+${code.toString(16)}`);
    }
});

test('a row found in a content shows its passage; the others their folder', () => {
    const rows = [{url: 'file:///h/a.odt', name: 'a.odt', rank: 1, snippet: `le ${SNIPPET_START}devis${SNIPPET_END}`}, {url: 'file:///h/b.odt', name: 'b.odt', rank: 1}];
    const [found, plain] = rowsToResults(rows, {home: '/h', source: 'content', answers: 'devis'});
    assertEquals([found.subtitle, found.subtitleRanges, found.matchFields], ['le devis', [[3, 8]], ['devis']]);
    assertEquals([plain.subtitle, plain.subtitleRanges, plain.matchFields], ['~', undefined, ['devis']]);
    const [file] = rowsToResults([rows[1]], {home: '/h'});
    assertEquals([file.matchFields, file.frecencyKey], [undefined, 'files:file:///h/b.odt']);
});

test('an image or a PDF that is a local file may show its thumbnail; nothing else does', () => {
    const urls = names => rowsToResults(names.map(name => row(name, 5)), {home: HOME}).map(result => result.thumbnailUrl);
    assertEquals(urls(['a.png', 'b.JPG', 'c.pdf', 'd.webp']), [
        'file:///home/me/Documents/a.png', 'file:///home/me/Documents/b.JPG', 'file:///home/me/Documents/c.pdf', 'file:///home/me/Documents/d.webp',
    ]);
    assertEquals(urls(['a.odt', 'b.txt', 'png', 'c.pdf.bak']), [undefined, undefined, undefined, undefined]);
    const [folder] = rowsToResults([{...row('photos.png', 5), folder: true}], {home: HOME, source: 'folders'});
    assert(!('thumbnailUrl' in folder), 'a folder is not an image, whatever its name');
    const [remote] = rowsToResults([{url: 'smb://server/share/a.png', name: 'a.png', rank: 5}], {home: HOME});
    assert(!('thumbnailUrl' in remote), 'nothing is asked of a file that is not local');
});

test('a word of one letter is left out of what the content is asked, and nothing is asked of nothing', () => {
    assertEquals(withoutLoneLetters('a* propos*'), 'propos*');
    assertEquals(withoutLoneLetters('rapport* a*'), 'rapport*');
    assertEquals(withoutLoneLetters('le* b* c*'), 'le*');
    assertEquals(withoutLoneLetters('a*'), null);
    assertEquals(withoutLoneLetters('7* 2*'), null, 'a digit alone as well');
    assertEquals(withoutLoneLetters('"un a*"'), '"un a*"', 'a phrase is left as typed');
    assertEquals(withoutLoneLetters('ab* cd*'), 'ab* cd*');
});
