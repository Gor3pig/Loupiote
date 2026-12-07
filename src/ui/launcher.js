// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {ActionMenu, menuEntries} from '../core/action-menu.js';
import {DEFAULT_BLUR_STRENGTH, OPACITY_MAX, blurApplies, blurRadius, menuLook, normalizeOpacity, screenBlurRadius} from '../core/appearance.js';
import {categoryForDigit, digitOfKey} from '../core/categories.js';
import {isDoubleClick} from '../core/click.js';
import {helpItems, unchosenItems} from '../core/help-bar.js';
import {backdropClass, motionEnabled, panelWidth, verticalLayout} from '../core/layout.js';
import {WELCOME_OPENINGS, afterShown, welcomeLine} from '../core/welcome.js';
import {jumpSection, nextSelection} from '../core/merge.js';
import {HistoryCursor} from '../core/query-history.js';
import {parseTypeQuery, typeLabels, typePrefix} from '../core/type-filter.js';
import {explainFailure} from '../core/calc.js';
import {quoteTime, readFileSyntax, withoutTime} from '../core/file-syntax.js';
import {indexNotice} from '../core/index-state.js';
import {LastSearch} from '../core/last-search.js';
import {timeLabel} from '../core/time-label.js';
import {ghostSuffix} from '../core/typed-path.js';
import {gridMove} from '../core/emoji.js';
import * as compat from '../shell/compat.js';
import {setBackgroundBlur, setBackgroundOpacity} from '../shell/appearance.js';
import {ContextMenu, destroyClosedMenus} from '../shell/context-menu.js';
import {describeWindow} from './a11y.js';
import {CategoryChips} from './chips.js';
import {Confirmation} from './confirmation.js';
import {HelpBar} from './help-bar.js';
import {KeyboardHold} from './keyboard-hold.js';
import {PathTip} from './path-tip.js';
import {ResultsView} from './results-view.js';
import {SearchField} from './search-field.js';

const OPEN_MS = 120;
const CLOSE_MS = 90;
const SLIDE_PX = 8;
// How long "copied" stays on screen before the window closes.
const CONFIRMATION_MS = 600;

/**
 * Keys that mean "I am going elsewhere": the Super key (Activities) and Alt+Tab
 * (windows). While the launcher holds the keyboard the shell ignores them, so
 * the launcher closes instead of leaving the user facing a window that seems
 * to ignore the system.
 */
function isLeaveKey(event) {
    const symbol = event.get_key_symbol();
    if (symbol === Clutter.KEY_Super_L || symbol === Clutter.KEY_Super_R)
        return true;
    const alt = (event.get_state() & Clutter.ModifierType.MOD1_MASK) !== 0;
    return alt && (symbol === Clutter.KEY_Tab || symbol === Clutter.KEY_ISO_Left_Tab);
}

/**
 * The floating launcher window: a full-monitor overlay that holds the input
 * grab, with the panel centred near the top. Appearance lives entirely in
 * stylesheet.css (and its dark variant); this file only assigns style classes.
 *
 * Actors are built on first open and kept hidden afterwards, so reopening is
 * cheap. destroy() releases everything.
 */
export class Launcher {
    #log;
    #gettext;
    #onQuery;
    #onActivate;
    #onSecondary;
    #getBackdrop;
    #getAnimations;
    #getOpenClick;
    #getMenuThemed;
    #getOpacity;
    #getBlur;
    #getBlurStrength;
    #getMenuTransparent;
    #getPathTip;
    #getFilesOn;
    #getThumbnails;
    #readThumbnail;
    #getResume;
    #getIndexStatus;
    // The opacity and blur of this opening, for the menu of actions too.
    // blur: the radius of the blur behind, in pixels of the screen, 0 for none.
    #look = {opacity: OPACITY_MAX, blur: 0};
    // The last left click on a row, {key, time}: with the double click, what the next click pairs with.
    #lastClick = null;
    #getQueries;
    #getCategories;
    #getActions;
    #onRunAction;
    #previewer;
    #getPreviewUri;
    #suspended = false;
    // The type of file the search is restricted to, shown as a label in the field ("/pdf"), or null.
    #typeChip = null;
    #chipPending = false;
    #idleIds = new Set();
    // The field's text before the last change, and whether the window is putting it back itself.
    #lastText = '';
    #restoring = false;
    #menu = new ActionMenu();
    #menuToken = 0;
    #menuItem = null;
    // GNOME's menu, while it is open (see #openMenu).
    #popup = null;
    // "Path copied" and the like, for a moment before the window closes.
    #confirmation = null;
    // The bar under the results: what Enter, Space and Ctrl+K do for the chosen result.
    #helpBar = null;
    #confirmTimer = 0;
    #onFilter;
    #categories = [];
    #filter = null;
    #chips = null;
    #emptyHint = null;
    // The welcome line of the first openings, and whether it is on screen.
    #welcome = null;
    #welcomeShown = false;
    #getWelcomeSeen;
    #setWelcomeSeen;
    // Under the results: the file index is still being built, or is not there.
    #indexNote = null;
    #noteToken = 0;
    // The search left by closing without choosing, for a moment, in memory only (see last-search.js).
    #lastSearch = new LastSearch();
    // A result was chosen: the search is over, nothing to bring back.
    #concluded = false;
    #history = new HistoryCursor();
    #recalling = false;
    #overlay = null;
    #panel = null;
    #desktopInterface = null;
    #field = null;
    #entry = null;
    #view = null;
    #tip = new PathTip();
    #hold;
    #isOpen = false;
    // Set by destroy(): a late call to open() then does nothing.
    #destroyed = false;
    #items = [];
    #merged = null;
    #selectedKey = null;
    #navigated = false;
    #settled = false;
    #queryAt = 0;
    #doneAt = 0;

