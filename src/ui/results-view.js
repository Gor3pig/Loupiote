// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {GRID_COLUMNS} from '../core/emoji.js';
import {splitSubtitle} from '../core/file-info.js';
import {needsHeightEase} from '../core/layout.js';
import {splitByRanges} from '../core/text.js';
import * as compat from '../shell/compat.js';
import {describeList, describeResult, setSelected} from './a11y.js';

const HEIGHT_MS = 120;
// The pointer stays still this long on a row with a shortened folder before its whole path is shown.
const TIP_DELAY_MS = 1000;
const FALLBACK_ICON = 'application-x-executable-symbolic';
// How many thumbnails (or their absence) are remembered: the rows are rebuilt on every update.
const THUMBNAILS_KEPT = 100;

/**
 * The list of results: a "top hit" heading, then one section per provider.
 * It only assigns style classes; colours and sizes live in the stylesheets.
 * An update keeps the row of a result that is still shown the same way (only its highlighted
 * letters are drawn again), and builds only the rows that changed: a search updates the list
 * several times (the applications, then the files...), and most rows stay.
 */
export class ResultsView {
    #actor;
    #box;
    #gettext;
    #onClick;
    #onContextMenu;
    #onTip;
    #tipTimer = 0;
    // The result of each row, by key (what a click on a row is about).
    #itemsByKey = new Map();
    #rows = new Map();
    // For each row: what it shows (see #looks), and the box of its title with the letters it highlights.
    #looks = new Map();
    #titles = new Map();
    #headings = new Map();
    #getThumbnails;
    // Thumbnails read already, by address: an icon, or null when there is none.
    #thumbnails = new Map();
    // Whether each thumbnail read is wider than high, and the square of an icon: a thumbnail known
    // takes its place at once in a new row, without waiting for its file again.
    #wide = new Map();
    #square = null;
    #reading = new Map();
    #lifetime = new Gio.Cancellable();
    #readThumbnail;

