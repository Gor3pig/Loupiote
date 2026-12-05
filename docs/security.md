<!--
SPDX-FileCopyrightText: 2026 Loupiote contributors
SPDX-License-Identifier: GPL-2.0-or-later
-->

# Security and reliability

Loupiote runs **inside GNOME Shell**, with the full privileges of the desktop
session, and it reads text typed by the user and names written by other
programs. A mistake here can freeze or crash the whole desktop, so this page
states what the extension touches, where untrusted data comes from, and how each
source is handled. It also lists what is *not* covered yet.

## What Loupiote does

| Area | Behaviour |
|---|---|
| Network | None. Nothing is sent anywhere: no telemetry, no web search, no update check. |
| Reads | The installed applications (through GIO), the file index of the desktop search service (read-only queries: the names of files, and, when "Text in Files" is on, the passages of documents where the words typed are, as the index already holds them; nothing is read from the files themselves), its own settings (GSettings), GNOME's accent colour and light or dark style (to follow them in the GNOME theme) and its own history files. The entries of a folder whose path the user types ("~/Doc"), only that folder, only to list it. The installed terminals (their desktop entries) and the list of preferred ones (`xdg-terminals.list`). The time zones of the system (through Intl), for dates and times. The table of emoji and symbols that comes with Loupiote (`data/emoji.json`, from the Unicode CLDR annotations), read once, at the first search for emoji, and only if it is under 2 MB. The state of a quick setting (dark style, Do Not Disturb, night light, Wi-Fi, Bluetooth, airplane mode) only when a search is about it: the desktop settings, GNOME's settings daemon (`org.gnome.SettingsDaemon.Rfkill`) and NetworkManager, read-only, each call given up after 300 ms. |
| Writes | Its settings, and history files in the user's data directory (`loupiote/frecency.json`, `loupiote/queries.json`, `loupiote/timers.json` while timers run and, only when the user turns on learning from choices, `loupiote/choices.json`), created readable by the user only. A quick setting, only when the user presses Enter on its row: the same switch GNOME's own quick settings turn (the desktop setting, `AirplaneMode` or `BluetoothAirplaneMode` of the settings daemon, `WirelessEnabled` of NetworkManager), turned the other way from what the row showed. |
| Runs | Applications the user chooses, through GIO, and the actions such an application declares itself in its desktop file. Files and folders the user chooses, through the default handler for their address. "Open With" hands the file to GNOME's own application chooser (the desktop portal, `org.freedesktop.portal.OpenURI`, asked to let the user choose): the user picks the application there, and Loupiote never lists or starts it itself. A terminal when the user chooses to open one in a folder: the one chosen in the preferences, or by default the one the system prefers, else GNOME's own; started from its desktop entry's command, with the folder as one argument (`X-TerminalArgDir`), never through a shell. A web address the user typed (http or https only, with a host), handed to the default browser with Enter: Loupiote itself connects to nothing. Nothing else is ever executed. |
| Clipboard | Written to only when the user asks: Enter on a calculation, a date or a time (the answer), Enter on an emoji or a symbol (the character), "Copy Path" or "Copy Name" (the path or name of a local file), Ctrl+C or "Copy File" / "Copy Folder" (the address of a local file or folder, in the form Files pastes). Never read. |
| Other processes | None started by the extension on its own. GNOME's file previewer is started by the session bus when the user asks for a preview; a terminal when the user asks for one. |

The history file records which applications and files were opened, with
dates. It is capped in size (a few hundred entries, ten dates each), a file over
1 MB is not read at all, it can be cleared from the preferences, and it is never read by
anything but Loupiote.

The searches file (`queries.json`) records the text of the last 20 searches that led to a result
being opened, so the up arrow can bring one back. A search that led nowhere is never written. It
is on by default, can be switched off in the preferences (which erases it at once) or cleared
there, is capped at 1 MB like the other file, and what is read from it goes through the same
cleaning as a result name (no control or bidirectional characters, at most 256 characters, no
duplicates).

The timers file (`timers.json`) holds the timers that are running: a name of at most 40 characters (cleaned
like a result name), a length from 1 second to 24 hours, and when it ends, ten at most. It is written when a
timer starts, is cancelled or rings, so that none is lost when the session is locked or closed, and a timer is
said once, then gone. It is created readable by the user only, capped at 1 MB like the others, and a file
that does not hold exactly what Loupiote writes (wrong types, a length that does not match its end, more than
ten) gives no timers. Ringing is a notification of the shell: Loupiote plays no sound and opens nothing.

The choices file (`choices.json`) exists only while "Learn From My Choices" is on, which it is not by
default. For a search of at most 32 characters, it records which result was chosen and how many times
(at most 5 results per search, 200 searches, forgotten after 90 days), so that a result chosen twice
for the same search is put first among the results that match equally well. It never adds or hides a
result, never puts one ahead of a better match, and never applies to an action that ends the session.
Turning the option off, or clearing the history, erases it at once, and with the option off nothing
is read from it or written to it. It is created readable by the user only, capped at 1 MB like the
others, and anything malformed in it gives an empty memory.

