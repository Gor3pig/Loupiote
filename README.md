<div align="center">

<img src="data/icons/luciole-256x256.png" alt="Luciole" width="160" height="160">

# Luciole

*Light up what you are looking for.*

A Spotlight-style launcher for GNOME: one shortcut, a few letters, and your applications, files,
settings and answers are there.

[![License: GPL v2+](https://img.shields.io/badge/license-GPL--2.0--or--later-3584e4?style=for-the-badge)](LICENSE)
[![GNOME](https://img.shields.io/badge/GNOME-50%20%C2%B7%2051-4a86cf?style=for-the-badge&logo=gnome&logoColor=white)](https://www.gnome.org)
[![GJS](https://img.shields.io/badge/GJS-GNOME%20Shell%20extension-e66100?style=for-the-badge&logo=javascript&logoColor=white)](https://gjs.guide/extensions/)
[![Latest release](https://img.shields.io/github/v/release/Gor3pig/Luciole?style=for-the-badge&label=version&color=9141ac)](https://github.com/Gor3pig/Luciole/releases/latest)

**English** · [Français](README.fr.md)

[Features](#features) · [Principles](#principles) · [Installation](#installation) · [Keyboard](#keyboard) · [Privacy](#privacy) · [Development](#development)

<img src="docs/screenshots/search.png" alt="Luciole showing applications and files for a few letters" width="720">

</div>

---

## What is Luciole?

Press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd> (or click the magnifier in the top bar), type a few letters: a small window in the
middle of the screen shows what matches, while you type. <kbd>Enter</kbd> opens it, <kbd>Esc</kbd>
puts everything away. Luciole is an extension of GNOME Shell: nothing to start, nothing to keep
open, and it looks like the rest of your desktop.

## Features

<table>
<tr>
<td width="33%" valign="top">

**Search**<br>Applications and files side by side, accents and case ignored, initials and
letters in order understood.

</td>
<td width="33%" valign="top">

**Files and folders**<br>From the index GNOME already keeps, folders in a section of their own,
and a document found by a word of its content; <kbd>/pdf</kbd>, <kbd>/images</kbd>… restrict a
search to one type of file.

</td>
<td width="33%" valign="top">

**Calculate**<br>`2+2*3`, `15% of 80`, `5 km in m`, `20 °C to °F`, and dates and time zones:
`3pm Tokyo`, `in 45 days`, `days until Dec 25`, and networks: `192.168.1.0/24`, `2001:db8::/48`.
Also questions in plain words, in English or French: `hours between 1:45pm and 6:30pm`,
`days until Dec 25`, `week 12`, `working days between Dec 1 and Dec 31`, `holidays 2027`, `120 incl. tax to excl. tax`,
`loan 200000 at 3.5% over 20 years`, `4 GB at 100 Mb/s`, `10 km in 52 min`, `42 in words`, `next full moon`.
The answer comes first, and <kbd>Enter</kbd> copies it. A phrase that is not fully understood gives
no answer, never a guess.

</td>
</tr>
<tr>
<td width="33%" valign="top">

**System**<br>Settings panels and the shell's own actions: lock, screenshot, restart… Nothing
that ends your session is ever chosen for you.

</td>
<td width="33%" valign="top">

**Preview and act**<br><kbd>Space</kbd> previews a file; <kbd>Ctrl</kbd>+<kbd>K</kbd> or a right click
opens its menu, as in Files: open with…, show in folder, open it in your terminal, copy it.

</td>
<td width="33%" valign="top">

**Remember**<br><kbd>↑</kbd> brings back your previous searches, and what you open often comes
first.

</td>
</tr>
<tr>
<td width="33%" valign="top">

**Quick settings**<br>`dark`, `do not disturb`, `night light`, `wifi`, `bluetooth`,
`airplane`: the state is shown, <kbd>Enter</kbd> turns it.

</td>
<td width="33%" valign="top">

**Emoji and symbols**<br>`:heart`, `:arrow`, `:euro`: a grid to choose from, and
<kbd>Enter</kbd> copies the character.

</td>
<td width="33%" valign="top">

**Paths and addresses**<br>`~/Doc` or `/etc/ho` lists the folder; <kbd>Tab</kbd> completes the
name, as in a terminal. `github.com` opens in your browser.

</td>
</tr>
</table>

<p align="center">
<img src="docs/screenshots/menu.png" alt="The menu of actions of a file" width="400">
<img src="docs/screenshots/calculator.png" alt="A calculation answered in the field" width="400">
</p>

<p align="center">
<img src="docs/screenshots/sentence.png" alt="A question in plain words, answered in the field" width="400">
</p>

<p align="center">
<img src="docs/screenshots/quick.png" alt="The dark style, a quick setting, with its state" width="400">
<img src="docs/screenshots/emoji.png" alt="The grid of emoji for “:heart”" width="400">
</p>

<p align="center">
<img src="docs/screenshots/content.png" alt="Documents found by a word of their content" width="400">
<img src="docs/screenshots/network.png" alt="A network worked out: range, mask, addresses" width="400">
</p>

## Principles

**Local only, no network** · **Nothing typed is ever sent anywhere** · **Made for GNOME** · **Tested in a real shell**

## Installation

Luciole needs **GNOME Shell 50 or 51** on Wayland. File results need **LocalSearch**, the indexer
GNOME ships with (applications and the rest work without it).

### From a release

1. Download `luciole@gor3pig.github.io.shell-extension.zip` from the
   [latest release](https://github.com/Gor3pig/Luciole/releases/latest).
2. Install it:

   ```sh
   gnome-extensions install --force luciole@gor3pig.github.io.shell-extension.zip
   ```

3. Log out and back in (GNOME on Wayland loads new extensions at login), then enable it:

   ```sh
   gnome-extensions enable luciole@gor3pig.github.io
   ```

### From the source

```sh
git clone https://github.com/Gor3pig/Luciole.git
cd Luciole
make pack
gnome-extensions install --force dist/luciole@gor3pig.github.io.shell-extension.zip
```

Then log out and back in, and enable it as above.

## Keyboard

| Keys | What they do |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd> | open or close Luciole (can be changed in the settings) |
| <kbd>↑</kbd> <kbd>↓</kbd> · <kbd>Tab</kbd> | move in the results · jump to the next section |
| <kbd>Enter</kbd> · <kbd>Ctrl</kbd>+<kbd>Enter</kbd> | open · show a file, selected, in its folder |
| <kbd>Ctrl</kbd>+<kbd>K</kbd>, <kbd>→</kbd> at the end of the field, or a right click | the menu of the selected result (or of the one clicked) |
| <kbd>Ctrl</kbd>+<kbd>C</kbd> | copy the selected file or folder, to paste it in Files |
| <kbd>Space</kbd> or <kbd>Ctrl</kbd>+<kbd>Y</kbd> | preview the selected file |
| <kbd>Ctrl</kbd>+<kbd>0</kbd> … <kbd>6</kbd> | everything, applications, files, folders, calculator, system, emoji |
| <kbd>↑</kbd> in the empty field | a previous search |
| <kbd>/</kbd> | a type of file: `/pdf`, `/images`, `/documents`, `/folders`… |
| <kbd>:</kbd> | emoji and symbols (`:heart`); ↓ goes into the grid, then the four arrows go through it |
| <kbd>~/</kbd> or a path, then <kbd>Tab</kbd> | complete a path |
| <kbd>Esc</kbd> | clear the field, then close |

## Settings

`gnome-extensions prefs luciole@gor3pig.github.io`, or Extensions › Luciole, in three pages:
**General** (the shortcut, the magnifier in the top bar, whether a result opens with a single or a double click, how many results
each source shows, the terminal to open), **Appearance** (the theme, among "GNOME", which follows GNOME's accent colour,
Gruvbox, Dracula, Nord, Catppuccin, Tokyo Night, Solarized and One Dark; how see-through the
background is, with an optional blur; a dimmed background, animations) and **Search** (which sources
are searched, the text of files and emoji among them, folders and file types to leave out, whether searches are remembered, with a button
to forget them).

<p align="center">
<img src="docs/screenshots/dark.png" alt="Luciole in the dark style, with the filter of file types" width="400">
<img src="docs/screenshots/themes.png" alt="Luciole in the Gruvbox theme" width="400">
</p>

## Privacy

- Nothing leaves your computer: no network access, no telemetry, no account.
- What you type is reduced to plain words and given to the file index as a value, never as part
  of a query.
- A quick setting is read only when your search is about it, and turned only when you press
  <kbd>Enter</kbd> on its row.
- What Luciole remembers (the results you open, to rank them, and your last searches) stays in
  `~/.local/share/luciole/`, readable by you only, and can be erased from the settings.

How every input is handled, and how it is tested, is described in
[docs/security.md](docs/security.md).

## Development

```sh
make check          # ESLint and unit tests (plain gjs, no shell needed)
make gate           # the quality gate: unit, random-data, mutation and real-shell tests
make test-gnome50   # the tests on GNOME Shell 50, in a podman container
make capture        # screenshots of the launcher, light and dark
```

[docs/testing.md](docs/testing.md) explains the tests, [docs/architecture.md](docs/architecture.md)
the code, and [docs/performance.md](docs/performance.md) the time budgets.

## License

Luciole is free software released under the [GNU GPL v2 or later](LICENSE).