    /**
     * @param {object} options
     * @param {(tip: {text: string, point: {x: number, y: number}} | null) => void} [options.onTip] -
     *   shows the whole path of a row next to the pointer, or hides it (null)
     * @param {() => boolean} [options.getThumbnails] - whether images and PDF files show their thumbnail
     * @param {(url: string, cancellable: Gio.Cancellable) => Promise<Gio.Icon | null>} [options.readThumbnail] -
     *   the thumbnail GNOME made of a file, if any (given by the sources' side: the window knows no source)
     */
    constructor({gettext, onClick, onContextMenu = () => {}, onTip = () => {}, getThumbnails = () => false, readThumbnail = () => Promise.resolve(null)}) {
        this.#gettext = gettext;
        this.#getThumbnails = getThumbnails;
        this.#readThumbnail = readThumbnail;
        this.#onTip = onTip;
        this.#onClick = onClick;
        this.#onContextMenu = onContextMenu;
        this.#box = new St.BoxLayout({
            style_class: 'loupiote-results',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        // The list scrolls when it is taller than the room the window leaves it.
        this.#actor = new St.ScrollView({
            style_class: 'loupiote-results-view',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            overlay_scrollbars: true,
            x_expand: true,
            child: this.#box,
        });
        describeList(this.#box, gettext('Results'));
        // Scrolling moves the rows under a still pointer: the tip is of the row that was there.
        this.#actor.connect('scroll-event', () => {
            this.hideTip();
            return Clutter.EVENT_PROPAGATE;
        });
    }

    /** Limits the height of the list, in logical pixels; beyond it, it scrolls. */
    setMaxHeight(pixels) {
        this.#actor.set_style(`max-height: ${pixels}px;`);
    }

    get actor() {
        return this.#actor;
    }

    /**
     * @param {{topHit: object | null, sections: Array<{title: string, items: object[]}>}} merged
     * @param {string | null} selectedKey
     */
    update(merged, selectedKey, animate = false) {
        // The height on screen right now (mid-animation included), before the rows change.
        const from = this.#actor.mapped ? this.#actor.height : 0;
        this.hideTip();
        const previous = {rows: this.#rows, looks: this.#looks, titles: this.#titles, headings: this.#headings};
        this.#rows = new Map();
        this.#looks = new Map();
        this.#titles = new Map();
        this.#headings = new Map();
        this.#itemsByKey.clear();
        const wanted = [];
        if (merged.topHit) {
            const _ = this.#gettext;
            wanted.push(this.#heading(_('Top Hit'), previous));
            wanted.push(this.#row(merged.topHit, previous));
        }
        for (const section of merged.sections) {
            wanted.push(this.#heading(section.title, previous));
            // Characters (the emoji) are shown big, in a grid; everything else as rows.
            if (section.items.length > 0 && section.items.every(item => typeof item.result.glyph === 'string')) {
                wanted.push(...this.#grid(section.items));
                continue;
            }
            for (const item of section.items)
                wanted.push(this.#row(item, previous));
        }
        this.#place(wanted);
        this.select(selectedKey);
        if (animate)
            this.#easeHeight(from);
        else
            this.resetHeight();
    }

    /** Back to the natural height, whatever animation was running. */
    resetHeight() {
        this.#actor.remove_all_transitions();
        this.#actor.set_height(-1);
    }

    // The list grows or shrinks from what it showed to what it needs, instead of jumping; the
    // search field above does not move. Ends with no fixed height at all, so it is exactly the
    // natural one.
    #easeHeight(from) {
        const actor = this.#actor;
        actor.remove_all_transitions();
        actor.set_height(-1);
        const [, natural] = actor.get_preferred_height(actor.width > 0 ? actor.width : -1);
        if (!needsHeightEase(from, natural))
            return;
        actor.set_height(from);
        actor.ease({
            height: natural,
            duration: HEIGHT_MS,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onStopped: isFinished => {
                if (isFinished)
                    actor.set_height(-1);
            },
        });
    }

    select(key) {
        for (const [rowKey, row] of this.#rows) {
            if (rowKey === key) {
                row.add_style_pseudo_class('selected');
                setSelected(row, true);
                compat.ensureVisible(this.#actor, row);
            } else {
                row.remove_style_pseudo_class('selected');
                setSelected(row, false);
            }
        }
    }

    // Where a menu opened from the keyboard goes: under the start of the row's name, like the menu
    // key in Files (above the row when there is no room below). Null when the row is not shown.
    menuPoint(key) {
        const row = this.#rows.get(key);
        if (!row?.mapped)
            return null;
        const [, rowY] = row.get_transformed_position();
        const [, rowHeight] = row.get_transformed_size();
        // The row's content: its icon, then the box of its name and place.
        const text = row.get_child()?.get_children()[1];
        const [x] = (text ?? row).get_transformed_position();
        return {x, y: rowY, height: rowHeight};
    }

    // The result whose row holds an actor (what a click landed on), or null.
    itemAt(actor) {
        for (const [key, row] of this.#rows) {
            if (actor && row.contains(actor))
                return this.#itemsByKey.get(key) ?? null;
        }
        return null;
    }

    clear() {
        this.hideTip();
        this.#rows.clear();
        this.#looks.clear();
        this.#titles.clear();
        this.#headings.clear();
        this.#itemsByKey.clear();
        this.#box.destroy_all_children();
    }

    // The list holds these actors, in this order: the others go, the ones already there move only
    // when they are not in their place.
    #place(wanted) {
        const keep = new Set(wanted);
        for (const child of this.#box.get_children()) {
            if (!keep.has(child))
                child.destroy();
        }
        wanted.forEach((actor, index) => {
            if (actor.get_parent() !== this.#box)
                this.#box.insert_child_at_index(actor, index);
            else if (this.#box.get_child_at_index(index) !== actor)
                this.#box.set_child_at_index(actor, index);
        });
    }

    // The thumbnail of an image or a PDF in place of its icon, once read; the icon stays when there is none.
    // Read after the row is shown, never before: the list does not wait for it.
    #showThumbnail(slot, icon, url) {
        const known = this.#thumbnails.get(url);
        if (known !== undefined) {
            if (known)
                this.#fitThumbnail(slot, icon, known, url);
            return;
        }
        const waiting = {slot, icon, gone: false};
        icon.connect('destroy', () => {
            waiting.gone = true;
        });
        // Rebuilt while it is being read: the new row waits for the same answer.
        const others = this.#reading.get(url);
        if (others) {
            others.push(waiting);
            return;
        }
        const waits = [waiting];
        this.#reading.set(url, waits);
        this.#readThumbnail(url, this.#lifetime).then(thumbnail => {
            if (this.#reading.get(url) !== waits)
                return;
            this.#reading.delete(url);
            if (this.#thumbnails.size >= THUMBNAILS_KEPT)
                this.#forgetThumbnail(this.#thumbnails.keys().next().value);
            this.#thumbnails.set(url, thumbnail);
            if (!thumbnail)
                return;
            for (const wait of waits) {
                if (!wait.gone)
                    this.#fitThumbnail(wait.slot, wait.icon, thumbnail, url);
            }
        });
    }

    // The thumbnail takes the place of the icon, in the same square: drawn whole, never stretched (a
    // wide picture leaves room above and under it). The size of the square comes from the style of
    // the icon, known once it is on the screen.
    #fitThumbnail(slot, icon, thumbnail, url) {
        if (slot.get_child() !== icon)
            return;
        const place = (wide, square) => {
            const image = compat.imageInSquare(thumbnail.get_file(), wide, square.side, square.resourceScale);
            image.name = `loupiote-thumbnail ${thumbnail.get_file().get_basename()}`;
            slot.set_size(square.side, square.side);
            slot.set_child(image);
            // Taken out of the square, the icon is no longer used.
            icon.destroy();
        };
        const wide = this.#wide.get(url);
        if (wide !== undefined && this.#square) {
            place(wide, this.#square);
            return;
        }
        // The row may go while the file is read: nothing of it is touched once it is gone.
        let gone = false;
        slot.connect('destroy', () => {
            gone = true;
        });
        const fit = () => {
            const square = {side: icon.get_theme_node().get_length('icon-size'), resourceScale: icon.get_resource_scale()};
            compat.imageIsWide(thumbnail.get_file(), this.#lifetime).then(isWide => {
                // Not read, or the row went (or got its thumbnail) meanwhile: the icon stays.
                if (isWide === null || gone || slot.get_child() !== icon)
                    return;
                if (this.#thumbnails.get(url) === thumbnail)
                    this.#wide.set(url, isWide);
                this.#square = square;
                place(isWide, square);
            });
        };
        // The size of its square is known once shown.
        if (icon.mapped) {
            fit();
            return;
        }
        const id = icon.connect('notify::mapped', () => {
            if (gone || !icon.mapped)
                return;
            icon.disconnect(id);
            fit();
        });
    }

    #forgetThumbnail(url) {
        this.#thumbnails.delete(url);
        this.#wide.delete(url);
    }

    /** The window closes: what is being read is no longer wanted, and what was read may be out of date by the next opening. */
    forgetThumbnails() {
        this.#lifetime.cancel();
        this.#lifetime = new Gio.Cancellable();
        this.#reading.clear();
        this.#thumbnails.clear();
        this.#wide.clear();
        this.#square = null;
    }

    /** Cancels the wait for a tip and hides the one shown. */
    hideTip() {
        if (this.#tipTimer) {
            GLib.source_remove(this.#tipTimer);
            this.#tipTimer = 0;
        }
        this.#onTip(null);
    }

    // The whole path of a row when its folder is cut short and the pointer stayed still on the row
    // for TIP_DELAY_MS: every movement starts the wait again (and hides the tip), nothing is shown
    // when nothing is cut, and the tip goes with the pointer, a click, a key or the list changing.
    #watchTip(row, head, path) {
        const label = head.clutter_text;
        let lastX = null;
        let lastY = null;
        const arm = () => {
            this.hideTip();
            this.#tipTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TIP_DELAY_MS, () => {
                this.#tipTimer = 0;
                if (row.hover && row.mapped && label.get_layout().is_ellipsized())
                    this.#onTip({text: path, point: compat.pointerPosition()});
                return GLib.SOURCE_REMOVE;
            });
        };
        row.connect('notify::hover', () => {
            lastX = null;
            lastY = null;
            if (row.hover)
                arm();
            else
                this.hideTip();
        });
        // A motion event that moved nothing (the list was laid out again under a still pointer) is not a movement.
        row.connect('motion-event', (_actor, event) => {
            const [x, y] = event.get_coords();
            if (x !== lastX || y !== lastY) {
                lastX = x;
                lastY = y;
                arm();
            }
            return Clutter.EVENT_PROPAGATE;
        });
        row.connect('clicked', () => this.hideTip());
        row.connect('destroy', () => {
            if (this.#tipTimer)
                this.hideTip();
        });
    }

    // The title of a section: the one shown already when there is one.
    #heading(text, previous) {
        const label = previous.headings.get(text) ?? new St.Label({style_class: 'loupiote-section-title', text});
        previous.headings.delete(text);
        this.#headings.set(text, label);
        return label;
    }

    // Rows of GRID_COLUMNS tiles of the same width: the character big, its name under it. A tile
    // is chosen, clicked and read out as a row is.
    #grid(items) {
        const lines = [];
        for (let first = 0; first < items.length; first += GRID_COLUMNS) {
            const line = new St.BoxLayout({style_class: 'loupiote-grid-line', x_expand: true});
            line.layout_manager.homogeneous = true;
            const slice = items.slice(first, first + GRID_COLUMNS);
            for (const item of slice)
                line.add_child(this.#tile(item));
            // The last line keeps the width of the others.
            for (let empty = slice.length; empty < GRID_COLUMNS; empty++)
                line.add_child(new St.Widget({x_expand: true}));
            lines.push(line);
        }
        return lines;
    }

    #tile(item) {
        const {result} = item;
        const content = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true});
        content.add_child(new St.Label({text: result.glyph, style_class: 'loupiote-tile-glyph', x_align: Clutter.ActorAlign.CENTER}));
        const name = new St.Label({text: result.title, style_class: 'loupiote-tile-name', x_align: Clutter.ActorAlign.CENTER});
        name.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        content.add_child(name);
        const tile = this.#button('loupiote-row loupiote-tile', content, item);
        describeResult(tile, result.title, result.glyph);
        this.#rows.set(item.key, tile);
        this.#itemsByKey.set(item.key, item);
        return tile;
    }

    // A row or a tile: the left button opens its result (or chooses it, see the launcher), the
    // right one shows its actions.
    #button(styleClass, child, item) {
        const button = new St.Button({
            style_class: styleClass,
            can_focus: false,
            x_expand: true,
            child,
            button_mask: compat.leftAndRightButtons(),
        });
        // A row kept from one update to the next is about the result of now.
        button.connect('clicked', (_button, which) => {
            const current = this.#itemsByKey.get(item.key) ?? item;
            if (which === Clutter.BUTTON_SECONDARY)
                this.#onContextMenu(current);
            else
                this.#onClick(current, compat.currentEventTime());
        });
        return button;
    }

    // The row of a result: the one shown already when it shows the same (its highlighted letters
    // drawn again if they changed), else a new one.
    #row(item, previous) {
        const look = this.#lookOf(item);
        const kept = look !== null && previous.looks.get(item.key) === look ? previous.rows.get(item.key) : null;
        let row;
        if (kept) {
            row = kept;
            const title = previous.titles.get(item.key);
            if (title.ranges === JSON.stringify(item.ranges ?? []))
                this.#titles.set(item.key, title);
            else
                this.#fillTitle(title.box, item);
            // Not destroyed with the rows that went.
            previous.rows.delete(item.key);
        } else {
            row = this.#buildRow(item);
        }
        this.#rows.set(item.key, row);
        this.#looks.set(item.key, look);
        this.#itemsByKey.set(item.key, item);
        return row;
    }

    // All a row shows but its highlighted letters, as one text: two results with the same one are
    // drawn the same way. Null when it cannot be told (an icon that has no text of its own).
    #lookOf(item) {
        const {result} = item;
        let icon;
        if (result.icon instanceof Gio.Icon)
            icon = result.icon.to_string();
        else
            icon = typeof result.icon === 'string' ? result.icon : FALLBACK_ICON;
        if (icon === null)
            return null;
        return JSON.stringify([
            result.title, result.subtitle ?? null, result.subtitleRanges ?? null, result.subtitleTail ?? null,
            result.subtitleColumn ?? null, result.subtitlePath ?? null, icon, result.badge ?? null,
            typeof result.thumbnailUrl === 'string' && this.#getThumbnails() ? result.thumbnailUrl : null,
        ]);
    }

    // The title, its letters that match the search highlighted.
    #fillTitle(title, item) {
        title.destroy_all_children();
        for (const part of splitByRanges(item.result.title, item.ranges)) {
            title.add_child(new St.Label({
                text: part.text,
                style_class: part.match ? 'loupiote-row-match' : 'loupiote-row-text',
                y_align: Clutter.ActorAlign.CENTER,
            }));
        }
        this.#titles.set(item.key, {box: title, ranges: JSON.stringify(item.ranges ?? [])});
    }

    #buildRow(item) {
        const {result} = item;

        const title = new St.BoxLayout({style_class: 'loupiote-row-title'});
        this.#fillTitle(title, item);

        let tipFor = null;
        let sideColumn = null;
        const text = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        text.add_child(title);
        if (result.subtitle && Array.isArray(result.subtitleRanges) && result.subtitleRanges.length > 0) {
            // A passage of a document: the words found in it marked.
            const line = new St.BoxLayout({style_class: 'loupiote-row-subtitle-line'});
            for (const part of splitByRanges(result.subtitle, result.subtitleRanges)) {
                line.add_child(new St.Label({
                    text: part.text,
                    style_class: part.match ? 'loupiote-row-subtitle loupiote-row-subtitle-match' : 'loupiote-row-subtitle',
                }));
            }
            text.add_child(line);
        } else if (result.subtitle) {
            // A file: its folder, which gives way (in the middle) when the line is too long, then its
            // date and size, which never do.
            const parts = splitSubtitle(result.subtitle, result.subtitleTail);
            if (parts) {
                const line = new St.BoxLayout({style_class: 'loupiote-row-subtitle-line'});
                const head = new St.Label({text: parts.head, style_class: 'loupiote-row-subtitle'});
                head.clutter_text.ellipsize = Pango.EllipsizeMode.MIDDLE;
                line.add_child(head);
                text.add_child(line);
                if (Array.isArray(result.subtitleColumn) && result.subtitleColumn.length > 0) {
                    // The date (bold) and the size under it, on the right: never shortened.
                    sideColumn = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'loupiote-row-column', y_align: Clutter.ActorAlign.CENTER});
                    ['loupiote-row-date', 'loupiote-row-size'].forEach((styleClass, index) => {
                        if (typeof result.subtitleColumn[index] !== 'string')
                            return;
                        const label = new St.Label({text: result.subtitleColumn[index], style_class: styleClass, x_align: Clutter.ActorAlign.END});
                        label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
                        sideColumn.add_child(label);
                    });
                } else {
                    const tail = new St.Label({text: parts.tail, style_class: 'loupiote-row-subtitle'});
                    tail.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
                    line.add_child(tail);
                }
                tipFor = {head, path: parts.head};
            } else {
                const line = new St.Label({
                    text: result.subtitle,
                    style_class: 'loupiote-row-subtitle',
                });
                if (result.subtitlePath === result.subtitle) {
                    line.clutter_text.ellipsize = Pango.EllipsizeMode.MIDDLE;
                    tipFor = {head: line, path: result.subtitle};
                }
                text.add_child(line);
            }
        }

        const content = new St.BoxLayout({style_class: 'loupiote-row-content', x_expand: true});
        const icon = new St.Icon({
            style_class: 'loupiote-row-icon',
            ...(result.icon instanceof Gio.Icon
                ? {gicon: result.icon}
                : {icon_name: typeof result.icon === 'string' ? result.icon : FALLBACK_ICON}),
        });
        // The square of the icon, which a thumbnail takes without changing its size.
        const slot = new St.Bin({child: icon, y_align: Clutter.ActorAlign.CENTER});
        content.add_child(slot);
        if (typeof result.thumbnailUrl === 'string' && this.#getThumbnails())
            this.#showThumbnail(slot, icon, result.thumbnailUrl);
        content.add_child(text);
        if (sideColumn)
            content.add_child(sideColumn);
        // A state shown on the right (a quick setting: on or off).
        if (typeof result.badge?.text === 'string' && result.badge.text !== '') {
            content.add_child(new St.Label({
                text: result.badge.text,
                style_class: result.badge.on ? 'loupiote-row-badge loupiote-row-badge-on' : 'loupiote-row-badge',
                y_align: Clutter.ActorAlign.CENTER,
            }));
        }

        const row = this.#button('loupiote-row', content, item);
        // (The state, when there is one, is read out with the rest.)
        describeResult(row, result.title, [result.subtitle, result.badge?.text].filter(part => typeof part === 'string' && part !== '').join(' · '));

        if (tipFor)
            this.#watchTip(row, tipFor.head, tipFor.path);
        return row;
    }
}