## Where untrusted data comes from

1. **What the user types.** Not trusted: it can contain anything, including
   characters that mean something to a query language, or that look like a
   calculation.
2. **The file index.** File names and paths are chosen by whoever created the
   files (a downloaded archive, another user of the machine).
3. **The history files.** Another program running as the same user could edit it,
   and it can be corrupted by a crash or a full disk.
4. **Application entries** (`.desktop` files). Names and keywords are written by
   package authors and may be odd or malformed.
5. **A settings file to import.** It can come from anywhere. It is read only up to
   64 kB, and accepted only whole: the format and version must be ours, every key must
   be one that travels, and every value must be within the bounds of the schema
   (a test compares them with the schema file). One bad value refuses the whole file.
   The history and what was learned are never exported, nor the count of welcome lines shown.

## How each source is handled

* **The typed text never becomes query text.** For the file search it is reduced
  to plain words made of letters and digits, each ending with a star, and passed
  to the index as a *bound parameter* of a prepared statement. The SPARQL text is
  a constant. Operators, quotes and parentheses are dropped before the query
  exists. Random-data tests check this property on thousands of hostile inputs.
* **Results are bounded.** The number of rows asked from the index, the number of
  results kept, the number of words in a query and the size of the history are all
  capped.
* **Hidden files and excluded folders and types are never shown**, whatever the
  index returns.
* **Names are displayed as text, never as markup, and cleaned first.** The highlighted part of
  a result is built from separate labels, not from an escaped markup string. Every text a
  provider returns goes through one cleaning step before it is matched or shown: control
  characters and line breaks are removed, and so are the bidirectional override and isolate
  characters that can make a file name read as a harmless one; a very long name is cut. A result
  left with no title is dropped.
* **A broken history is ignored** (both files). Unreadable, corrupt or hostile content (wrong
  types, non-finite numbers, too many entries) gives an empty history, with a
  warning in the log, and never an exception.
* **Only existing local files are opened.** An address must be `file:///` and a path (no host, no
  other scheme, no query), and the file or folder must still exist, or nothing is launched and the
  failure is logged. The search field takes at most 256 characters.
* **The menu of actions is checked like any other data.** What a source offers as actions is
  cleaned (texts like result names, at most 24 actions, no duplicate id, copied text capped) before
  it is shown. An action is only ever run by the source that offered it, which refuses any
  identifier it did not offer: an application action must be one the application declares, and
  for "Open With" the file must still exist and be local; it is passed to the desktop portal as an
  open handle on that file, never as a text the portal would have to trust. Nothing typed by the user is part of an action.
* **The calculator reads text, it never runs it.** A calculation or conversion typed in the field
  is read by a small parser of our own (`src/core/calc.js`), not by `eval` or `Function`. It
  accepts digits, a few operators, brackets, a short list of named functions and unit names, and
  nothing else: any other character, an unknown word or an incomplete expression gives no result
  at all. Its work is bounded: a text of at most 200 characters and 100 pieces, brackets and signs
  nested at most 16 deep, and no loop of any kind, so no input can make it run long. A result that
  is not a finite number (division by zero, overflow) is dropped. It uses no network: there are
  no currencies. Questions in plain words (hours, dates, money, trips, numbers, electricity, the
  Moon) go through the same kind of reader (`src/core/natural.js` and the modules it calls): a
  tokenizer and fixed tables of words, no `eval`, no loop on the input, a text of at most 80
  characters, and a sentence that is not understood from its first to its last word gives
  nothing. Nothing is written to disk by it, except that a search that looks like a body-mass
  index (a health word and a digit) is never kept in the history of searches.
* **The System source asks, it does not do.** It lists the actions the shell itself offers (lock,
  power off, restart, log out, suspend, switch user, screenshot) and the Settings panels, and
  nothing else: only the shell's own eight identifiers are ever passed back to it, and the shell
  re-checks that an action is available and confirms the drastic ones with its own dialog. Actions
  that end the session are never the top hit and are never selected for the user: Enter does
  nothing until an arrow key has chosen them. They run only once the launcher is gone, whether
  chosen with Enter or with Open in the menu of actions, so the shell's own dialog never has to
  share the keyboard with it. A panel is opened only if it is one of the installed
  desktop files named `gnome-*-panel.desktop`. Loupiote reads no setting.
* **Show in Folder hands over only a local file that still exists**, to the desktop's standard
  file manager interface (`org.freedesktop.FileManager1`, which shows it selected); when none
  answers, the file's folder is opened instead, under the same checks.
* **A terminal is started from a list of arguments, never a command line.** "Open a Terminal Here"
  is offered only when Ptyxis, Console or GNOME Terminal is found, by its absolute path, in the
  shell's search path. The folder (the folder chosen, or the one holding the file chosen) must be
  local and still exist; it is passed as one argument (`--working-directory=<folder>`) through
  GNOME Shell's own launcher, so no shell ever reads its name, whatever characters it holds.
