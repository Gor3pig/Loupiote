// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Lists the sentences of the DEVELOPMENT corpus a calculation does not get right, with what was read.
//   gjs -m tests/tools/show-failures.js <calculation> [<calculation>...]
// Never use it on a corpus kept apart: that one is measured, not read (see measure-phrases.js).

import {corpusProvider, loadCorpus, verdict} from '../phrase-corpus.js';

const wanted = ARGV;
const read = await corpusProvider();
for (const entry of loadCorpus('tests/data/phrases').filter(item => item.expected && wanted.includes(item.calc))) {
    const readings = await read(entry.phrase);
    const outcome = verdict(entry, readings);
    if (outcome !== 'right')
        print(`${outcome.toUpperCase()}  ${entry.phrase}  | expected ${JSON.stringify(entry.expected)} | got ${JSON.stringify(readings.map(({calc, ...fields}) => ({calc, ...fields})))}`);
}
