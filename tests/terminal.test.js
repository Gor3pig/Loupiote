// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {
    KNOWN_TERMINALS, chooseTerminal, execWithoutFieldCodes, folderArgv, parseTerminalList, usableTerminals,
} from '../src/core/terminal.js';
import {assert, assertEquals, test} from './harness.js';

// The two terminals installed here, as their desktop entries say.
const GHOSTTY = {id: 'com.mitchellh.ghostty.desktop', name: 'Ghostty', exec: ['ghostty', '--gtk-single-instance=true'], argDir: '--working-directory='};
const PTYXIS = {id: 'org.gnome.Ptyxis.desktop', name: 'Terminal', exec: ['ptyxis'], argDir: '--working-directory'};
const found = (...programs) => program => (programs.includes(program) ? `/usr/bin/${program}` : null);

test('a folder is joined to an argument that ends with "=", given apart otherwise', () => {
    assertEquals(folderArgv({argv: ['/usr/bin/ghostty'], argDir: '--working-directory='}, '/home/me/a b'), ['/usr/bin/ghostty', '--working-directory=/home/me/a b']);
    assertEquals(folderArgv({argv: ['/usr/bin/ptyxis'], argDir: '--working-directory'}, '/x'), ['/usr/bin/ptyxis', '--working-directory', '/x']);
});

test('a terminal is started from its entry, by the program found, never through a shell', () => {
    const [ghostty, ptyxis] = usableTerminals([GHOSTTY, PTYXIS], found('ghostty', 'ptyxis'));
    assertEquals(chooseTerminal([ghostty], '').argvFor('/home/me/a "b"; rm -rf ~'),
        ['/usr/bin/ghostty', '--gtk-single-instance=true', '--working-directory=/home/me/a "b"; rm -rf ~']);
    // Ptyxis opens a new window, whatever its entry says, so as not to add a tab on another workspace.
    assertEquals(chooseTerminal([ptyxis], '').argvFor('/x'), ['/usr/bin/ptyxis', '--new-window', '--working-directory', '/x']);
});

test('only a terminal whose program is found, as a full path, and that can open a folder, is usable', () => {
    assertEquals(usableTerminals([GHOSTTY], found()), [], 'not installed');
    assertEquals(usableTerminals([GHOSTTY], () => 'ghostty'), [], 'a path that is not absolute is not trusted');
    const noDir = {id: 'xterm.desktop', name: 'XTerm', exec: ['xterm']};
    assertEquals(usableTerminals([noDir], found('xterm')), [], 'no way to tell it a folder');
    const console = {id: 'org.gnome.Console.desktop', name: 'Console', exec: ['kgx']};
    assertEquals(usableTerminals([console], found('kgx'))[0].argDir, '--working-directory=', 'GNOME\'s own are known');
    for (const odd of [null, {}, {id: 'a.desktop', name: '', exec: ['a']}, {id: 'a.desktop', name: 'A', exec: []}, {id: 'a.desktop', name: 'A', exec: [5]}])
        assertEquals(usableTerminals([odd], found('a')), [], JSON.stringify(odd));
    assertEquals(usableTerminals('nope', found()), []);
    assertEquals(usableTerminals([GHOSTTY, GHOSTTY], found('ghostty')).length, 1, 'an entry counts once');
});

test('the field codes of Exec are left out: a terminal is started on no file', () => {
    assertEquals(execWithoutFieldCodes(['foot', '%U', '--a=100%%']), ['foot', '--a=100%']);
    assertEquals(execWithoutFieldCodes(['%F']), null);
    assertEquals(execWithoutFieldCodes(['']), null);
    assertEquals(execWithoutFieldCodes('foot'), null);
});

test('the terminal chosen is used; automatic takes the system\'s preferred one, then GNOME\'s own', () => {
    const usable = usableTerminals([GHOSTTY, PTYXIS], found('ghostty', 'ptyxis'));
    assertEquals(chooseTerminal(usable, 'com.mitchellh.ghostty.desktop').name, 'Ghostty');
    assertEquals(chooseTerminal(usable, '').name, 'Terminal', 'nothing preferred: GNOME\'s Ptyxis first');
    assertEquals(chooseTerminal(usable, '', ['missing.desktop', 'com.mitchellh.ghostty.desktop']).name, 'Ghostty', 'the first preferred one installed');
    assertEquals(chooseTerminal(usable, 'gone.desktop').name, 'Terminal', 'a terminal uninstalled since: automatic');
    const others = usableTerminals([{...GHOSTTY, name: 'Zed'}, {id: 'b.desktop', name: 'Alpha', exec: ['b'], argDir: '-d'}], found('ghostty', 'b'));
    assertEquals(chooseTerminal(others, '').name, 'Alpha', 'none of GNOME\'s: the first by name');
    assertEquals(chooseTerminal([], ''), null);
    assertEquals(KNOWN_TERMINALS.map(t => t.program), ['ptyxis', 'kgx', 'gnome-terminal']);
});

test('the list of preferred terminals: one entry per line, comments and directives left out', () => {
    assertEquals(parseTerminalList('# mine\n#org.example.Old.desktop\ncom.mitchellh.ghostty.desktop:new-window\n\n  org.gnome.Ptyxis.desktop  \n+exec\n-org.gnome.Console.desktop\n/usr/bin/foot\nnot a desktop id\ncom.mitchellh.ghostty.desktop\n'),
        ['com.mitchellh.ghostty.desktop', 'org.gnome.Ptyxis.desktop']);
    assertEquals(parseTerminalList(null), []);
    assertEquals(parseTerminalList(`${'a'.repeat(300)}.desktop`), [], 'a line too long is not read');
    assertEquals(parseTerminalList(Array.from({length: 100}, (_, i) => `t${i}.desktop`).join('\n')).length, 64, 'at most 64');
    assert(Object.isFrozen(KNOWN_TERMINALS) && Object.isFrozen(KNOWN_TERMINALS[0]), 'frozen');
});