* **A file is copied as an address.** Ctrl+C (and "Copy File" / "Copy Folder") puts the address of
  a local file or folder that still exists on the clipboard, in the form Files pastes
  (`x-special/gnome-copied-files`); nothing of its content is read. With text selected in the
  search field, Ctrl+C copies that text instead, as any text field does.
* **Folders come from the same index, by the same rules.** They are found by a second read-only
  query, with the user's words bound as a value like any search, and the same exclusions (hidden
  folders, excluded folders) as files.
* **The preview shows only a local file that still exists**, through GNOME's own previewer (the
  one the Files application uses), asked over the session bus with the file's address and nothing
  else. While it is shown, Loupiote is hidden, lets go of the keyboard and gives it to the preview window; it
  comes back when the previewer says the preview was closed, or after five seconds if no preview
  window ever appeared. A preview already on screen is recognised as such (its state is read, not
  only waited for), so the launcher never comes back over it. Without the previewer installed, no preview is offered.
* **A type of file is picked from a fixed list.** In "/pdf facture" only the words reach the
  index, as the bound full-text terms they always were; the type is one of eight known ones, and is
  applied by comparing each file's MIME type (or, when the index does not know it, its extension)
  with that list. A test checks that every extension listed for a type is accepted through the
  MIME type the system gives it as well. Anything else after "/" is searched as plain text.
* **No dynamic code.** No `eval`, no `Function`, no shell command built from
  text. Applications and files are opened with GIO using the entry or address
  that came from the index, not from the typed text.
* **Failures stay contained.** Every provider runs behind an error barrier and a
  timeout, with its own cancellation. A provider that fails or hangs produces a
  log line and no results; it cannot block the launcher or the shell. Cursors
  of the index connection are always closed before the connection is, and
  shutting the provider down waits for the searches still running (closing a
  connection under an open cursor aborts the whole process).
* **Times and phrases reach the index as checked values.** A time typed is turned into two
  dates built only from whole numbers the program computed; the words of a phrase are bound
  values like any other word. Exclusions are applied by Loupiote on the names it received.
* **The state of the index is read, never changed.** The indexer is asked how far it is
  (read only, with a time limit, and kept for three seconds); it is never started, stopped
  or configured.
* **The last search is kept in memory only**, for two minutes, and dropped when the session
  locks or the option is turned off.
* **Clean-up is ordered and complete.** Everything the extension creates (signals,
  timers, keybinding, actors, the keyboard grab) is registered and released when
  it is disabled, including while the launcher is open. Nothing is created when
  the module is loaded.
* **The launcher cannot trap the keyboard.** It closes when the screen locks,
  when the session mode changes, when the keyboard focus goes elsewhere, and on
  Super or Alt+Tab. The shortcut that opened it closes it again.

## How this is checked

Every change must pass `make gate` (see `tests/gate.sh`):

* linting, including rules that keep the pure core free of shell and UI imports, and a test that
  no source file holds an invisible bidirectional or zero-width character ("Trojan Source");
* unit tests, and **random-data tests** with fixed, replayable seeds;
* **mutation checks**: the code is broken on purpose, one small change at a time,
  and the tests must fail each time. A mutant that survives is a hole in the tests;
* tests inside a real GNOME Shell started headless, with a private session bus,
  private settings and a private data directory, so they cannot touch the
  developer's own session: enabling and disabling in a loop, opening and closing
  with the shortcut, search, files, the missing-index case, screen lock;
* an **endurance test**: thousands of random actions, then checks that the shell
  is alive, the log is clean, every opening was closed, the keyboard is free and
  memory did not run away;
* a check of the built package: expected files present, nothing extra, no
  private detail of the build machine, schema compiles strictly.

The gate runs the same checks at three depths, which differ only in how many mutants run and
how the shell tests are scheduled:

* `make gate`, while working: the mutants of the changed lines (and a few lines around them),
  the mutants new in their specification, and a random tenth of the others, drawn again each
  run (the seed is printed so a run can be replayed); the shell tests three at a time;
* `make gate-push`, before a push: every mutant of every file changed since the last push, the
  shell tests one after the other so their timings are measured alone;
* `make gate-full`, at the end of a set of features: every mutant, longer loops.

Mutants run in temporary copies of the project, several at a time, so the working copy is never
modified, even by an interrupted run. Before judging any mutant, each test runs once without
one: a test that fails on its own would otherwise count every mutant as noticed. A mutant of a
shell test runs only the part of the test that covers it (`FILES_PARTS`); the whole test runs in
the gate. A mutant already noticed is not run again while nothing changed: not a file of the
sources or the tests, not the mutant or its test, not the versions of GNOME Shell and GJS (any
change to any of them runs it again). A survivor is never kept, and `make gate-full` ignores this
cache.

## Not covered yet

* No test with a screen reader yet.
* Who owns a file, and whether the user may read it, is not checked: opening is left to the
  system, as in any file manager.

## Reporting a problem

Open an issue on the project's repository for a bug. For a vulnerability, please use the
repository's private vulnerability reporting (Security tab, "Report a vulnerability") instead of a
public issue.
