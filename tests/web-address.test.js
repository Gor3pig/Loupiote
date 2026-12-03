// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {webAddress} from '../src/core/web-address.js';
import {WebProvider, isWebUrl} from '../src/providers/web.js';
import {assert, assertEquals, test} from './harness.js';

test('a web address is what is clearly one', () => {
    assertEquals(webAddress('github.com'), {url: 'https://github.com', shown: 'github.com'});
    assertEquals(webAddress('GitHub.com/GNOME'), {url: 'https://github.com/GNOME', shown: 'github.com/GNOME'}, 'the path keeps its case');
    assertEquals(webAddress('www.gnome.org').url, 'https://www.gnome.org');
    assertEquals(webAddress('www.foo').url, 'https://www.foo', '"www." is enough');
    assertEquals(webAddress('http://192.168.1.1:8080/admin').url, 'http://192.168.1.1:8080/admin', 'with its scheme, anything that is an address');
    assertEquals(webAddress('exemple.fr?q=1').url, 'https://exemple.fr?q=1');
    assertEquals(webAddress('http://localhost:8080/').url, 'http://localhost:8080/', 'a name of one word with its scheme');
});

test('a file name, a word, another scheme are not web addresses', () => {
    for (const odd of ['com', 'github.com/a b', 'notes.md', 'setup.py', 'rapport.pdf', 'firefox', 'a b.com', 'localhost:8080', 'javascript:alert(1)', 'ftp://x.com',
        'x..com', '-x.com', '10.0.0.1', 'x.com:99999', 'x.com:80:80', '', `${'a'.repeat(2050)}.com`, null])
        assertEquals(webAddress(odd), null, String(odd));
    // Endings of files that are endings of web sites too: a file, unless "www." or a scheme says otherwise.
    for (const name of ['README.me', 'notes.info', 'index.page'])
        assertEquals(webAddress(name), null, name);
    assertEquals(webAddress('www.about.me')?.url, 'https://www.about.me');
    assertEquals(webAddress('https://example.info')?.url, 'https://example.info');
});

test('only an http or https address with a host is handed to the browser', () => {
    assert(isWebUrl('https://github.com'), 'https');
    for (const odd of ['file:///etc/passwd', 'javascript:alert(1)', 'https://', 'notes'])
        assertEquals(isWebUrl(odd), false, odd);
});

test('the source offers to open the address, and copies it from its menu', async () => {
    const opened = [];
    const provider = new WebProvider({open: async url => {
        opened.push(url);
    }});
    await provider.init({gettext: text => text});
    assertEquals([provider.wants('github.com'), provider.wants('notes.md')], [true, false]);
    const [result] = await provider.search('github.com');
    assertEquals([result.title, result.subtitle, result.icon], ['Open github.com', 'In the browser · https://github.com', 'web-browser-symbolic']);
    assertEquals(await provider.search('notes'), []);
    await provider.activate(result);
    assertEquals(opened, ['https://github.com']);
    const [copy] = await provider.actions(result);
    assertEquals([copy.label, copy.copy], ['Copy Address', 'https://github.com']);
    let refused = null;
    try {
        await provider.activate({data: {url: 'file:///etc/passwd'}});
    } catch (error) {
        refused = error.message;
    }
    assertEquals(refused, 'refusing an address that is not a web address');
    assertEquals([provider.id, provider.priority, provider.topHitEligible, provider.isCategory], ['web', 1, false, false]);
});
