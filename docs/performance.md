# Performance

Loupiote must feel instantaneous and must never block GNOME Shell.

## Rules

- No synchronous input/output on the main loop: files and the history are read
  and written asynchronously; the file index connection is opened asynchronously
  and only when the first file search needs it.
- Every search is cancelled when the next key is typed.
- Every source has a time limit; a source that exceeds it is ignored.
- The application index lives in memory, with texts folded once, and is rebuilt
  only when the shell reports that applications were installed or removed.
- Result updates are coalesced to one per frame; the number of results is capped
  and the list scrolls beyond half of the monitor's height.
- An update of the list keeps the rows that still show the same result, and
  only draws again their highlighted letters.
- The last answers of the file index (60 searches, five minutes, in memory only)
  are shown at once when the same text is typed again; the index is asked again
  all the same and its new answer takes their place. They are forgotten when a
  setting changes and when the session locks.

## Budgets and what was measured

All numbers below were measured **in a virtual machine**, so they show orders of
magnitude, not what a physical machine will do. They are not a promise.

| What | Budget | Measured |
|---|---|---|
| Shortcut to window shown (the handler's own work, not the compositor frame) | 50 ms | 4 to 8 ms |
| Keystroke to the first results (applications) | 16 ms of work | median 7 to 10 ms, worst 18 to 38 ms across runs |
| Keystroke to complete results with files, 50 ms debounce included | target 150 ms, ceiling 400 ms | 68 ms worst, against a small stand-in index |
| One file query against a real index of about 2 400 entries | | 63 to 153 ms |
| Keystroke to the files and folders of a typed word, real index of about 1 700 entries (since 1.3.5) | target 150 ms, ceiling 400 ms | median 78 ms, worst 94 ms (1.3.4: median 152 to 170 ms) |
| The same word typed again within five minutes: its files shown with the first results | the same frame as the applications | median 13 ms, 95th percentile 19 ms, in the same frame 178 times out of 180 (1.8.1: median 113 ms, never in the same frame) |
| Rows built per keystroke (a row that shows the same is kept) | | 5.3 (1.8.1: 14.2) |
| Keystroke to the passages found in the content, same index (since 1.3.5) | ceiling 400 ms | median 138 ms (1.3.4: about 200 ms) |
| Reading a sentence for the calculations in plain words (1.4.1), per keystroke | 1 ms | under 0.5 ms |
| Scoring 300 results with the learned choices on, per keystroke (1.5.0) | the same as off, within 0.5 ms | 0.5 to 0.6 ms, on or off |
| Reading the text of a timer (1.5.0), per keystroke | well under the 0.5 ms of the sentences | about 1 µs (a keyword is looked for first) |
| Memory over 150 open/close cycles | no growth once warm | flat after about 110 cycles |

Reading of the file numbers: the index answers its queries one after the other.
Up to 1.3.4, Files, Folders and the content each sent their own query at every
key and waited for each other: about 150 ms with a real index. Since 1.3.5 Files
and Folders share a single query and the content is asked once the names are
found, which brings the files and folders of a typed word to about 80 ms. These
figures come from the real Loupiote in a headless test shell, served a copy of a
real index by TinySPARQL, a word typed one letter every 120 ms; a physical
machine will differ.

Memory: GNOME Shell itself grows by a few hundred kB per enable/disable cycle
even with an empty extension, and its resident memory is noisy. The tests
therefore compare Loupiote with an empty control extension, over the second half
of the run. The enable/disable test only detects leaks of about 1 MB per cycle
or more; the open/close test is much more sensitive, because its curve is flat.

## How to measure

Enable `debug-timings` (preferences, Advanced) or:

```sh
gsettings set org.gnome.shell.extensions.loupiote debug-timings true
journalctl --user -f -o cat | grep Loupiote
```

Messages such as `perf open: 5.02 ms`, `perf query to results: 7.7 ms` and
`perf query to final results: 68 ms` are then written. Nothing is logged when
the setting is off.

The automated checks are `make shell-test` (enable/disable cycles),
`make shell-test-ui` (open/close cycles and opening time),
`make shell-test-search` and `make shell-test-files` (time from keystroke to
results). `gnome-shell --profile=<file>` gives a trace for anything suspicious.

## Transparency and blur

The opacity of the background costs nothing measurable: the same window is drawn
with its background let through. The blur is the shell's own (the one of the lock
screen), in three strengths (light, medium, strong: a radius of 15, 30 and 40
pixels); it is off by default, and only used while the window is open and not
fully opaque. Measured in a headless shell with software rendering (llvmpipe, a
virtual machine with 6 cores), the whole screen redrawn continuously, the window
open at 75 %, time to draw one frame:

