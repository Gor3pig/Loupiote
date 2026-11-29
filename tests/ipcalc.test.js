// SPDX-FileCopyrightText: 2026 Luciole contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {evaluateNetwork, formatIpv4, formatIpv6, parseIpv4, parseIpv6} from '../src/core/ipcalc.js';
import {assertEquals, test} from './harness.js';

const rows = text => evaluateNetwork(text, {locale: 'fr-FR'})?.rows.map(row => `${row.label}: ${row.value}`) ?? null;

test('an IPv4 network: usable range and hosts, mask, network and broadcast addresses', () => {
    assertEquals(rows('192.168.1.0/24'), ['Usable range · 254 hosts: 192.168.1.1 – 192.168.1.254', 'Mask (/24): 255.255.255.0',
        'Network address: 192.168.1.0', 'Broadcast address: 192.168.1.255']);
    assertEquals(rows('10.0.0.5/22')[0], 'Usable range · 1\u202f022 hosts: 10.0.0.1 – 10.0.3.254', 'an address placed in its network');
    assertEquals(rows('10.0.0.5 255.255.252.0'), rows('10.0.0.5/22'), 'the mask written as an address');
    assertEquals(rows('10.0.0.5/255.255.252.0'), rows('10.0.0.5/22'));
    assertEquals(rows('  10.0.0.5   255.255.252.0 '), rows('10.0.0.5/22'));
    assertEquals(rows('0.0.0.0/0')[1], 'Mask (/0): 0.0.0.0');
});

test('a /31 links two routers, a /32 is one host: no broadcast address', () => {
    assertEquals(rows('10.1.1.1/31'), ['Usable range · 2 hosts: 10.1.1.0 – 10.1.1.1', 'Mask (/31): 255.255.255.254', 'Network address: 10.1.1.0']);
    assertEquals(rows('10.1.1.1/32'), ['Usable address · 1 host: 10.1.1.1', 'Mask (/32): 255.255.255.255', 'Network address: 10.1.1.1']);
    assertEquals(rows('10.1.1.1/30')[3], 'Broadcast address: 10.1.1.3');
});

test('an IPv6 network: prefix, first and last addresses, how many', () => {
    assertEquals(rows('2001:db8::/48'), ['Prefix: 2001:db8::/48', 'First address: 2001:db8::', 'Last address: 2001:db8:0:ffff:ffff:ffff:ffff:ffff', 'Number of addresses: 2^80']);
    assertEquals(rows('2001:DB8:0:0:1:0:0:1/64')[0], 'Prefix: 2001:db8::/64', 'the address placed in its network');
    assertEquals(rows('2001:DB8:0:0:1:0:0:1/64')[3], 'Number of addresses: 18\u202f446\u202f744\u202f073\u202f709\u202f551\u202f616', 'written out up to 2^64');
    assertEquals(rows('fe80::1/128'), ['Prefix: fe80::1/128', 'First address: fe80::1', 'Last address: fe80::1', 'Number of addresses: 1']);
    assertEquals(rows('::/0')[2], 'Last address: ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff');
});

test('only a network is one: an address alone, a wrong mask or prefix are not', () => {
    for (const odd of ['192.168.1.1', '192.168.1.0/33', '10.0.0.5 255.0.255.0', '256.1.1.1/8', '01.2.3.4/8', '3/4', '1.2.3/8', '2001:db8::/129',
        '2001:db8::1::/48', '12345::/16', '1:2:3:4:5:6:7:8:9/64', '1:2:3/64', 'fe80::1', '', 'x'.repeat(80), null])
        assertEquals(evaluateNetwork(odd), null, String(odd));
});

test('addresses are read and written as the standards say', () => {
    assertEquals(parseIpv4('192.168.1.10'), 3232235786);
    assertEquals(formatIpv4(3232235786), '192.168.1.10');
    assertEquals(parseIpv4('1.2.3'), null);
    assertEquals(String(parseIpv6('::1')), '1');
    assertEquals(String(parseIpv6('1:2:3:4:5:6:7:8')), String(0x00010002000300040005000600070008n));
    assertEquals(formatIpv6(parseIpv6('2001:db8:0:0:1:0:0:1')), '2001:db8::1:0:0:1', 'the first of two equal runs of zeros');
    assertEquals(formatIpv6(parseIpv6('2001:db8:0:1:1:1:1:1')), '2001:db8:0:1:1:1:1:1', 'a single zero is not shortened');
    assertEquals(formatIpv6(0n), '::');
    assertEquals(parseIpv6(':::'), null);
});