    /**
     * @param {object} options
     * @param {object} options.log
     * @param {(text: string) => string} options.gettext
     * @param {(query: string) => void} options.onQuery - the text changed (also called with '' on open)
     * @param {(item: object) => void} options.onActivate - the user chose a result
     * @param {(item: object, id?: string | null) => void} options.onSecondary - the user asked for the other action (Ctrl+Enter), or for one by its id (Alt+Enter)
     * @param {() => string} options.getBackdrop - the dimming setting: 'none', 'light' or 'standard'
     * @param {() => boolean} options.getAnimations - the animations setting
     * @param {() => string} [options.getOpenClick] - 'single' (a click opens a result) or 'double' (a click chooses it)
     * @param {() => string[]} options.getQueries - the remembered searches, newest first
     * @param {() => Array<{id: string, name: string}>} options.getCategories - the sources a search can be restricted to
     * @param {(id: string | null) => void} options.onFilter - the search is restricted to a source (null: all)
     * @param {(item: object) => Promise<object[]>} options.getActions - the actions of a result, for its menu
     * @param {(item: object, action: object) => Promise<{ok: boolean, confirmation: string | null}>} options.onRunAction - runs an action
     * @param {{available: boolean, show: Function, cancel: Function}} [options.previewer] - GNOME's file previewer
     * @param {(item: object) => Promise<string | null>} [options.getPreviewUri] - the file to preview for a result, checked
     * @param {() => boolean} [options.getMenuThemed] - whether the menu of actions takes the theme's colours
     * @param {() => number} [options.getOpacity] - the background's opacity, in percent (60 to 100)
     * @param {() => boolean} [options.getBlur] - whether what shows through is blurred
     * @param {() => string} [options.getBlurStrength] - how strongly: 'light', 'medium' or 'strong'
     * @param {() => boolean} [options.getPathTip] - whether the whole path of a shortened folder shows in a tip
     * @param {() => Promise<{state: string, percent: number | null}>} [options.getIndexStatus] - the state of the file index, asked after the results are in
     * @param {() => boolean} [options.getResume] - whether the search left comes back when the window opens again
     * @param {() => boolean} [options.getThumbnails] - whether images and PDF files show their thumbnail
     * @param {(url: string, cancellable: Gio.Cancellable) => Promise<Gio.Icon | null>} [options.readThumbnail] - how a thumbnail is found
     * @param {() => boolean} [options.getFilesOn] - whether the files are a source (a time read in the text only means something then)
     * @param {() => number} [options.getWelcomeSeen] - how many openings showed the welcome line
     * @param {(count: number) => void} [options.setWelcomeSeen] - keeps that count
     * @param {() => boolean} [options.getMenuTransparent] - whether the menu of actions is as see-through
     */
    constructor({log, gettext, onQuery, onActivate, onSecondary, getBackdrop, getAnimations, getOpenClick = () => 'single', getQueries = () => [], getCategories = () => [], onFilter = () => {},
        getActions = async () => [], onRunAction = async () => ({ok: false, confirmation: null}),
        previewer = null, getPreviewUri = async () => null, getMenuThemed = () => false,
        getOpacity = () => OPACITY_MAX, getBlur = () => false,
        getBlurStrength = () => DEFAULT_BLUR_STRENGTH, getMenuTransparent = () => false, getPathTip = () => true, getFilesOn = () => true, getThumbnails = () => false, readThumbnail = undefined, getResume = () => false, getIndexStatus = () => Promise.resolve(null), getWelcomeSeen = () => WELCOME_OPENINGS, setWelcomeSeen = () => {}}) {
        this.#log = log;
        this.#hold = new KeyboardHold(log);
        this.#gettext = gettext;
        this.#onQuery = onQuery;
        this.#onActivate = onActivate;
        this.#onSecondary = onSecondary;
        this.#getBackdrop = getBackdrop;
        this.#getAnimations = getAnimations;
        this.#getOpenClick = getOpenClick;
        this.#getMenuThemed = getMenuThemed;
        this.#getOpacity = getOpacity;
        this.#getBlur = getBlur;
        this.#getBlurStrength = getBlurStrength;
        this.#getMenuTransparent = getMenuTransparent;
        this.#getPathTip = getPathTip;
        this.#getFilesOn = getFilesOn;
        this.#getThumbnails = getThumbnails;
        this.#readThumbnail = readThumbnail;
        this.#getResume = getResume;
        this.#getIndexStatus = getIndexStatus;
        this.#getWelcomeSeen = getWelcomeSeen;
        this.#setWelcomeSeen = setWelcomeSeen;
        this.#getQueries = getQueries;
        this.#getCategories = getCategories;
        this.#onFilter = onFilter;
        this.#getActions = getActions;
        this.#onRunAction = onRunAction;
        this.#previewer = previewer;
        this.#getPreviewUri = getPreviewUri;
    }