| Screen | No blur | Light | Medium | Strong |
|---|---|---|---|---|
| 1920 × 1080 | 8.2 ms | 10.9 ms | 12.3 ms | 13.2 ms |
| 2560 × 1440 | 11.3 ms | 14.2 ms | 15.4 to 17.2 ms | 16.6 ms |

The measures vary by a millisecond or two from one run to the next. The strong
blur was first set to 50 pixels: 17.8 ms on the larger screen, past the 16.7 ms of
a frame at 60 Hz, hence 40. The launcher only redraws when something changes
(typing, the list growing), so these are upper bounds; still, on a computer
without a graphics card and a large screen any blur reaches the time of a frame.
The preferences say so next to it.

Since 1.2.1 the blur ends at the rounded corners of the window and of its menu: it
is drawn into a picture of the window's size first, and only what lies inside the
rounded outline goes to the screen. On the development computer, with both the
window and its menu blurred, a frame took 13.1 to 13.6 ms against 13.4 ms before:
no difference that can be measured.

The blur's radius is counted in the pixels of the screen (the shell blurs in those), so it is as
wide on a scaled screen as on an unscaled one. That makes the blur cost more on a scaled screen,
as it should: the same blur spreads over four times the pixels at 200 %. Measured the same way as
above, on a 2560 x 1440 screen, the time of a frame at 70 % opacity:

| Scale | No blur | Light | Medium | Strong |
|---|---|---|---|---|
| 100 % | 16 ms (the frame rate's limit) | | | 15.6 ms |
| 200 % | 16 ms | 27 ms | 37 ms | 45 ms |

(before the radius followed the scale, at 200 %: 18 ms light, 28 ms strong). Only a computer
without a graphics card and with a scaled screen reaches those figures; the lock screen's blur
is scaled the same way. At 100 % nothing changed (1920 x 1080, strong: 29 ms for the first frame,
then 14 to 15 ms, as before).

The blur fades in and out with the window instead of showing at full strength on the first frame,
and the shadow of a see-through window is drawn by a small shader outside its outline (a Gaussian
in closed form: no picture to blur, no measurable cost).

While the window is open with the blur on, the shell draws the screen at every frame (60 times a
second on a 60 Hz screen), even when nothing moves: the blurred window is drawn whole before every
update, so that the blur never copies an old picture from a part of the screen the shell did not
draw again (that gave a square frame around the menu and traces on the rows). Measured in a
headless shell over 5 s with the window still: 299 frames with the blur, 0 without it, 0 with the
window closed. The cost is only paid with the blur on (it is off by default) and while the window
is open; closed, the blur is taken away and nothing is drawn for it. The shell gives no way to tell
a frame drawn for something else from one drawn for the blur alone, which would be needed to stop
there without bringing the frame back.

## Text in files

Since 1.3.0 a search of three letters or more also asks the index for the documents whose
content holds the words ("In Contents"). It is the slower search, so it waits 100 ms after the
last key (150 ms up to 1.3.4; the names of files wait 50 ms), starts once the names are found, and is given up after 400 ms; the files found by their
name are shown first and are never held up by it. A source that has nothing to do with a text
("3*3" for the content) is not run at all. Measured in the headless test shell with its stand-in
index: the worst time from a key to the complete results went from 114 ms to 170-200 ms, under the
budget of 400 ms. On a real index the time of the content query depends on how much text the
index holds (95 documents with text on the development machine: 20 to 70 ms a query).
