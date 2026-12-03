// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Measures how well the calculations understand a corpus of sentences. It prints the rate of each
// calculation and the total, never a sentence: a corpus kept apart stays unseen.
//   gjs -m tests/tools/measure-phrases.js <corpus file or folder> [<negatives file>] [--all]
// Without --all, only the calculations Loupiote answers so far are counted.

import {READY, corpusProvider, exists, loadCorpus, verdict} from '../phrase-corpus.js';

const args = ARGV.filter(arg => !arg.startsWith('--'));
const all = ARGV.includes('--all');
if (args.length < 1 || !exists(args[0])) {
    printerr('usage: measure-phrases.js <corpus file or folder> [<negatives file>] [--all]');
    imports.system.exit(2);
}

const read = await corpusProvider();
const entries = loadCorpus(args[0]).filter(entry => entry.expected && (all || READY.includes(entry.calc)));
const byCalc = new Map();
for (const entry of entries) {
    const counts = byCalc.get(entry.calc) ?? {right: 0, wrong: 0, missed: 0};
    counts[verdict(entry, await read(entry.phrase))]++;
    byCalc.set(entry.calc, counts);
}
const total = {right: 0, wrong: 0, missed: 0};
const rate = ({right, wrong, missed}) => `${(100 * right / Math.max(1, right + wrong + missed)).toFixed(1).padStart(5)} %`;
print('calculation              understood  wrong  missed');
for (const [calc, counts] of [...byCalc].sort()) {
    print(`${calc.padEnd(24)} ${rate(counts)}  ${String(counts.wrong).padStart(5)}  ${String(counts.missed).padStart(6)}`);
    for (const key of Object.keys(total))
        total[key] += counts[key];
}
print(`${'TOTAL'.padEnd(24)} ${rate(total)}  ${String(total.wrong).padStart(5)}  ${String(total.missed).padStart(6)}   (${entries.length} sentences)`);

if (args[1]) {
    const negatives = loadCorpus(args[1]);
    let answered = 0;
    for (const entry of negatives)
        answered += (await read(entry.phrase)).length > 0 ? 1 : 0;
    print(`negatives: ${answered} answered by a calculation, of ${negatives.length} (must be 0)`);
}
