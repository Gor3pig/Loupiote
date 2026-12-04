# Testing

Loupiote is checked at several levels, from plain functions to a real GNOME Shell. Everything runs
on the developer's machine; nothing is sent anywhere.

| Command | What it runs | Time |
|---|---|---|
| `make check` | ESLint and the unit tests (plain `gjs`, no shell) | ~10 s |
| `make gate` | the quality gate while working: unit, random-data, mutation checks of the changed lines, translations, package, then the nine shell tests three at a time | ~7 min |
| `make gate-push` | before a push: every mutant of every file changed since the last push, shell tests one after the other | ~15 min |
| `make gate-full` | at the end of a set of features: every mutant (no cache), longer loops | ~45 min |
| `make test-gnome50` | the unit and shell tests on GNOME Shell 50, in a container | ~5 min |

## Tests in a real shell

`tests/shell/*.sh` start GNOME Shell headless, on a private D-Bus session, with private settings,
data and runtime folders, so the tests never touch the session they are started from. They drive
the launcher with real key presses and pointer clicks (through the shell's remote desktop
interface) and read its state through the shell's evaluation interface, which is only enabled in
these private shells. They bring their own applications and files: the results do not depend on
what the machine has installed, and the labels are read in French on any machine.

`sh tests/shell/capture.sh <file.png> [light|dark] [open] [query]` takes a screenshot of the
launcher in such a shell, with made-up files (`CAPTURE_INDEX=1`); `CAPTURE_CROP=1` keeps only the
window and a margin around it.

### Looking at the rendering

A screenshot is not always what the screen shows: the shell's background blur takes the screen's
scale to be 1 when it is painted for a screenshot or a screen cast, so on a scaled screen the
blur of such a capture samples the wrong place. The tests therefore read the frames the shell
really draws (`tests/shell/grab-frames.js`, from its `after-paint` signal), not screenshots:

- `CAPTURE_FRAMES=<folder>` saves the frames of the window opening and closing, animations slowed
  down (`CAPTURE_SLOW`, 40 by default), with the opacity of the window at each one in `frames.txt`;
  `CAPTURE_FRAMES_MENU=1` records the menu of actions opening instead, `CAPTURE_FRAMES_TYPE=1` the
  window growing as results come in.
- `CAPTURE_SCALE=<scale>` gives the test monitor a scale (2, 1.25...) with a larger
  `TEST_MONITOR`; `CAPTURE_BARS=1|edge` puts a test card (thin bars, or one sharp black and white
  edge) behind the window; `CAPTURE_TIMES=<file>` records when each frame of repeated openings was
  drawn.
- `fade.sh`: the pattern behind the window keeps showing through while it is faint (the blur fades
  in with it). `blurscale.sh`: the blur is as wide, in layout pixels, at scales 1, 1.25 and 2.
  `shadow.sh`: over white, a see-through window shows its colour at its opacity, so its shadow stays
  outside it. `clipped.sh`: the blur is the same whether the shell draws only what changed or the whole
  screen (around a context menu, under the highlighted row).

## Mutation checks

`tests/mutation/*.json` list small, deliberate breakages of the code. Each one must make a test
fail; one that does not ("survived") is a hole in the tests. They run in temporary copies of the
project, several at a time, and only after each test has passed once without any breakage. See
`tests/mutation/run.js` for the options.

A breakage judged by the unit tests only runs the test files that can see it: those that import
the changed file, directly or through other modules, and those that read files themselves. It
stops at the first failure. A test that neither reaches the file nor reads anything cannot notice
the change, so the verdict is the same as with the whole suite, only sooner. `make gate-full`
still judges every breakage with the whole suite (`--exhaustive`), as a check.

## Sentences

The calculations in the Calculator section read whole sentences, in French and in English.
`tests/data/phrases/` holds a corpus of such sentences, one file per calculation, each with the
answer it must give, and `_negatives.json` holds what must give no answer (file names, ordinary
searches, words that look like numerals). The unit tests put every one of them through the
calculator source and compare the answer with the expected one (numbers to 0.5 %).

`gjs -m tests/tools/measure-phrases.js <corpus> [<negatives>]` prints the share of sentences
understood for each calculation, and how many answers were wrong, without printing a sentence:
a corpus kept apart can be measured without being read.

## GNOME Shell 50

The development machine runs GNOME Shell 51. `make test-gnome50` (`tests/container/run.sh`)
builds a Fedora 44 image with GNOME Shell 50 (`tests/container/Containerfile`), runs the unit,
random-data and shell tests in it, and saves two screenshots in `dist/container/`. It needs
`podman`; the image is kept between runs (`podman rmi localhost/loupiote-gnome50-test` removes it).
