// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// A network typed in the search field, worked out here: "192.168.1.0/24", "10.0.0.5 255.255.252.0",
// "10.0.0.5/22", "2001:db8::/48". IPv4: the usable range and its number of hosts, the mask, the
// network and the broadcast address; IPv6: the prefix, the first and last address and how many.
// An address alone, without a prefix or a mask, is not a network. Pure.

const MAX_INPUT = 60;

/** An IPv4 address as a number (0 to 2^32 - 1), or null. */
export function parseIpv4(text) {
    const parts = typeof text === 'string' ? text.split('.') : [];
    if (parts.length !== 4 || !parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255 && !/^0\d/.test(part)))
        return null;
    return parts.reduce((value, part) => value * 256 + Number(part), 0);
}

export function formatIpv4(value) {
    return [24, 16, 8, 0].map(shift => Math.floor(value / 2 ** shift) % 256).join('.');
}

// The prefix length of a mask written as an address ("255.255.252.0" is 22), or null when its ones
// are not all at the start.
function maskLength(value) {
    for (let length = 0; length <= 32; length++) {
        if (maskOf(length) === value)
            return length;
    }
    return null;
}

function maskOf(length) {
    return length === 0 ? 0 : (2 ** 32) - 2 ** (32 - length);
}

/** An IPv6 address as a BigInt, or null. Written in full or with "::"; no zone, no IPv4 tail. */
export function parseIpv6(text) {
    if (typeof text !== 'string' || !/^[0-9a-fA-F:]+$/.test(text) || text.split('::').length > 2)
        return null;
    const [head, tail] = text.includes('::') ? text.split('::') : [text, null];
    const groups = part => (part === '' ? [] : part.split(':'));
    const before = groups(head);
    const after = tail === null ? [] : groups(tail);
    const missing = 8 - before.length - after.length;
    // "::" stands for one group at least; without it, the eight groups are counted below.
    if (tail !== null && missing < 1)
        return null;
    const all = [...before, ...Array(tail === null ? 0 : missing).fill('0'), ...after];
    if (all.length !== 8 || !all.every(group => /^[0-9a-fA-F]{1,4}$/.test(group)))
        return null;
    return all.reduce((value, group) => (value << 16n) + BigInt(`0x${group}`), 0n);
}

/** An IPv6 address written as RFC 5952 says: lower case, the longest run of zeros as "::". */
export function formatIpv6(value) {
    const groups = [];
    for (let shift = 112n; shift >= 0n; shift -= 16n)
        groups.push(Number((value >> shift) & 0xffffn));
    let best = {start: -1, length: 0};
    for (let i = 0; i < 8;) {
        if (groups[i] !== 0) {
            i++;
            continue;
        }
        let j = i;
        while (j < 8 && groups[j] === 0)
            j++;
        if (j - i > best.length)
            best = {start: i, length: j - i};
        i = j;
    }
    const hex = groups.map(group => group.toString(16));
    if (best.length < 2)
        return hex.join(':');
    return `${hex.slice(0, best.start).join(':')}::${hex.slice(best.start + best.length).join(':')}`;
}

// A number in superscript digits ("80" -> "⁸⁰"), for a power of two.
function superscript(number) {
    return String(number).replace(/\d/g, digit => '⁰¹²³⁴⁵⁶⁷⁸⁹'[digit]);
}

// Fills "{name}" in a text with values.
function fill(text, values) {
    return text.replace(/\{(\w+)\}/g, (whole, name) => (Object.hasOwn(values, name) ? values[name] : whole));
}

/**
 * Reads a search text as a network.
 *
 * @param {string} text
 * @param {object} [options]
 * @param {string} [options.locale] - the language numbers are written in
 * @param {(text: string) => string} [options.gettext]
 * @returns {{text: string, rows: Array<{id: string, value: string, label: string}>} | null}
 *   the rows in the order they are shown; null when the text is not a network
 */
export function evaluateNetwork(text, {locale = 'en-US', gettext = t => t} = {}) {
    if (typeof text !== 'string')
        return null;
    const query = text.trim().replace(/\s+/g, ' ');
    if (query === '' || query.length > MAX_INPUT)
        return null;
    const _ = gettext;
    const count = n => new Intl.NumberFormat(locale).format(n);

    // IPv4: "a.b.c.d/n", "a.b.c.d/m.m.m.m" or "a.b.c.d m.m.m.m".
    const v4 = /^(\d{1,3}(?:\.\d{1,3}){3})(?:\/(\d{1,2})|[/ ](\d{1,3}(?:\.\d{1,3}){3}))$/.exec(query);
    if (v4) {
        const address = parseIpv4(v4[1]);
        const length = v4[2] !== undefined ? Number(v4[2]) : maskLength(parseIpv4(v4[3]) ?? -1);
        if (address === null || length === null || length > 32)
            return null;
        const mask = maskOf(length);
        const size = 2 ** (32 - length);
        const network = address - (address % size);
        const broadcast = network + size - 1;
        // A /31 is a link between two routers: both addresses are usable; a /32 is one host.
        const [first, last, hosts] = length >= 31 ? [network, broadcast, size] : [network + 1, broadcast - 1, size - 2];
        const rows = [
            {id: 'range', value: first === last ? formatIpv4(first) : `${formatIpv4(first)} – ${formatIpv4(last)}`,
                label: fill(hosts === 1 ? _('Usable address · 1 host') : _('Usable range · {count} hosts'), {count: count(hosts)})},
            {id: 'mask', value: formatIpv4(mask), label: fill(_('Mask (/{length})'), {length})},
            {id: 'network', value: formatIpv4(network), label: _('Network address')},
        ];
        if (length < 31)
            rows.push({id: 'broadcast', value: formatIpv4(broadcast), label: _('Broadcast address')});
        return {text: query, rows};
    }

    // IPv6: "address/n".
    const v6 = /^([0-9a-fA-F:]+)\/(\d{1,3})$/.exec(query);
    if (v6) {
        const address = parseIpv6(v6[1]);
        const length = Number(v6[2]);
        if (address === null || length > 128)
            return null;
        const hostBits = BigInt(128 - length);
        const network = (address >> hostBits) << hostBits;
        const last = network + (1n << hostBits) - 1n;
        const addresses = 1n << hostBits;
        // Up to 2^64 the number is written out; beyond, as a power of two.
        const many = hostBits <= 64n ? count(addresses) : `2${superscript(hostBits)}`;
        return {
            text: query,
            rows: [
                {id: 'prefix', value: `${formatIpv6(network)}/${length}`, label: _('Prefix')},
                {id: 'first', value: formatIpv6(network), label: _('First address')},
                {id: 'last', value: formatIpv6(last), label: _('Last address')},
                {id: 'count', value: many, label: _('Number of addresses')},
            ],
        };
    }
    return null;
}
