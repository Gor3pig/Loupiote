# Loupiote user guide

*[Version française](../fr/README.md)*

Loupiote is a launcher for GNOME: press one shortcut, type a few letters, and applications, files, answers to calculations, emoji and system actions appear in a small window while you type. This guide shows how to use it, from the first search to the settings.

<img src="../../screenshots/search.png" alt="Loupiote showing the best match, an application and Settings panels for a few letters" width="720">

## Contents

**Discover**

- [Getting started](#getting-started): install, open, search, close
- [Searching](#searching): applications, files, folders, content, types of files, phrases and dates, aliases, thumbnails
- [Working with a result](#working-with-a-result): open, preview, menu of actions, copy

**Use**

- [Calculating](#calculating): operations, units, dates, and questions in plain words
- [Timer](#timer): start a countdown and be told when it ends
- [Quick settings, Settings and system actions](#quick-settings-settings-and-system-actions)
- [Emoji and symbols](#emoji-and-symbols)
- [Paths and web addresses](#paths-and-web-addresses)
- [Remembering what you did](#remembering-what-you-did): previous searches, often-used results, learning from your choices

**Go further**

- [Preferences](#preferences): the three pages of settings
- [Themes and look](#themes-and-look)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Privacy](#privacy)
- [Questions and answers](#questions-and-answers)

## Getting started

> [!NOTE]
> Loupiote is an extension of GNOME Shell. There is nothing to start and nothing to keep open: once it is enabled, it is part of your desktop.

### Install it

1. Download `loupiote@gor3pig.github.io.shell-extension.zip` from the [latest release](https://github.com/Gor3pig/Loupiote/releases/latest).
2. Install it:

   ```sh
   gnome-extensions install --force loupiote@gor3pig.github.io.shell-extension.zip
   ```

3. Log out and back in (GNOME on Wayland loads new extensions at login), then enable it:

   ```sh
   gnome-extensions enable loupiote@gor3pig.github.io
   ```

Loupiote runs on GNOME Shell 50 and 51.

### Open it, search, close it

1. Press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd>, or click the magnifier in the top bar. You can change the shortcut in the [preferences](#preferences).
2. Type a few letters. Results appear while you type, grouped in sections: **Top Hit**, **Applications**, **Files**, **Folders**, **Calculator**, **System**…
3. Press <kbd>Enter</kbd> to open the highlighted result, or use <kbd>↑</kbd> and <kbd>↓</kbd> to choose another.
4. Press <kbd>Esc</kbd> to clear the field, and <kbd>Esc</kbd> again to put everything away.

The first three times the window opens, a line under the field says what to type; it goes away as soon as you type, and does not come back.

> [!TIP]
> Type `?` alone to see what can be typed: a type of file, a period, an exact phrase, a word to leave out, a timer, a conversion, a path. <kbd>Enter</kbd> on a line puts its example in the field, ready to change.

> [!TIP]
> <kbd>Tab</kbd> jumps to the next section, and <kbd>Ctrl</kbd>+<kbd>0</kbd> to <kbd>Ctrl</kbd>+<kbd>6</kbd> show one section only (see [Keyboard shortcuts](#keyboard-shortcuts)). The buttons under the field do the same with the mouse.

## Searching

### Applications and files side by side

Loupiote ignores capitals and accents, and understands initials and letters in order: `ff` finds *Firefox*, `ssh` finds *Secure Shell*. The best match comes first, under **Top Hit**.

### Files and folders

Files and folders come from the index GNOME already keeps (the file search service of the desktop, the one Files and the Activities search use). Loupiote does not index anything by itself.

Under each file you see its folder; on the right of the row, in bold, when it changed and, under it, how big it is (*yesterday*, *184 kB*). Recent files are told in days (*yesterday*, *3 days ago*), then in weeks, then by date. A folder has only a date. Sizes are counted as Files counts them (1 kB = 1000 bytes). When the folder is too long for the line, its middle is shortened so that the date and the size always stay readable; keep the pointer still on the row for about a second to see the whole path next to it. The date, the size and this tip can each be turned off in the preferences.

If the index does not know a file yet, it cannot be found: files and folders under the folders your search service watches (by default, your personal folder's usual places) are covered. See [Questions and answers](#questions-and-answers).

### Finding a document by what is inside

With **Text in Files** turned on (see [Preferences](#preferences)), a document is also found by a word of its content. It appears in the **In Contents** section, with the passage where the word is, the words found in bold. A word of at least three letters is needed.

<img src="../../screenshots/content.png" alt="Documents found by a word of their content" width="400">

### Only one type of file

Type <kbd>/</kbd> and a type, then your words: `/pdf invoice`, `/images holiday`. Typing <kbd>/</kbd> alone lists the types.

| Type | What it covers |
|---|---|
| `/pdf` | PDF documents |
| `/documents` (`/docs`) | PDF, OpenDocument, Word, Excel, PowerPoint, RTF |
| `/images` (`/photos`) | PNG, JPEG, GIF, WebP, SVG, HEIC… |
| `/text` | text, Markdown, CSV, HTML, JSON, configuration files… |
| `/music` (`/audio`) | MP3, Ogg, FLAC, WAV… |
| `/videos` | MP4, MKV, WebM… |
| `/archives` (`/zip`) | zip and other archives |
| `/folders` | folders only |

The names also work in French (`/dossiers`, `/musique`…).

<img src="../../screenshots/types.png" alt="The search narrowed to PDF files with /pdf" width="400">

### Exact phrases, exclusions and dates

Three things you can add to a search of files:

- **A phrase in quotes** finds the words together, in this order: `"annual report"`.
- **A dash before a word** leaves out the files whose name has it: `report -draft`, or `report -"first draft"`.
- **A time** finds the files changed in it: `report last week`, `invoice yesterday`, `photos in March`, `notes last 7 days`, `taxes in 2025`. Today, yesterday, this or last week, month and year, a month with or without its year, a year, and "last N days, weeks, months or years" are understood, in English and in French. The time understood shows as a small label at the right of the field; a click on it takes the time out of the search and keeps the words.

A time counts only when said with its word (*last week*, *in March*): a file called `mars.txt` or `today.txt` is still found, and putting the words in quotes always searches them as they are.

### Your own aliases

An alias is a short word of your own for an application, a file or a folder: type it alone and its target comes first, whatever its real name (`ff` for Firefox, `docs` for a folder). They are made in **Preferences › Search › Aliases**. While you type the word, the form says when it is already the beginning of an application's name (`fir` leads to Firefox): the alias is still accepted, and comes first. An alias whose target has gone is shown as missing and does nothing.

### Thumbnails

Images and PDF files show their thumbnail in place of the icon, once GNOME has made it (Loupiote never makes any itself). A file without one keeps its icon. It can be turned off in **Preferences › Search**.

### When the file search is busy or off

If the index is still working, a line under the results says so (*Indexing in progress (63 %): recent files may be missing*). If the file search service is off or does not answer, a line tells you to turn it on in Settings › Search. Nothing is shown when all is well, and the other sources keep working.

### Leaving some places out

In **Search** (see [Preferences](#preferences)) you can exclude folders (`node_modules` is excluded by default) and types of files, so that they never appear.

## Working with a result

### Open it

<kbd>Enter</kbd> opens the highlighted result: an application starts, a file opens in its usual application, a folder in Files. With the mouse, a click opens it (or a double click, if you chose so in the preferences).

### Preview a file

<kbd>Space</kbd> (once you have moved with the arrows: before that, it is a space in your search) or <kbd>Ctrl</kbd>+<kbd>Y</kbd> previews the highlighted file in GNOME's previewer, if it is installed. Close the preview and Loupiote is where you left it.

### The menu of actions

<kbd>Ctrl</kbd>+<kbd>K</kbd>, the <kbd>→</kbd> key at the end of the field, or a right click opens the menu of the result, as in Files:

| Action | What it does |
|---|---|
| **Open** (<kbd>Enter</kbd>) | opens it |
| **Open With…** | lets you choose the application |
| **Preview** (<kbd>Ctrl</kbd>+<kbd>Y</kbd>) | shows it in the previewer |
| **Show in Folder** (<kbd>Ctrl</kbd>+<kbd>Enter</kbd>) | opens Files with the file selected |
| **Properties** (<kbd>Alt</kbd>+<kbd>Enter</kbd>) | shows the properties window of Files: name, type, size, dates, permissions |
| **Open Its Folder in Terminal** | opens your terminal in the folder |
| **Copy File** (<kbd>Ctrl</kbd>+<kbd>C</kbd>) | puts the file on the clipboard, ready to paste in Files |
| **Copy Path**, **Copy Name** | puts the path or the name on the clipboard, as text |

**Properties** appears only for a local file or folder, and only if Files answers.

<img src="../../screenshots/menu.png" alt="The menu of actions of a file" width="400">

> [!NOTE]
> Nothing is ever written to the clipboard unless you ask: <kbd>Enter</kbd> on an answer or an emoji copies it, and the actions above copy what they name.

## Calculating

Type a calculation, a conversion, a date or a question: the answer comes first, in the **Calculator** section. <kbd>Enter</kbd> copies it, and the menu (<kbd>Ctrl</kbd>+<kbd>K</kbd>) can also copy the whole calculation.

<img src="../../screenshots/sentence.png" alt="A question in plain words, answered in the field" width="400">

### Operations and units

`2+2*3`, `(12+8)/4`, `15% of 80`, `sqrt(144)`; units: `5 km in m`, `20 °C to °F`, `3 lb in kg`, `90 km/h in m/s`, `10 acres in hectares`, `2.2 bar in psi`, `2000 kcal in kJ`.

### Dates, hours and time zones

| You type | You get |
|---|---|
| `3pm Tokyo` | the time here, and the gap |
| `in 45 days` | the date |
| `next monday`, `last friday` | the date of that day of the week (never today: a week ahead or back) |
| `days until Dec 25` | the number of days, and in weeks |
| `25/12` | the date (December 25) **and**, below it, the division. When the first number can be a month (`1/4`, `10/3`), the division comes first |

### Questions in plain words

Loupiote understands questions typed the way you would ask them, in English or in French. Capitals, accents, punctuation and a final `?` do not matter. A phrase that is not understood from its first word to its last gives **no answer** rather than a guess, and the other sections stay as they are.

**Hours and durations**

| You type | You get |
|---|---|
| `hours between 1:45pm and 6:30pm` | 4 h 45 min |
| `from 10pm to 6am` | 8 h (past midnight) |
| `1:45pm + 2h30` | 4:15 PM |
| `1h20 + 45 min + 2h` | 4 h 05 min |
| `1.75 h` | 1 h 45 min |
| `until 6pm` | the time left |
| `25% of 8 h`, `7h30 × 5` | 2 h, 37 h 30 min |

**Dates and calendar**

| You type | You get |
|---|---|
| `what day is Jul 14, 2027` | the day of the week, and the week number |
| `week 12`, `current week` | from Monday to Sunday |
| `Dec 25 + 45 days`, `Jan 15 + 2 months` | the date (Jan 31 + 1 month gives the end of February) |
| `since Sep 1, 2020`, `age Mar 12, 1980` | years, months and days |
| `days between Dec 3 and Dec 25` | 22 days (3 weeks and 1 day) |
| `from Dec 1 to Dec 31` | without a year, both dates are of the current year |
| `working days between Dec 1 and Dec 31` | working days, public holidays taken off |
| `10 working days after Dec 3` | the date |
| `holidays 2027`, `Easter 2027` | French public holidays (metropolitan France only) |

**Money** (no currency conversion: a `€` you type is only repeated)

| You type | You get |
|---|---|
| `120 incl. tax to excl. tax`, `100 excl. tax at 5.5%` | the amount with and without VAT (20 % by default) |
| `89 minus 15%`, `from 80 to 95` | the new price, the change in % |
| `split 87.50 between 4`, `tip 15% on 64` | the share each, the tip and the total |
| `loan 200000 at 3.5% over 20 years` | monthly payment and cost of interest, before insurance |
| `1000 at 3% for 10 years` | savings with compound interest |
| `2.49 for 750 g per kg` | the price per kilo or per litre |
| `3 for 12, 7 for ?` | rule of three |

<img src="../../screenshots/money.png" alt="A tip worked out in the field: the tip and the total" width="400">

**Trips and data**

| You type | You get |
|---|---|
| `4 GB at 100 Mb/s`, `1 TB in 2 h` | the time, or the speed |
| `120 km at 90 km/h`, `250 km in 2h30` | the time, or the speed |
| `10 km in 52 min`, `half marathon at 5:30` | pace per kilometre and speed |
| `450 km at 6.5 L/100 at 1.85 per litre` | the fuel and its price |
| `10 Mb/s for a month` | the volume of data |

**Numbers and the rest**

| You type | You get |
|---|---|
| `1990 in words` | the number in words (English and French) |
| `MCMXC`, `1990 in Roman numerals` | Roman numerals, both ways |
| `mean 12 15 9 18` | mean, sum, median, minimum, maximum |
| `1920x1080 ratio`, `16:9 of 1280 wide` | the ratio, the other side |
| `bmi 75 kg 1.80 m` | the body-mass index and its category (never kept in your history) |
| `2000 W for 3 h at 0.25 per kWh` | the energy and its cost |
| `12 V 2 A` | resistance and power (Ohm's law) |
| `27 inches 2560x1440` | the pixel density |
| `raid 5 4 disks of 4 TB` | usable capacity and failures tolerated |
| `50 Wh at 10 W`, `20000 mAh 3.7 V` | battery life, energy |
| `180 °C in thermostat`, `th 7` | oven thermostat, both ways |
| `next full moon`, `moon on Dec 24` | the date and the phase |

The calculations of everyday life below are asked in your own words, in French or in English. Loupiote answers only when it understands the whole sentence: a word it does not know leaves the sentence to the normal search, so a file with such a name is still found, and no figure is ever guessed.

**Kitchen and home**

| You type | You get |
|---|---|
| `2 cups in ml`, `3 tbsp in ml` | the conversion (French `tasse`: 250 ml; `cup`: 236.6 ml) |
| `recipe for 4 people 250 g flour for 6` | the amounts for the other number of people |
| `bread hydration 70% 500 g flour` | the water, or the flour, at that hydration |
| `room area 4 m by 3.5 m` | the area in m² |
| `paint 30 m²` | the litres (10 m² per litre, 2 coats) |
| `tiles 12 m² 30x30` | the number of tiles, 10 % waste included |
| `concrete slab 4 m by 3 m 12 cm` | the volume and the mass (2,400 kg per m³) |

**Body and work**

| You type | You get |
|---|---|
| `max heart rate 40 years` | the maximum heart rate (220 − age) and the endurance zone |
| `bmr man 80 kg 180 cm 30 years` | the basal metabolism (Mifflin-St Jeor) |
| `1rm 100 kg 5 reps` | the estimated one-rep max (Epley) |
| `lose 2 kg in 8 weeks deficit` | the deficit per day (7,700 kcal per kg) |
| `weighted average 12 weight 2 and 15 weight 3` | the weighted average |
| `14 out of 20 in percent`, `14 out of 20 on 10` | the mark in %, or on another scale |
| `needed grade for average 10 with 8 weight 2 and 11 weight 3, last weight 2` | the mark still to get |
| `15 an hour monthly`, `15 €/h in monthly`, `3000 monthly yearly salary` | the hourly, monthly or yearly pay (35 h a week unless said) |
| `leave earned after 7 months` | the days of paid leave (2.5 a month) |

**Computing**

| You type | You get |
|---|---|
| `sla 99.9% per year`, `sla 4 hours per year` | the downtime allowed, or the availability |
| `chmod 755`, `rwxr-xr-x to octal` | the permissions, both ways, explained |
| `timestamp 1700000000`, `timestamp 1 january 2030` | the date (UTC and here), or the timestamp |
| `255 to hex`, `0xff to decimal` | the conversion between binary, octal, decimal and hexadecimal |
| `cron */5 * * * *`, `cron every day at 10pm`, `cron every 15 minutes` | the sentence and the next run, or the expression |
| `ascii code of A`, `ascii 97` | the code of a character, or the character of a code |

**Daily life**

| You type | You get |
|---|---|
| `wake up at 8am what time should I go to bed`, `sleep cycles if I go to bed at 22:30` | the times to go to bed or to wake up, by cycles of 90 minutes |
| `square root of 81`, `2 to the power of 16`, `factorial of 6` | the result |
| `gcd of 24 and 36`, `lcm of 4 and 6` | the greatest common divisor, the least common multiple |
| `is 101 prime` | the answer, or the prime factors |

> [!NOTE]
> In a session in English, `3/12` is read month first (March 12); in French, day first. Written with the name of the month (`Dec 3`), a date is never ambiguous.

> [!NOTE]
> The words alone do not trigger a calculation. `week`, `holidays` or `moon` alone stay a plain search, so that a file with that name is still found.

### Networks

`192.168.1.0/24`, `2001:db8::/48`: the usable range, the mask, the network and broadcast addresses, the number of addresses.

## Timer

Type `timer 10 min`, `timer 1h30 tea` or `timer 25m` (in French, `minuteur`), and press <kbd>Enter</kbd>: the timer starts and Loupiote closes. When it ends, GNOME shows a notification with an alarm icon and plays the alarm sound of your sound theme (you can turn the sound off in the preferences; it also follows GNOME's setting for event sounds). A timer lasts from 1 second to 24 hours, and ten can run at once.

<img src="../../screenshots/timer.png" alt="A timer ready to start, with the time it will ring" width="400">

- Type `timer` alone to see the timers that are running, with the time left (when there is none, a first line reminds you how to start one: <kbd>Enter</kbd> puts the example in the field). A number with no unit (`timer 10`) is not guessed: a line asks you to add one (`timer 10 min`).
- The menu of a running timer (<kbd>Ctrl</kbd>+<kbd>K</kbd>) holds only **Cancel the Timer**: a running timer has nothing to open.
- Timers survive logging out and in. One that ended while the session was locked or closed is announced when you come back, once.

## Quick settings, Settings and system actions

- **Quick settings**: `dark`, `do not disturb`, `night light`, `wifi`, `bluetooth`, `airplane`. The row shows the current state, and <kbd>Enter</kbd> turns it. The state is read only when your search is about it.
- **Settings panels**: `display`, `sound`, `keyboard`… open the panel, in English or in French (`affichage`, `son`, `fond d’écran`).
- **System actions**: lock, screenshot, restart, log out, suspend, switch user, power off. Nothing that ends your session is ever chosen for you: Loupiote offers the action, and the shell asks you to confirm the drastic ones itself. They are found by their name and by the usual words of both languages (`logout`, `sleep`, `lock`, `shutdown`, `quitter`), even in a session in another language.

## Emoji and symbols

Type <kbd>:</kbd> and a word: `:heart`, `:arrow`, `:euro`. A grid appears: <kbd>↓</kbd> goes into it, the four arrows go through it, and <kbd>Enter</kbd> copies the character. Search by the name in your language.

<img src="../../screenshots/emoji.png" alt="The grid of emoji for “:heart”" width="400">

## Paths and web addresses

- A path (`~/Doc`, `/etc/ho`, or just `/usr`) lists the folder; <kbd>Tab</kbd> completes the name, as in a terminal. <kbd>Enter</kbd> opens the folder in Files.
- A web address (`github.com`) offers to open it in your browser. Loupiote itself never connects to anything.

## Remembering what you did

- <kbd>↑</kbd> in the empty field brings back your previous searches. **Remember Searches** in the preferences turns this on or off, and **Clear History** erases it.
- What you open often comes first among results that match equally well.
- **Resume the Last Search** (off by default, in **Search › History**): if you close the window without choosing anything and open it again within two minutes, the search comes back, selected, so that typing replaces it. It is kept in memory only, never written down, forgotten when the session is locked, and a search about health is never kept.
- **Learn From My Choices** (off by default, in **Search › History**): when you choose the same result twice for the same words, Loupiote puts it first among the results that match equally well. It never adds or hides a result, never puts one ahead of a better match, and what it learned stays on your computer. **Clear History** erases it, and turning the option off erases it too.

## Preferences

Open them from Extensions › Loupiote, with a right click on the magnifier in the top bar (its menu also opens this guide), or with `gnome-extensions prefs loupiote@gor3pig.github.io`.

### General

The shortcut that opens Loupiote; the magnifier in the top bar, and its icon (ten to choose from: the magnifier, the icon of Loupiote, a light bulb, sparks, an eye, a target, a lightning bolt, a compass, a flipped magnifier, or the magnifier with a plus); whether a result opens with a click or a double click; how many results each source shows; the terminal used by "Open in Terminal" (automatic by default); the sound of timers; the tip that shows the whole path of a shortened folder.

**Backup**: *Export Settings…* saves your settings to a small file, and *Import Settings…* restores them from one, for example on another computer. Your history and what Loupiote learned are never in the file. An import is all or nothing: a file that is not a Loupiote one, comes from another version or holds an invalid value changes nothing, and you are asked before anything is replaced.

<img src="../../screenshots/prefs-general.png" alt="The General page of the preferences" width="400">

### Appearance

The [theme](#themes-and-look); the opacity of the window, and an optional blur of what shows through, light, medium or strong (it may slow down a modest computer); whether the menu of actions is see-through too, with the same blur; the backdrop that dims the rest of the screen (none, light, standard); animations (they also follow GNOME's own setting).

<img src="../../screenshots/prefs-appearance.png" alt="The Appearance page: the twelve themes" width="400">
<img src="../../screenshots/prefs-blur.png" alt="The Transparency settings: opacity, blur and its strength" width="400">

### Search

Which sources are searched (applications, files, folders, text in files, calculator, system, emoji); the folders and types of files to leave out; whether the date and the size are shown on the right of a file's row (each can be turned off); the thumbnails; your aliases; whether searches are remembered, with the button to forget them; learning from your choices.

<img src="../../screenshots/prefs-search.png" alt="The Search page: file details and history" width="400">

## Themes and look

By default Loupiote looks like the rest of your desktop and follows GNOME's light or dark style and its accent colour. Twelve themes are also offered (Gruvbox, Dracula, Nord, Catppuccin, Tokyo Night, Solarized, One Dark…, light and dark variants), and the window can be see-through, with a blur that makes the text easier to read over a busy wallpaper. The menu of actions can follow. When GNOME's high-contrast mode is on, the window is opaque and not blurred, whatever the settings say.

<img src="../../screenshots/hero.png" alt="Loupiote in the dark style with a see-through, blurred window" width="400">
<img src="../../screenshots/themes.png" alt="Loupiote in the Gruvbox theme" width="400">

## Keyboard shortcuts

| Keys | What they do |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd> | open or close Loupiote (can be changed in the preferences) |
| <kbd>↑</kbd> <kbd>↓</kbd> · <kbd>Tab</kbd> | move in the results · jump to the next section |
| <kbd>Enter</kbd> | open, copy the answer, turn the setting… |
| <kbd>Ctrl</kbd>+<kbd>Enter</kbd> | show the file in its folder |
| <kbd>Alt</kbd>+<kbd>Enter</kbd> | the properties of the file |
| <kbd>Ctrl</kbd>+<kbd>K</kbd>, <kbd>→</kbd> at the end of the field, or a right click | the menu of the result |
| <kbd>Ctrl</kbd>+<kbd>C</kbd> | copy the file or folder, to paste it in Files |
| <kbd>Space</kbd> (after moving with the arrows) or <kbd>Ctrl</kbd>+<kbd>Y</kbd> | preview the file |
| <kbd>Ctrl</kbd>+<kbd>0</kbd> … <kbd>6</kbd> | everything, applications, files, folders, calculator, system, emoji |
| <kbd>↑</kbd> in the empty field | a previous search |
| <kbd>/</kbd> | a type of file: `/pdf`, `/images`… |
| <kbd>:</kbd> | emoji and symbols |
| <kbd>~/</kbd> or a path, then <kbd>Tab</kbd> | complete a path |
| <kbd>Esc</kbd> | clear the field, then close |

## Privacy

- Nothing leaves your computer: no network access, no telemetry, no account.
- What you type is reduced to plain words and given to the file index as a value, never as part of a query.
- What Loupiote remembers (the results you open, to rank them, your last searches, what it learned from your choices, your running timers) stays in `~/.local/share/loupiote/`, readable by you only, and can be erased from the preferences.
- Loupiote writes to the clipboard only when you ask.
- A file of settings you export is written only where you choose, and holds none of your history.

How each input is handled and tested is described in [the security notes](../../security.md).

## Questions and answers

### Loupiote does not appear after I installed it

GNOME on Wayland loads new extensions at login: log out and back in, then run `gnome-extensions enable loupiote@gor3pig.github.io`.

### My files are not found

Loupiote uses the file index of the desktop (LocalSearch). If a file is missing, check that the file search service is on in Settings › Search › Search Locations, and wait a little after creating a file: the index must see it first. A file in an excluded folder or of an excluded type is hidden on purpose.

### Why does a phrase give no answer?

Loupiote answers only when it understood the whole phrase, to avoid ever giving a wrong answer. Try a shorter form, such as `hours between 9am and 5pm`.

### Does Loupiote send anything over the Internet?

No. It has no network access of its own. A web address you choose is opened by your browser.

### How do I report a bug or suggest an idea?

Open an issue on [GitHub](https://github.com/Gor3pig/Loupiote/issues).

[Back to the contents](#contents)
