// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// What the calculator source answers to sentences given on the command line (for development).
//   gjs -m tests/tools/read-one.js "<sentence>" ["<sentence>"...]

import {corpusProvider} from '../phrase-corpus.js';

const read = await corpusProvider();
for (const phrase of ARGV)
    print(`${phrase}  =>  ${JSON.stringify(await read(phrase))}`);