    // Read at every use, so a change in the preferences applies at once.
    #motion() {
        const preference = this.#log.guard('reading the animations setting', () => this.#getAnimations(), true);
        return motionEnabled(compat.useMotion(), preference);
    }

    get isOpen() {
        return this.#isOpen;
    }

    toggle() {
        if (this.#isOpen)
            this.close();
        else
            this.open();
    }

    open() {
        if (this.#destroyed || this.#isOpen || compat.isScreenLocked())
            return;
        // Opened again while a preview is shown: a fresh start, and no coming back from that preview.
        this.#endSuspension();

        this.#concluded = false;
        this.#ensureBuilt();
        this.#place();
        this.#applyBackdrop();
        this.#applyLook();
        this.#items = [];
        this.#merged = null;
        this.#selectedKey = null;
        this.#navigated = false;
        this.#lastClick = null;
        this.#history.reset();
        this.#setTypeChip(null);
        this.#noteToken++;
        this.#indexNote.hide();
        this.#entry.set_text('');
        this.#showDate('');
        this.#showHint();
        this.#showWelcome();
        this.#resetMenu();
        this.#hideMenu();
        // Every opening starts on "All", like the empty field.
        this.#filter = null;
        this.#log.guard('resetting the category', () => this.#onFilter(null));
        this.#buildChips();
        this.#overlay.remove_all_transitions();
        this.#panel.remove_all_transitions();
        this.#view.resetHeight();
        // What the first search puts in the list while opening appears with the window.
        this.#settled = false;
        this.#overlay.show();

        if (!this.#hold.take(this.#overlay)) {
            this.#overlay.hide();
            return;
        }
        this.#isOpen = true;
        this.#entry.grab_key_focus();
        // If the keyboard goes anywhere else (the overview taking it, a dialog, a
        // widget that disappears), nothing typed would reach the launcher any more
        // and it could not even be closed with Escape: it closes instead.
        this.#hold.watchFocus(() => this.#checkFocus());
        this.#log.debug('opened');
        // The clock of the "query to results" timings starts now, not at the last typed key.
        this.#queryAt = GLib.get_monotonic_time();
        this.#doneAt = this.#queryAt;
        this.#log.guard('searching the recent items', () => this.#onQuery(''));
        this.#settled = true;
        this.#resumeLastSearch();

        if (this.#motion()) {
            this.#overlay.opacity = 0;
            this.#panel.translation_y = -SLIDE_PX;
            this.#overlay.ease({
                opacity: 255,
                duration: OPEN_MS,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            });
            this.#panel.ease({
                translation_y: 0,
                duration: OPEN_MS,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            });
        } else {
            this.#overlay.opacity = 255;
            this.#panel.translation_y = 0;
        }
    }

    // The background's opacity and blur, read at each opening (the preferences may have changed).
    // With high contrast on, nothing is let through: the window is opaque and not blurred, as the
    // shell's own high contrast theme is.
    #applyLook() {
        const contrast = this.#log.guard('reading the high contrast setting', () => compat.highContrast(), false);
        const opacity = contrast
            ? OPACITY_MAX
            : normalizeOpacity(this.#log.guard('reading the opacity', () => this.#getOpacity(), OPACITY_MAX));
        let blur = blurApplies(this.#log.guard('reading the blur', () => this.#getBlur(), false), opacity)
            ? blurRadius(this.#log.guard('reading the strength of the blur', () => this.#getBlurStrength(), DEFAULT_BLUR_STRENGTH))
            : 0;
        // The radius is laid out in logical pixels, the shell blurs in those of the screen.
        const monitor = compat.activeMonitor();
        const scale = monitor ? this.#log.guard('reading the scale of the monitor', () => compat.monitorScale(monitor), 1) : 1;
        blur = screenBlurRadius(blur, scale);
        this.#look = {opacity, blur};
        this.#log.guard('drawing the background', () => {
            setBackgroundOpacity(this.#panel, opacity);
            setBackgroundBlur(this.#panel, blur);
        });
    }

    /**
     * The sources changed (switched on or off in the preferences): while open, the window takes
     * their categories anew and searches again for what the field holds.
     */
    sourcesChanged() {
        if (!this.#isOpen || !this.#chips)
            return;
        this.#buildChips();
        this.#searchAgain();
    }

    close() {
        if (!this.#isOpen)
            return;
        // Whatever fails on the way, the keyboard and the pointer are always given back.
        this.#log.guard('remembering the last search', () => this.#rememberLastSearch());
        this.#isOpen = false;
        this.#noteToken++;
        this.#indexNote?.hide();
        this.#log.guard('closing the menu', () => this.#resetMenu());
        this.#hold.release();
        this.#view.clear();
        this.#view.forgetThumbnails();
        this.#view.resetHeight();
        this.#log.debug('closed');

        const overlay = this.#overlay;
        const panel = this.#panel;
        // The blur costs while it is drawn: it goes with the window.
        const hide = () => {
            overlay.hide();
            this.#log.guard('removing the blur', () => setBackgroundBlur(panel, 0));
        };
        if (this.#motion()) {
            overlay.ease({
                opacity: 0,
                duration: CLOSE_MS,
                mode: Clutter.AnimationMode.EASE_IN_QUAD,
                onComplete: () => {
                    if (!this.#isOpen && this.#overlay === overlay)
                        hide();
                },
            });
        } else {
            hide();
        }
    }

    /**
     * Shows what the search found. The selection follows the best result until
     * the user moves it, then stays on the same item as results come in.
     *
     * @param {ReturnType<import('../core/merge.js').mergeResults>} merged
     * @param {{done: boolean}} [state] - done when every provider has answered
     */
    showResults(merged, state = {done: false}) {
        if (!this.#view || !this.#isOpen)
            return;
        this.#merged = merged;
        this.#items = merged.items;
        this.#selectedKey = nextSelection(this.#selectedKey, this.#items, this.#navigated);
        this.#view.update(merged, this.#selectedKey, this.#settled && this.#motion());
        if (this.#queryAt) {
            const ms = (GLib.get_monotonic_time() - this.#queryAt) / 1000;
            this.#log.debug(`perf query to results: ${ms.toFixed(2)} ms`);
            this.#queryAt = 0;
        }
        if (state.done && this.#doneAt) {
            const ms = (GLib.get_monotonic_time() - this.#doneAt) / 1000;
            this.#log.debug(`perf query to final results: ${ms.toFixed(2)} ms`);
        }
        this.#updateEmptyHint(state.done);
        this.#updateIndexNote(state.done);
        this.#updateHelpBar();
        const first = merged.topHit ?? merged.items[0];
        this.#log.debug(`results: ${merged.items.length} first=${first ? first.result.title : '-'} query=${this.#currentQuery()}`);
    }

    destroy() {
        this.#destroyed = true;
        for (const id of this.#idleIds)
            GLib.source_remove(id);
        this.#idleIds.clear();
        this.#endSuspension();
        this.#isOpen = false;
        this.#resetMenu();
        destroyClosedMenus();
        this.#hold.release();
        this.#view?.hideTip();
        this.#tip.destroy();
        if (this.#overlay) {
            this.#overlay.remove_all_transitions();
            this.#panel.remove_all_transitions();
            this.#overlay.destroy();
        }
        this.#overlay = null;
        this.#panel = null;
        this.#desktopInterface = null;
        this.#field = null;
        this.#noteToken++;
        this.#indexNote = null;
        this.#entry = null;
        this.#view?.forgetThumbnails();
        this.#view = null;
        this.#items = [];
    }

    // Where the selection is in the list (-1 when nothing is selected).
    #selectedIndex() {
        return this.#items.findIndex(item => item.key === this.#selectedKey);
    }

    #moveSelection(delta) {
        if (this.#items.length === 0)
            return;
        const current = this.#selectedIndex();
        const next = Math.min(this.#items.length - 1, Math.max(0, current + delta));
        // Noted first: what the help bar says of Space (it previews once an arrow chose) depends on it.
        this.#navigated = true;
        this.#choose(this.#items[next].key);
    }

    // In a grid (the emoji), the arrows move along it and by rows; false when the chosen result is
    // not in one.
    #moveInGrid(direction) {
        const key = gridMove(this.#items, this.#selectedKey, direction);
        if (key === null)
            return false;
        this.#navigated = true;
        this.#choose(key);
        return true;
    }

    #choose(key) {
        this.#selectedKey = key;
        this.#view.select(key);
        this.#updateHelpBar();
        this.#log.debug(`selected: ${key}`);
    }

    #jumpSection(direction) {
        if (!this.#merged)
            return;
        const key = jumpSection(this.#merged, this.#selectedKey, direction);
        if (key === null)
            return;
        this.#navigated = true;
        this.#choose(key);
    }

    // What the window says once a result whose activation is a copy (a calculation) has been run, or null.
    #confirmationOf(item) {
        const text = item?.result?.activationConfirmation;
        return typeof text === 'string' && text !== '' ? text : null;
    }

    // A left click on a row: it opens the result, or, set to open with a double click, it chooses
    // the row as the arrows do, and a second click on that row within GNOME's delay opens it.
    #clicked(item, time) {
        const mode = this.#log.guard('reading the click setting', () => this.#getOpenClick(), 'single');
        if (mode !== 'double') {
            this.#activate(item);
            return;
        }
        const click = {key: item.key, time};
        const delay = this.#log.guard('reading the double-click delay', () => compat.doubleClickTime(), 400);
        if (isDoubleClick(this.#lastClick, click, delay)) {
            this.#lastClick = null;
            this.#activate(item);
            return;
        }
        this.#lastClick = click;
        if (!this.#items.some(candidate => candidate.key === item.key))
            return;
        this.#navigated = true;
        this.#choose(item.key);
    }

    // Puts a completion in the field, the cursor at its end: the search follows the new text.
    #completeWith(text) {
        this.#field.completeWith(text);
    }

    #activate(item) {
        // A type of file to choose ("/pdf "): it goes into the field, the window stays.
        if (typeof item.result.completesTo === 'string') {
            this.#completeWith(item.result.completesTo);
            return;
        }
        this.#concluded = true;
        const confirmation = this.#confirmationOf(item);
        if (confirmation) {
            this.#log.guardAsync('activating a result', () => this.#activateConfirmed(item, confirmation));
            return;
        }
        // Some results (the system's) are run once the window is gone, so what they open is not
        // fighting the window for the keyboard grab.
        if (item.result.closeBeforeActivate === true)
            this.close();
        this.#log.debug(`activating ${item.key}${this.#isOpen ? '' : ' (window closed first)'}`);
        this.#log.guard('activating a result', () => this.#onActivate(item));
        this.close();
    }

    // Runs the result, then says so for a moment before the window closes. A failure is logged and
    // leaves the window as it is.
    async #activateConfirmed(item, text) {
        const token = ++this.#menuToken;
        const ok = await this.#log.guardAsync('activating a result', () => this.#onActivate(item), false);
        if (token !== this.#menuToken || !this.#isOpen)
            return;
        if (ok)
            this.#showConfirmation(text);
    }

    // Ctrl+Enter (Alt+Enter: the properties): the window closes once the action ran; a result without one (a calculation, a
    // type of file) leaves it as it is.
    async #activateSecondary(id = null) {
        const item = this.#items.find(candidate => candidate.key === this.#selectedKey);
        if (!item)
            return;
        const ran = await this.#log.guardAsync('running the secondary action', () => this.#onSecondary(item, id), false);
        if (ran === true && this.#isOpen && this.#selectedKey === item.key)
            this.close();
    }

    #activateSelected() {
        const item = this.#items.find(candidate => candidate.key === this.#selectedKey);
        if (item)
            this.#activate(item);
    }

    // The chips under the field: "All" and one per source; none when there is nothing to choose.
    #buildChips() {
        const list = this.#log.guard('reading the categories', () => this.#getCategories(), []);
        this.#categories = Array.isArray(list) ? list : [];
        this.#emptyHint.hide();
        const _ = this.#gettext;
        const chips = this.#categories.length === 0 ? [] : [{id: null, name: _('All')}, ...this.#categories];
        this.#chips.build(chips, id => this.#setFilter(id));
        this.#markChips();
        this.#updateFilterTexts();
    }

    #markChips() {
        this.#chips.mark(this.#filter);
    }

    // Ctrl+0 (all), Ctrl+1, Ctrl+2... (the sources in order). True when the key was one of them.
    #categoryShortcut(event) {
        const digit = digitOfKey({keyval: event.get_key_symbol(), keycode: event.get_key_code()});
        if (digit === null)
            return false;
        const id = categoryForDigit(digit, this.#categories);
        if (id === undefined)
            return false;
        this.#setFilter(id);
        return true;
    }

    #setFilter(id) {
        if (id === this.#filter || !this.#isOpen)
            return;
        // A type of file means Files: choosing another source (or All) takes the type away.
        if (this.#typeChip !== null) {
            this.#typeChip = null;
            this.#field?.setType(null);
        }
        this.#filter = id;
        this.#log.guard('restricting the search', () => this.#onFilter(id));
        this.#markChips();
        this.#updateFilterTexts();
        this.#emptyHint.hide();
        // The text stays; what is found for it changes.
        this.#queryAt = GLib.get_monotonic_time();
        this.#doneAt = this.#queryAt;
        this.#navigated = false;
        this.#searchAgain();
    }

    // What the field and the empty list say once a source is chosen.
    #updateFilterTexts() {
        const _ = this.#gettext;
        const name = this.#categories.find(category => category.id === this.#filter)?.name ?? '';
        const searching = {
            apps: _('Search applications'), files: _('Search files'),
            calc: _('Calculate or convert'), system: _('Search settings'), emoji: _('Search emojis'),
        };
        this.#entry.hint_text = this.#filter === null
            ? _('Search applications and files')
            : searching[this.#filter] ?? _('Search %s').format(name);
    }

    // Said under the chips once every source has answered with nothing: what to type, when a source
    // is chosen and the field is empty (files have no "recent" list), or that the search found
    // nothing, so it is clear it was made.
    #updateEmptyHint(done) {
        const _ = this.#gettext;
        const words = this.#entry.get_text();
        const empty = done && this.#items.length === 0;
        let text = null;
        if (empty && words.trim() !== '') {
            // A time in the search narrows the files down: say so, or a missing file looks as if it did not exist.
            const period = this.#getFilesOn() ? this.#periodOf(words) : null;
            const typeName = this.#typeChip === null ? null : typeLabels(this.#gettext)[this.#typeChip] ?? null;
            if (period)
                text = _('No results for “%s” in the period “%s”').format(period.words, period.label);
            else if (typeName)
                text = _('No results for “%s” in the type “%s”').format(words.trim(), typeName);
            else
                text = this.#calcFailure(words) ?? _('No results for “%s”').format(words.trim());
        } else if (empty && this.#filter !== null && words === '') {
            const waiting = {
                apps: _('Type to search your applications'), files: _('Type to search your files'),
                // Translators: examples to type; the unit names follow the language (10 km in miles).
                calc: _('Type a calculation or a conversion: 12*8, 10 km in miles'),
                system: _('Type a setting: wifi, brightness, sound'),
                emoji: _('Type a name: heart, smile, or “:heart”'),
                folders: _('Type to search your folders'),
            };
            text = waiting[this.#filter] ?? _('Type to search in this category');
        }
        if (text)
            this.#emptyHint.set_text(text);
        this.#emptyHint.visible = text !== null;
    }

    // A calculation that reads and has no answer says why ("5/0"), when the calculator is a source here.
    #calcFailure(words) {
        if (!this.#categories.some(category => category.id === 'calc') || (this.#filter !== null && this.#filter !== 'calc'))
            return null;
        const _ = this.#gettext;
        const why = explainFailure(words);
        if (why?.kind === 'zero')
            return _('Division by zero in “%s”').format(words.trim());
        if (why?.kind === 'currency')
            return _('Currencies are not converted');
        if (why?.kind === 'incompatible')
            return _('Cannot convert %s to %s').format(why.from, why.to);
        return null;
    }

    // The time a search of files says ("invoice last week"): what it is about and how the field's label names it, or null.
    #periodOf(text) {
        const time = readFileSyntax(text).time;
        const words = withoutTime(text);
        if (!time || !words)
            return null;
        return {words, label: timeLabel(time, this.#gettext, new Intl.DateTimeFormat().resolvedOptions().locale)};
    }

    // Under the results, once every source has answered a search of files: that the index of GNOME is
    // still being built (recent files may be missing), or that it is not there. Nothing when all is well,
    // or when the answer is not known. Asked after the results are shown, never before.
    #updateIndexNote(done) {
        const note = this.#indexNote;
        const token = ++this.#noteToken;
        const files = ['files', 'folders', 'content'];
        const searching = done && this.#entry.get_text().trim() !== '' && this.#getFilesOn() && (this.#filter === null || files.includes(this.#filter));
        if (!searching) {
            note.hide();
            return;
        }
        this.#log.guardAsync('reading the state of the index', async () => {
            const info = await this.#getIndexStatus();
            // Another search, or another state of the window, came since: that answer is stale.
            if (token !== this.#noteToken || !this.#isOpen || !this.#indexNote)
                return;
            const text = indexNotice(info, this.#gettext, new Intl.DateTimeFormat().resolvedOptions().locale);
            if (text)
                note.set_text(text);
            note.visible = text !== null;
        });
    }

    // ---- The type of file a search is restricted to ("/pdf facture") ----

    // Runs the search again for what the field holds, the clock of the timings starting now.
    #searchAgain() {
        this.#queryAt = GLib.get_monotonic_time();
        this.#doneAt = this.#queryAt;
        this.#log.guard('searching', () => this.#onQuery(this.#currentQuery()));
    }

    // Closing without having chosen anything: the search is kept for a moment, if the user wants that.
    #rememberLastSearch() {
        const wanted = this.#log.guard('reading the resume setting', () => this.#getResume(), false) === true;
        if (!wanted || this.#concluded || !this.#entry) {
            this.#lastSearch.forget();
            return;
        }
        this.#lastSearch.remember({text: this.#entry.get_text(), typeId: this.#typeChip}, GLib.get_monotonic_time() / 1000);
    }

    // Opening again soon after: the search left comes back, selected, so that typing replaces it.
    #resumeLastSearch() {
        const wanted = this.#log.guard('reading the resume setting', () => this.#getResume(), false) === true;
        const last = wanted ? this.#lastSearch.recall(GLib.get_monotonic_time() / 1000) : null;
        if (!last) {
            if (!wanted)
                this.#lastSearch.forget();
            return;
        }
        this.#log.debug('resuming the last search');
        this.#recalling = true;
        try {
            if (last.typeId !== null)
                this.#setTypeChip(last.typeId);
            this.#entry.set_text(last.text);
            this.#entry.clutter_text.set_selection(0, -1);
        } finally {
            this.#recalling = false;
        }
    }

    /** The session was locked, or the option turned off: nothing is brought back. */
    forgetLastSearch() {
        this.#lastSearch.forget();
    }

    // The time read in the text, if any, as a chip at the end of the field ("Last week ×"). Only when the
    // files are a source: for nothing else is a time looked for.
    #showDate(text) {
        if (!this.#field)
            return;
        const time = text !== '' && this.#getFilesOn() ? readFileSyntax(text).time : null;
        this.#field.setDate(time ? timeLabel(time, this.#gettext, new Intl.DateTimeFormat().resolvedOptions().locale) : null);
    }

    // The chip was clicked: the words of the time become words to search for, between quotes.
    #leaveTimeOut() {
        const text = this.#entry.get_text();
        const quoted = quoteTime(text);
        if (quoted === text)
            return;
        this.#entry.set_text(quoted);
        this.#entry.clutter_text.set_cursor_position(-1);
    }

    // What the search is: the words, after the type when there is one.
    #currentQuery() {
        const words = this.#entry.get_text();
        return this.#typeChip === null ? words : `${typePrefix(this.#typeChip, this.#gettext)}${words}`;
    }

    #setTypeChip(typeId) {
        this.#typeChip = typeId;
        if (!this.#field)
            return;
        this.#field.setType(typeId === null ? null : typeLabels(this.#gettext)[typeId] ?? typePrefix(typeId, this.#gettext).trim());
        // Files only (folders only for "/folders", when they are a source), while a type of file is
        // chosen: the category says so too.
        const folders = typeId === 'folders' && this.#categories.some(category => category.id === 'folders');
        const source = folders ? 'folders' : 'files';
        if (this.#categories.some(category => category.id === source) && this.#isOpen) {
            this.#filter = typeId === null ? null : source;
            this.#log.guard('restricting the search', () => this.#onFilter(this.#filter));
            this.#markChips();
            this.#updateFilterTexts();
        }
    }

    // ---- The preview of a file (GNOME's previewer) ----

    // Runs `callback` once the current change is over, unless the window is destroyed first.
    #idle(callback) {
        const id = GLib.idle_add(GLib.PRIORITY_HIGH_IDLE, () => {
            this.#idleIds.delete(id);
            if (this.#entry)
                this.#log.guard('finishing a change of the field', callback);
            return GLib.SOURCE_REMOVE;
        });
        this.#idleIds.add(id);
    }

    #selectedItem() {
        return this.#items.find(candidate => candidate.key === this.#selectedKey) ?? null;
    }

    #canPreview(item) {
        return Boolean(this.#previewer?.available && item?.result?.previewable === true);
    }

    // The window steps aside (the preview needs the keyboard), keeping the search, and comes back
    // as it was when the preview is closed.
    async #preview(item) {
        const uri = await this.#log.guardAsync('checking the file to preview', () => this.#getPreviewUri(item), null);
        // The window may have closed, or another result been chosen, while the file was checked.
        if (!uri || !this.#isOpen || this.#selectedKey !== item.key)
            return;
        this.#suspend();
        this.#previewer.show(uri, reason => this.#log.guard('coming back from the preview', () => this.#resume(reason)));
    }

    #suspend() {
        // Whatever fails on the way, the keyboard and the pointer are always given back.
        this.#log.guard('closing the menu', () => this.#resetMenu());
        this.#log.guard('hiding the menu', () => this.#hideMenu());
        this.#isOpen = false;
        this.#suspended = true;
        this.#view.hideTip();
        this.#hold.release();
        // The blur costs while it is drawn: it goes while the preview is on screen.
        this.#log.guard('removing the blur', () => setBackgroundBlur(this.#panel, 0));
        this.#overlay.remove_all_transitions();
        // Hidden while the preview is on screen: whenever the previewer's window comes (it may take
        // seconds to start), nothing of Loupiote can be over it.
        this.#overlay.hide();
        this.#log.debug('hidden for the preview');
    }

    #resume(reason) {
        if (!this.#suspended)
            return;
        this.#suspended = false;
        this.#log.debug(`back from the preview (${reason})`);
        if (this.#isOpen || !this.#overlay)
            return;
        if (compat.isScreenLocked()) {
            this.#overlay.hide();
            return;
        }
        this.#overlay.opacity = 255;
        this.#panel.translation_y = 0;
        this.#overlay.show();
        if (!this.#hold.take(this.#overlay)) {
            this.#overlay.hide();
            return;
        }
        this.#isOpen = true;
        // The blur, taken away during the preview, comes back with the window.
        this.#log.guard('drawing the background', () => setBackgroundBlur(this.#panel, this.#look.blur));
        this.#entry.grab_key_focus();
        this.#hold.watchFocus(() => this.#checkFocus());
        // The same search, the same file chosen.
        this.#view.select(this.#selectedKey);
    }

    // Forgets a preview in progress: the window will not come back by itself.
    #endSuspension() {
        if (!this.#suspended)
            return;
        this.#suspended = false;
        this.#previewer?.cancel();
        this.#overlay?.hide();
    }

    // ---- The menu of actions of a result (right click, Ctrl+K): GNOME's own menu ----

    // A right click on a row: that result is chosen, as with the arrows, and its menu opens where
    // the pointer is.
    async #openMenuOf(item) {
        if (!this.#isOpen || this.#confirmTimer || this.#menu.isOpen)
            return;
        if (!this.#items.some(candidate => candidate.key === item.key))
            return;
        const {x, y} = compat.pointerPosition();
        this.#navigated = true;
        this.#choose(item.key);
        await this.#openMenu({x, y});
    }

    // Opens the menu of the chosen result at `where`, else (from the keyboard) under the start of
    // its row's name, like the menu key in Files.
    async #openMenu(where = null) {
        const item = this.#items.find(candidate => candidate.key === this.#selectedKey);
        if (!item || !this.#isOpen || this.#confirmTimer || this.#menu.isOpen)
            return;
        const token = ++this.#menuToken;
        const actions = await this.#log.guardAsync('listing the actions', () => this.#getActions(item), []);
        // The window may have closed, or the user done something else, while the actions were listed.
        if (token !== this.#menuToken || !this.#isOpen || this.#menu.isOpen)
            return;
        // "Preview" is the window's own business, and only when there is a previewer.
        const usable = this.#canPreview(item) ? actions : actions.filter(action => action.id !== 'preview');
        const place = where ?? this.#view.menuPoint(item.key);
        if (usable.length === 0 || !place)
            return;
        this.#menuItem = item;
        this.#menu.open(item.result.title, usable);
        const popup = new ContextMenu({
            owner: this.#overlay,
            themed: this.#log.guard('reading the theme of the menu', () => this.#getMenuThemed(), false),
            look: menuLook(this.#log.guard('reading the look of the menu', () => this.#getMenuTransparent(), false), this.#look),
            title: item.result.title,
            subtitle: item.result.menuSubtitle ?? item.result.subtitle ?? '',
            entries: menuEntries(usable),
            onClosed: report => this.#log.guardAsync('running an action', () => this.#menuClosed(popup, report)),
        });
        this.#popup = popup;
        // From the keyboard the menu never covers the field: what is typed stays in sight.
        let floor = null;
        if (where === null) {
            const [, fieldY] = this.#entry.get_transformed_position();
            const [, fieldHeight] = this.#entry.get_transformed_size();
            floor = fieldY + fieldHeight;
        }
        popup.open(place, where === null, floor);
        this.#log.debug(`menu opened: ${item.key}`);
    }

    // The menu closed: an action chosen, a click outside it, a character typed, or simply left. The
    // keyboard comes back to the field.
    async #menuClosed(popup, {chosen, outside, typed}) {
        if (popup !== this.#popup)
            return;
        this.#popup = null;
        popup.destroy();
        if (!this.#isOpen)
            return;
        const focus = compat.keyFocusActor();
        if (!focus || !this.#overlay.contains(focus))
            this.#entry.grab_key_focus();
        if (chosen === null) {
            this.#resetMenu();
            this.#afterMenu(outside, typed);
            return;
        }
        this.#menu.select(chosen);
        await this.#runMenuAction();
    }

    // What the menu was closed for goes on: a click outside the window closes it, a right click on
    // another row opens that row's menu, a character typed goes into the search.
    #afterMenu(outside, typed) {
        if (outside) {
            const target = compat.actorAt(outside.x, outside.y);
            if (!target || !this.#panel.contains(target)) {
                this.#log.debug('menu left by a click outside the window');
                this.close();
                return;
            }
            const item = outside.button === Clutter.BUTTON_SECONDARY ? this.#view.itemAt(target) : null;
            if (item) {
                this.#log.debug('menu left for the menu of another row');
                this.#log.guardAsync('opening the actions menu', () => this.#openMenuOf(item));
                return;
            }
        }
        if (typed) {
            const text = this.#entry.clutter_text;
            text.insert_text(typed, text.get_cursor_position());
            this.#log.debug('menu left by typing');
            return;
        }
        this.#log.debug('menu left');
    }

    // Ctrl+C: the chosen result is copied when its source can copy it (a file, a folder); then it
    // is said, as for a copy from the menu.
    async #copyChosen() {
        const item = this.#selectedItem();
        if (!item || !this.#isOpen || this.#confirmTimer || this.#menu.isOpen)
            return;
        const token = ++this.#menuToken;
        const actions = await this.#log.guardAsync('listing the actions', () => this.#getActions(item), []);
        const action = actions.find(candidate => candidate.id === 'copy-file');
        if (!action || token !== this.#menuToken || !this.#isOpen)
            return;
        const outcome = await this.#log.guardAsync('copying the chosen file', () => this.#onRunAction(item, action), {ok: false, confirmation: null});
        if (token !== this.#menuToken || !this.#isOpen)
            return;
        if (outcome.ok && outcome.confirmation)
            this.#showConfirmation(outcome.confirmation);
    }

    async #runMenuAction() {
        const action = this.#menu.selected;
        const item = this.#menuItem;
        if (!action || !item)
            return;
        const token = ++this.#menuToken;
        const stale = () => token !== this.#menuToken || !this.#isOpen || !this.#menu.isOpen;
        this.#log.debug(`menu action: ${action.id}`);
        if (action.id === 'preview') {
            this.#resetMenu();
            await this.#preview(item);
            return;
        }
        // Opening a result that runs once the window is gone (the system's) goes the usual way.
        if (action.id === 'open' && item.result.closeBeforeActivate === true) {
            this.#resetMenu();
            this.#activate(item);
            return;
        }
        const outcome = await this.#log.guardAsync('running an action', () => this.#onRunAction(item, action), {ok: false, confirmation: null});
        if (stale())
            return;
        // A failed action (it is logged) leaves the window open, so the user can try another.
        if (!outcome.ok) {
            this.#resetMenu();
            return;
        }
        const own = action.id === 'open' ? this.#confirmationOf(item) : null;
        if (outcome.confirmation || own)
            this.#showConfirmation(outcome.confirmation ?? own);
        else
            this.close();
    }

    #showConfirmation(text) {
        this.#log.debug('confirmation shown');
        // The window is about to close: what is typed meanwhile must not change the search.
        this.#entry.clutter_text.editable = false;
        this.#presentMenuBox();
        this.#confirmation.say(text);
        this.#confirmTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, CONFIRMATION_MS, () => {
            this.#confirmTimer = 0;
            this.close();
            return GLib.SOURCE_REMOVE;
        });
    }

    // The confirmation ("Path copied") in place of the chips and the results.
    #presentMenuBox() {
        this.#chips.actor.hide();
        this.#helpBar.actor.hide();
        this.#emptyHint.hide();
        this.#noteToken++;
        this.#indexNote.hide();
        this.#view.actor.hide();
        this.#confirmation.actor.show();
    }

    #hideMenu() {
        this.#confirmation.actor.hide();
        this.#view.actor.show();
        this.#chips.actor.visible = this.#categories.length > 0;
        this.#updateHelpBar();
    }

    // Closes the menu, or the confirmation, and shows the results again.
    #closeMenu() {
        if (!this.#menu.isOpen && !this.#confirmTimer)
            return;
        this.#resetMenu();
        this.#hideMenu();
    }

    // Forgets the menu, wherever it was: pending answers become stale, the timer stops, GNOME's
    // menu goes away.
    #resetMenu() {
        this.#menuToken++;
        this.#menu.close();
        this.#menuItem = null;
        const popup = this.#popup;
        this.#popup = null;
        popup?.destroy();
        if (this.#confirmTimer) {
            GLib.source_remove(this.#confirmTimer);
            this.#confirmTimer = 0;
        }
        if (this.#entry)
            this.#entry.clutter_text.editable = true;
    }

    // The remembered searches, read at each use (the setting may have changed).
    #queries() {
        const list = this.#log.guard('reading the remembered searches', () => this.#getQueries(), []);
        return Array.isArray(list) ? list : [];
    }

    // Puts a remembered search in the field (selected, so typing replaces it) and searches for it.
    // null means there was nothing to bring back; '' means back to the empty field.
    #recall(text) {
        if (text === null)
            return;
        this.#recalling = true;
        try {
            // A search brought back is read from scratch: it carries its own type, if any.
            if (this.#typeChip !== null)
                this.#setTypeChip(null);
            this.#entry.set_text(text);
            this.#entry.clutter_text.set_selection(0, -1);
        } finally {
            this.#recalling = false;
        }
        this.#showHint();
    }

    // The welcome line of the first openings, under the field. Each opening that shows it counts.
    #showWelcome() {
        this.#welcomeShown = false;
        const seen = this.#log.guard('reading the welcome count', () => this.#getWelcomeSeen(), WELCOME_OPENINGS);
        const text = welcomeLine(seen, this.#gettext);
        this.#welcome.visible = text !== null;
        if (text === null)
            return;
        this.#welcome.set_text(text);
        this.#welcomeShown = true;
        this.#log.guard('keeping the welcome count', () => this.#setWelcomeSeen(afterShown(seen)));
    }

    // Takes the line away; typed by the user, it will not come back.
    #endWelcome(learned) {
        if (!this.#welcomeShown)
            return;
        this.#welcomeShown = false;
        this.#welcome.hide();
        if (learned)
            this.#log.guard('keeping the welcome count', () => this.#setWelcomeSeen(WELCOME_OPENINGS));
    }

    #showHint() {
        if (!this.#field)
            return;
        const where = this.#history.where(this.#queries());
        const _ = this.#gettext;
        this.#field.setHistoryHint(where ? _('Previous search %d of %d').format(where.position, where.total) : null);
    }

    // Says what the keys do for the chosen result; hidden when none is chosen, or while a
    // confirmation is shown.
    #updateHelpBar() {
        if (!this.#helpBar)
            return;
        const item = this.#selectedItem();
        // Nothing chosen on purpose (an action that ends the session): the bar says to use the arrows.
        const items = this.#confirmTimer ? [] : item ? helpItems(item, {
            canPreview: this.#canPreview(item),
            spacePreviews: this.#navigated,
            gettext: this.#gettext,
        }) : unchosenItems(this.#items, {gettext: this.#gettext});
        this.#helpBar.show(items);
        this.#updateGhost();
    }

    // In grey after the text, the rest of the chosen path ("~/Doc" + "uments/"), where the text ends.
    #updateGhost() {
        if (!this.#field)
            return;
        this.#field.showRest(ghostSuffix(this.#entry.get_text(), this.#selectedItem()?.result?.tabCompletesTo));
    }

    #checkFocus() {
        if (!this.#isOpen || !this.#overlay)
            return;
        const focus = compat.keyFocusActor();
        if (focus && this.#overlay.contains(focus))
            return;
        // The launcher's own menu holds the keyboard while it is open, and gives it back as it closes.
        if (this.#popup && (this.#popup.isOpen || this.#popup.owns(focus)))
            return;
        this.#log.debug('keyboard focus left the launcher');
        this.close();
    }

    #place() {
        const monitor = compat.activeMonitor();
        if (!monitor)
            return;
        const {top, resultsMax} = verticalLayout(monitor.height);
        this.#overlay.set_position(monitor.x, monitor.y);
        this.#overlay.set_size(monitor.width, monitor.height);
        this.#overlay.set_style(`padding-top: ${top}px;`);
        this.#view.setMaxHeight(resultsMax);
        // Larger text needs a wider window, or the category chips are cut short.
        const textScale = this.#log.guard('reading the text size', () => this.#interfaceSettings().get_double('text-scaling-factor'), 1);
        this.#panel?.set_width(panelWidth(monitor.width, textScale));
    }

    #interfaceSettings() {
        this.#desktopInterface ??= new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        return this.#desktopInterface;
    }

    // Read at every opening, so a change in the preferences applies at once.
    #applyBackdrop() {
        const level = this.#log.guard('reading the backdrop setting', () => this.#getBackdrop(), 'none');
        const extra = backdropClass(level);
        this.#overlay.set_style_class_name(extra ? `loupiote-overlay ${extra}` : 'loupiote-overlay');
    }

    #ensureBuilt() {
        if (this.#overlay)
            return;

        const _ = this.#gettext;
        const field = new SearchField(this.#gettext);
        const entry = field.entry;
        this.#field = field;
        field.onDateClear(() => this.#log.guard('leaving the time out', () => this.#leaveTimeOut()));

        const view = new ResultsView({
            gettext: this.#gettext,
            getThumbnails: () => this.#log.guard('reading the thumbnails setting', () => this.#getThumbnails(), false) === true,
            readThumbnail: this.#readThumbnail,
            onClick: (item, time) => this.#clicked(item, time),
            onContextMenu: item => this.#log.guardAsync('opening the actions menu', () => this.#openMenuOf(item)),
            onTip: tip => this.#log.guard('showing the path of a row', () => (tip && this.#getPathTip() ? this.#tip.show(tip.text, tip.point) : this.#tip.hide())),
        });

        const panel = new St.BoxLayout({
            style_class: 'loupiote-panel',
            orientation: Clutter.Orientation.VERTICAL,
            reactive: true,
        });
        const chips = new CategoryChips();
        const emptyHint = new St.Label({style_class: 'loupiote-empty-hint', visible: false});
        const welcome = new St.Label({style_class: 'loupiote-empty-hint', visible: false});
        const indexNote = new St.Label({style_class: 'loupiote-empty-hint loupiote-index-note', visible: false});
        const helpBar = new HelpBar();
        const confirmation = new Confirmation();
        panel.add_child(field.actor);
        panel.add_child(chips.actor);
        panel.add_child(emptyHint);
        panel.add_child(welcome);
        panel.add_child(view.actor);
        panel.add_child(indexNote);
        panel.add_child(helpBar.actor);
        panel.add_child(confirmation.actor);
        this.#chips = chips;
        this.#emptyHint = emptyHint;
        this.#welcome = welcome;
        this.#indexNote = indexNote;
        this.#helpBar = helpBar;
        this.#confirmation = confirmation;

        // A vertical box stacks its child from the top; x_align centres it.
        // (St.Bin ignores the alignment here, so it is not used.)
        panel.x_align = Clutter.ActorAlign.CENTER;
        const overlay = new St.BoxLayout({
            style_class: 'loupiote-overlay',
            orientation: Clutter.Orientation.VERTICAL,
            reactive: true,
            visible: false,
        });
        overlay.add_child(panel);
        describeWindow(overlay, _('Loupiote search'));

        const text = entry.clutter_text;
        text.connect('text-changed', () => {
            // Characters reach the field through the input method, not as key presses, so Space is
            // caught here: once a file was chosen with the arrows, a space just added shows the
            // preview instead (and is taken back); before that it is part of what is typed.
            const now = entry.get_text();
            const before = this.#lastText;
            this.#lastText = now;
            if (!this.#restoring && now === `${before} ` && this.#navigated && this.#canPreview(this.#selectedItem())) {
                const item = this.#selectedItem();
                // The space is taken back once this change is over: changing the text from inside
                // its own signal would come back as one more change, and a new search.
                this.#restoring = true;
                this.#idle(() => {
                    try {
                        if (entry.get_text() === now)
                            entry.set_text(before);
                    } finally {
                        this.#restoring = false;
                    }
                });
                this.#log.guardAsync('previewing', () => this.#preview(item));
                return;
            }
            if (this.#restoring)
                return;
            this.#showDate(now);
            // "/pdf " typed (or brought back from the history): the type becomes the label, and the
            // field keeps only the words. Done once this change is over, like the space above.
            if (this.#typeChip === null && !this.#chipPending && parseTypeQuery(now)?.type) {
                this.#chipPending = true;
                this.#idle(() => {
                    this.#chipPending = false;
                    // Read again: more may have been typed since.
                    const typed = this.#typeChip === null ? parseTypeQuery(entry.get_text()) : null;
                    if (typed?.type) {
                        this.#restoring = true;
                        try {
                            this.#setTypeChip(typed.type);
                            entry.set_text(typed.text);
                            this.#lastText = typed.text;
                        } finally {
                            this.#restoring = false;
                        }
                        this.#searchAgain();
                    }
                });
            }
            // Something typed: the welcome line has said what it had to.
            if (now !== '')
                this.#endWelcome(!this.#recalling);
            // What is typed changes the search: the menu of the old result goes away.
            this.#closeMenu();
            // Typing, or Escape, leaves the remembered searches; bringing one back does not.
            if (!this.#recalling) {
                this.#history.reset();
                this.#showHint();
            }
            this.#queryAt = GLib.get_monotonic_time();
            this.#doneAt = this.#queryAt;
            this.#navigated = false;
            this.#log.guard('searching', () => this.#onQuery(this.#currentQuery()));
        });
        text.connect('activate', () => {
            if (!this.#confirmTimer && !this.#menu.isOpen)
                this.#activateSelected();
            return Clutter.EVENT_STOP;
        });
        text.connect('key-press-event', (_actor, event) => {
            if (isLeaveKey(event)) {
                this.close();
                return Clutter.EVENT_PROPAGATE;
            }
            // While a confirmation is shown the window is about to close: keys do nothing.
            if (this.#confirmTimer)
                return Clutter.EVENT_STOP;
            const symbol = event.get_key_symbol();
            const control = (event.get_state() & Clutter.ModifierType.CONTROL_MASK) !== 0;
            if (control && (symbol === Clutter.KEY_k || symbol === Clutter.KEY_K)) {
                this.#log.guardAsync('opening the actions menu', () => this.#openMenu());
                return Clutter.EVENT_STOP;
            }
            // Ctrl+C copies the chosen file or folder, for Files to paste (as in Spotlight); with
            // text selected in the field it copies that text, as usual.
            if (control && (symbol === Clutter.KEY_c || symbol === Clutter.KEY_C) && !text.get_selection()) {
                this.#log.guardAsync('copying the chosen file', () => this.#copyChosen());
                return Clutter.EVENT_STOP;
            }
            // An action of the menu is running (a file being copied, an application listed): the
            // list behind it stays as it is.
            if (this.#menu.isOpen)
                return Clutter.EVENT_STOP;
            if (control && (symbol === Clutter.KEY_Return || symbol === Clutter.KEY_KP_Enter)) {
                this.#log.guardAsync('the secondary action (Ctrl+Enter)', () => this.#activateSecondary());
                return Clutter.EVENT_STOP;
            }
            // Alt+Enter: the properties of the chosen file, as in Files.
            const alt = (event.get_state() & Clutter.ModifierType.MOD1_MASK) !== 0;
            if (alt && !control && (symbol === Clutter.KEY_Return || symbol === Clutter.KEY_KP_Enter)) {
                this.#log.guardAsync('the properties (Alt+Enter)', () => this.#activateSecondary('properties'));
                return Clutter.EVENT_STOP;
            }
            if (control && this.#categoryShortcut(event))
                return Clutter.EVENT_STOP;
            // Ctrl+Y previews the chosen file (Space too: see the "insert-text" handler).
            if (control && (symbol === Clutter.KEY_y || symbol === Clutter.KEY_Y)) {
                const item = this.#selectedItem();
                if (this.#canPreview(item)) {
                    this.#log.guardAsync('previewing', () => this.#preview(item));
                    return Clutter.EVENT_STOP;
                }
            }
            switch (symbol) {
            case Clutter.KEY_Down:
                // While going through the remembered searches, the arrows keep going through them.
                if (this.#history.active)
                    this.#recall(this.#history.newer(this.#queries()));
                else if (!this.#moveInGrid('down'))
                    this.#moveSelection(1);
                return Clutter.EVENT_STOP;
            case Clutter.KEY_Up:
                if (!this.#history.active && this.#moveInGrid('up'))
                    return Clutter.EVENT_STOP;
                // In an empty field the up arrow brings a search back, unless the user went down the
                // list of recent items: then it goes back up it first.
                if (this.#history.active || (entry.get_text() === '' && this.#selectedIndex() <= 0))
                    this.#recall(this.#history.older(this.#queries()));
                else
                    this.#moveSelection(-1);
                return Clutter.EVENT_STOP;
            case Clutter.KEY_Tab:
                // On a type of file, Tab completes the field, like Enter; on a path typed, it
                // completes the path ("~/Doc" -> "~/Documents/") and Enter opens it.
                if (this.#selectedItem()?.result?.completesTo)
                    this.#activate(this.#selectedItem());
                else if (this.#selectedItem()?.result?.tabCompletesTo)
                    this.#completeWith(this.#selectedItem().result.tabCompletesTo);
                else
                    this.#jumpSection(1);
                return Clutter.EVENT_STOP;
            case Clutter.KEY_ISO_Left_Tab:
                this.#jumpSection(-1);
                return Clutter.EVENT_STOP;
            default:
                return Clutter.EVENT_PROPAGATE;
            }
        });

        // Backspace and the right arrow go to the input method before the field sees them as keys:
        // they are caught on their way down instead. At the very start of the field Backspace takes
        // the type of file away.
        overlay.connect('captured-event', (_actor, event) => {
            if (event.type() !== Clutter.EventType.KEY_PRESS)
                return Clutter.EVENT_PROPAGATE;
            // A key is typed: the path shown next to the pointer is no longer what is looked at.
            this.#view?.hideTip();
            // At the end of the field, the right arrow opens the chosen result's actions (as in
            // Alfred); anywhere else it moves the cursor, as usual. Like Backspace, it goes to the
            // input method before the field sees it.
            // In a grid (the emoji), left and right move along it once the user went into it with
            // the arrows (or a click); before that, they move the cursor, to fix what was typed.
            if ((event.get_key_symbol() === Clutter.KEY_Left || event.get_key_symbol() === Clutter.KEY_Right) &&
                !this.#confirmTimer && this.#navigated && this.#moveInGrid(event.get_key_symbol() === Clutter.KEY_Left ? 'left' : 'right'))
                return Clutter.EVENT_STOP;
            if (event.get_key_symbol() === Clutter.KEY_Right) {
                const atEnd = text.get_cursor_position() === -1 || text.get_cursor_position() === entry.get_text().length;
                if (!atEnd || text.get_selection() || !this.#selectedItem() || this.#confirmTimer)
                    return Clutter.EVENT_PROPAGATE;
                this.#log.guardAsync('opening the actions menu', () => this.#openMenu());
                return Clutter.EVENT_STOP;
            }
            if (event.get_key_symbol() !== Clutter.KEY_BackSpace)
                return Clutter.EVENT_PROPAGATE;
            const atStart = entry.get_text() === '' || text.get_cursor_position() === 0;
            if (this.#typeChip === null || !atStart || text.get_selection())
                return Clutter.EVENT_PROPAGATE;
            this.#setTypeChip(null);
            this.#searchAgain();
            return Clutter.EVENT_STOP;
        });
        overlay.connect('key-press-event', (_actor, event) => {
            if (event.get_key_symbol() !== Clutter.KEY_Escape)
                return Clutter.EVENT_PROPAGATE;
            // Escape clears the text first, then closes. A selection (a remembered search is
            // brought back selected) is dropped too: left behind on the empty field, it would hide
            // the cursor and swallow the next key typed.
            if (entry.get_text() !== '') {
                entry.set_text('');
                text.set_selection(0, 0);
                text.set_cursor_position(-1);
            } else {
                this.close();
            }
            return Clutter.EVENT_STOP;
        });

        overlay.connect('button-press-event', (_actor, event) => {
            // A click anywhere but on the panel closes the launcher.
            const target = compat.eventActor(event);
            if (target && panel.contains(target))
                return Clutter.EVENT_PROPAGATE;
            this.close();
            return Clutter.EVENT_STOP;
        });

        compat.addToUiGroup(overlay);
        this.#overlay = overlay;
        this.#panel = panel;
        this.#entry = entry;
        this.#view = view;
    }
}
