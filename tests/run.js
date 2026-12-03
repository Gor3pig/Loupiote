// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Runs every tests/*.test.js with plain gjs:  gjs -m tests/run.js
// With --fuzz it runs tests/fuzz/*.test.js instead (random data, see tests/fuzz/random.js).
//
//   --only a.test.js,b.test.js   only these files, in this order (the mutation checks use it)
//   --bail                       stop at the first failure

import Gio from 'gi://Gio';
import System from 'system';

import {takeTests} from './harness.js';

const testsDir = Gio.File.new_for_uri(import.meta.url).get_parent();
const dir = ARGV.includes('--fuzz') ? testsDir.get_child('fuzz') : testsDir;
const bail = ARGV.includes('--bail');
const only = ARGV.includes('--only') ? (ARGV[ARGV.indexOf('--only') + 1] ?? '').split(',').filter(Boolean) : null;
let names = [];
const enumerator = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
for (let info = enumerator.next_file(null); info; info = enumerator.next_file(null)) {
    if (info.get_name().endsWith('.test.js'))
        names.push(info.get_name());
}
names.sort();
if (only) {
    // A name that is not a test file is an error, never a silent "nothing to run".
    const unknown = only.filter(name => !names.includes(name));
    if (unknown.length > 0) {
        print(`unknown test file(s): ${unknown.join(', ')}`);
        System.exit(2);
    }
    names = only;
}

let passed = 0;
let failed = 0;

for (const name of names) {
    await import(`${dir.get_uri()}/${name}`);
    for (const {name: title, fn} of takeTests()) {
        try {
            await fn();
            passed++;
            print(`ok   ${name}: ${title}`);
        } catch (error) {
            failed++;
            print(`FAIL ${name}: ${title}\n     ${error.message}`);
            if (bail) {
                print(`\nstopped at the first failure (--bail), ${passed} passed before it`);
                System.exit(1);
            }
        }
    }
}

print(`\n${passed} passed, ${failed} failed`);
System.exit(failed > 0 || passed === 0 ? 1 : 0);
