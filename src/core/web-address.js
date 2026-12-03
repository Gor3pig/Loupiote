// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// A web address typed in the search field ("github.com", "www.gnome.org", "https://…"): the
// address the browser is asked to open. Only what is clearly an address: with "http(s)://" or
// "www.", or a name ending with a common ending of web sites. Those that are also endings of files
// (".md", ".py", ".sh"…) are left out, so that "notes.md" stays a file. Loupiote opens nothing
// itself: the browser does. Pure.

const MAX_INPUT = 2048;

// Common endings of web sites that are not common endings of files. Left out although they are
// endings of web sites too: ".me" (README.me), ".info" (GNU info files) and ".page" (Mallard help
// pages); "www." or "https://" still makes them addresses.
const SITE_ENDINGS = new Set([
    'com', 'org', 'net', 'fr', 'io', 'dev', 'app', 'eu', 'de', 'uk', 'be', 'ch', 'ca', 'us',
    'gov', 'edu', 'co', 'tv', 'xyz', 'it', 'es', 'nl', 'se', 'no', 'fi', 'dk', 'at', 'jp', 'cn',
    'ru', 'br', 'au', 'nz', 'ie', 'lu', 're', 'quebec', 'paris', 'bzh', 'online', 'site', 'blog', 'tech',
    'cloud', 'wiki', 'gouv',
]);

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * The address a text means, or null when it is not clearly one.
 *
 * @param {string} query
 * @returns {{url: string, shown: string} | null} url: what the browser opens; shown: what is said
 *   ("github.com")
 */
export function webAddress(query) {
    if (typeof query !== 'string')
        return null;
    const text = query.trim();
    if (text === '' || text.length > MAX_INPUT || /\s/.test(text) || /[\u0000-\u001f\u007f]/.test(text)) // eslint-disable-line no-control-regex
        return null;
    const scheme = /^(https?):\/\//i.exec(text);
    const rest = scheme ? text.slice(scheme[0].length) : text;
    const cut = rest.search(/[/?#]/);
    const hostPort = cut < 0 ? rest : rest.slice(0, cut);
    const tail = cut < 0 ? '' : rest.slice(cut);
    const [host, port, more] = hostPort.toLowerCase().split(':');
    if (more !== undefined || (port !== undefined && !(/^\d{1,5}$/.test(port) && Number(port) <= 65535)))
        return null;
    const labels = host.split('.');
    // A name of one word ("localhost") only with its scheme.
    if ((labels.length < 2 && !scheme) || !labels.every(label => LABEL.test(label)))
        return null;
    const ending = labels[labels.length - 1];
    // Without a scheme, only "www." or a common ending of web sites makes it an address.
    if (!scheme && labels[0] !== 'www' && !SITE_ENDINGS.has(ending))
        return null;
    if (/^\d+$/.test(ending) && !scheme)
        return null;
    const url = `${scheme ? scheme[1].toLowerCase() : 'https'}://${hostPort.toLowerCase()}${tail}`;
    return {url, shown: `${host}${port !== undefined ? `:${port}` : ''}${tail}`};
}
