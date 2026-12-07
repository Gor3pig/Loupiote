// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// The only module that talks to GNOME Shell internals and the only place where
// differences between shell versions are handled. Everything else in the
// extension goes through these functions.
//
// Verified against GNOME Shell 51.1 (source read from the shell resources).
// GNOME Shell 50 is declared in metadata.json but has NOT been checked here
// yet: the functions below are assumed identical until a test on 50 says
// otherwise.

import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';
import {PACKAGE_VERSION} from 'resource:///org/gnome/shell/misc/config.js';
import * as Util from 'resource:///org/gnome/shell/misc/util.js';

import {chooseMonitorIndex, systemMotion} from '../core/layout.js';

export const SHELL_MAJOR_VERSION = parseInt(PACKAGE_VERSION.split('.')[0], 10);

/**
 * Registers a global keyboard shortcut backed by a GSettings key of type 'as'.
 * The shell follows later changes of the key by itself.
 */
export function addKeybinding(settings, key, handler) {
    Main.wm.addKeybinding(
        key,
        settings,
        Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
        // POPUP is the mode while the launcher holds the keyboard: without it the
        // shortcut could open the launcher but never close it again.
        Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
        handler);
}

export function removeKeybinding(key) {
    Main.wm.removeKeybinding(key);
}

/** Grabs keyboard and pointer for an actor. Returns the grab to hand to popModal(). */
export function pushModal(actor) {
    return Main.pushModal(actor, {actionMode: Shell.ActionMode.POPUP});
}

export function popModal(grab) {
    Main.popModal(grab);
}

/**
 * Adds the actor to the shell's top-level group, just under the layer of the shell's own
 * dialogs: above the top bar and the windows, below a system dialog. (The dialog layer
 * itself lays its children out on its own and would ignore our monitor placement.)
 */
export function addToUiGroup(actor) {
    Main.uiGroup.insert_child_below(actor, Main.layoutManager.modalDialogGroup);
}

/**
 * The mask of a button that answers the left and the right mouse buttons. GNOME 51 names them
 * PRIMARY and SECONDARY (ONE and THREE are deprecated there, and warn at each use); GNOME 50 may
 * only know ONE and THREE.
 */
export function leftAndRightButtons() {
    const mask = St.ButtonMask;
    return (mask.PRIMARY ?? mask.ONE) | (mask.SECONDARY ?? mask.THREE);
}

/**
 * Geometry {x, y, width, height} of the monitor the launcher appears on: the one of
 * the window that has the focus, else the one the pointer is on (see chooseMonitorIndex).
 */
export function activeMonitor() {
    const manager = Main.layoutManager;
    const index = chooseMonitorIndex({
        count: manager.monitors.length,
        focusIndex: global.display.focus_window?.get_monitor(),
        pointerIndex: global.display.get_current_monitor(),
        primaryIndex: manager.primaryIndex,
    });
    return index < 0 ? null : manager.monitors[index];
}

/** Whether the high contrast setting of GNOME's accessibility is on. */
export function highContrast() {
    return St.Settings.get().high_contrast === true;
}

/** The scale of a monitor (1, 1.25, 2...): how many screen pixels make a pixel of the layout. */
export function monitorScale(monitor) {
    const scale = global.display.get_monitor_scale(monitor.index);
    return Number.isFinite(scale) && scale > 0 ? scale : 1;
}

export function isScreenLocked() {
    return Main.screenShield?.locked ?? false;
}

/** False when the user disabled animations or asked for reduced motion (GNOME 51 and later). */
export function useMotion() {
    const settings = St.Settings.get();
    // St.ReducedMotion does not exist in GNOME 50: reading through it would throw on every opening.
    return systemMotion({
        enableAnimations: settings.enable_animations,
        reducedMotion: settings.reducedMotion,
        reduceValue: St.ReducedMotion?.REDUCE,
    });
}

export function connectScreenLock(disposables, handler) {
    const shield = Main.screenShield;
    if (!shield)
        return;
    disposables.connect(shield, 'locked-changed', handler);
    disposables.connect(shield, 'active-changed', handler);
}

export function connectSessionModeChanged(disposables, handler) {
    disposables.connect(Main.sessionMode, 'updated', handler);
}

export function connectMonitorsChanged(disposables, handler) {
    disposables.connect(Main.layoutManager, 'monitors-changed', handler);
}

// GNOME's accent colours (St.SystemAccentColor) by the names Loupiote's themes use.
const ACCENT_NAMES = new Map([
    ['BLUE', 'blue'], ['TEAL', 'teal'], ['GREEN', 'green'], ['YELLOW', 'yellow'], ['ORANGE', 'orange'],
    ['RED', 'red'], ['PINK', 'pink'], ['PURPLE', 'purple'], ['SLATE', 'slate'],
].filter(([key]) => St.SystemAccentColor?.[key] !== undefined).map(([key, name]) => [St.SystemAccentColor[key], name]));

/** GNOME's accent colour, by name ('blue', 'teal'...); blue when it cannot be told. */
export function accentName() {
    return ACCENT_NAMES.get(St.Settings.get().accent_color) ?? 'blue';
}

/** Whether the shell draws itself dark, as it decides which stylesheet of an extension to load. */
export function styleIsDark() {
    return Main.getStyleVariant() === 'dark';
}

/**
 * Calls handler when GNOME's accent colour or its light or dark style changes. The shell reloads
 * an extension's own stylesheet on the same signal, before this handler runs (it connected first).
 */
export function connectStyleChanged(disposables, handler) {
    const settings = St.Settings.get();
    disposables.connect(settings, 'notify::accent-color', handler);
    disposables.connect(settings, 'notify::color-scheme', handler);
}

/** Loads a stylesheet over every other: the last one loaded wins over the ones before. */
export function loadStylesheet(file) {
    St.ThemeContext.get_for_stage(global.stage).get_theme().load_stylesheet(file);
}

export function unloadStylesheet(file) {
    St.ThemeContext.get_for_stage(global.stage).get_theme().unload_stylesheet(file);
}

/**
 * Puts a button of the top bar in place, on the right, before the icons of the system. `role` is
 * its name in the top bar's list, unique to the extension.
 */
export function addToTopBar(role, button) {
    Main.panel.addToStatusArea(role, button, 0, 'right');
}

/**
 * Takes a button of the top bar away. The top bar follows the opening of the button's menu with
 * connectObject, and the shell keeps that link until it is undone: a menu is not an actor, so its
 * destruction does not undo it, and every button destroyed would stay in memory (GNOME Shell 50, 51).
 */
export function removeFromTopBar(button) {
    button.menu?.disconnectObject?.(Main.panel);
    button.destroy();
}

/**
 * A button of the top bar opens its menu with any button of the mouse. This keeps the menu for a
 * right click and gives a left click to `onPrimary` instead. (PanelMenu.Button keeps its click in
 * `_clickGesture`, a Clutter.ClickGesture, in GNOME Shell 50 and 51.)
 */
export function splitTopBarClicks(button, onPrimary) {
    if (!(button._clickGesture instanceof Clutter.ClickGesture))
        throw new Error('the click of a top bar button is not where it used to be');
    button._clickGesture.required_button = Clutter.BUTTON_SECONDARY;
    const primary = new Clutter.ClickGesture({required_button: Clutter.BUTTON_PRIMARY});
    primary.connect('recognize', () => onPrimary());
    button.add_action(primary);
}

/** The actor that currently receives the keyboard, or null. */
export function keyFocusActor() {
    return global.stage.get_key_focus();
}

/** The time of the event being handled, in milliseconds (0 when there is none). */
export function currentEventTime() {
    return Clutter.get_current_event_time();
}

/** The longest gap of a double click, in milliseconds, as set in GNOME (mouse settings). */
export function doubleClickTime() {
    return new Gio.Settings({schema_id: 'org.gnome.desktop.peripherals.mouse'}).get_int('double-click');
}

/** Where the pointer is on screen, as {x, y}. */
export function pointerPosition() {
    const [x, y] = global.get_pointer();
    return {x, y};
}

/** The reactive actor at a point of the screen, or null. */
export function actorAt(x, y) {
    return global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y);
}

/** The actor a pointer or touch event is aimed at, or null. */
export function eventActor(event) {
    return global.stage.get_event_actor(event);
}

/** Calls `handler` whenever the keyboard focus moves; returns a function that stops it. */
export function connectKeyFocus(handler) {
    const id = global.stage.connect('notify::key-focus', handler);
    return () => global.stage.disconnect(id);
}

/** Scrolls a St.ScrollView so that one of its descendants is fully visible. */
export function ensureVisible(scrollView, actor) {
    ensureActorVisibleInScrollView(scrollView, actor);
}

/** Opens an address (http or https) with the user's browser, from GNOME's launch context. A failure is told to `onError`. */
export function openUri(uri, onError) {
    Gio.AppInfo.launch_default_for_uri_async(uri, global.create_app_launch_context(0, -1), null, (_source, result) => {
        try {
            Gio.AppInfo.launch_default_for_uri_finish(result);
        } catch (error) {
            onError?.(error);
        }
    });
}

/** Puts a text on the clipboard. Loupiote only ever writes to it; it never reads it. */
export function copyText(text) {
    St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
}

/** Puts a file or folder on the clipboard the way Files does, for Files to paste it. */
export function copyFile(uri) {
    const content = new TextEncoder().encode(`copy\n${uri}`);
    St.Clipboard.get_default().set_content(St.ClipboardType.CLIPBOARD, 'x-special/gnome-copied-files', new GLib.Bytes(content));
}

/** Starts a program from its arguments (no shell reads them), in GNOME's launch context. */
export function spawn(argv) {
    Util.trySpawn(argv);
}

// Loupiote's source in the notification list of the shell, made when the first notification comes and
// gone with its last one (the tray destroys a source left empty) or when the extension is turned off
// (not when the screen locks: see removeNotifications). It is kept here while it lives, so the
// notifications that come after a lock join the ones that were already waiting.
let notificationSource = null;

/**
 * A notification of the shell, for something that happened while the user was elsewhere (a timer
 * ended). It stays in the list until it is dismissed or the extension is turned off (a lock of the
 * screen does not count: see removeNotifications). `iconName` is an icon of the theme; `soundName`
 * is a sound of the sound theme, played by the tray itself (so GNOME's settings for sounds apply).
 *
 * @param {string} title
 * @param {string} body
 * @param {{iconName?: string | null, soundName?: string | null}} [options]
 */
export function notify(title, body, {iconName = null, soundName = null} = {}) {
    if (!notificationSource) {
        const source = new MessageTray.Source({title: 'Loupiote', iconName: 'system-search-symbolic'});
        source.connect('destroy', () => {
            if (notificationSource === source)
                notificationSource = null;
        });
        Main.messageTray.add(source);
        notificationSource = source;
    }
    const notification = new MessageTray.Notification({
        source: notificationSource,
        title,
        body,
        ...iconName ? {iconName} : {},
        ...soundName ? {sound: new MessageTray.Sound(null, soundName)} : {},
    });
    notificationSource.addNotification(notification);
}

/**
 * Takes Loupiote's notifications away when the extension is turned off: the source and what it holds
 * are destroyed. Not when the screen locks: GNOME turns the extensions off for the lock screen and
 * back on at the unlock, and a timer that rang just before must still be there, waiting, when the
 * user comes back. The source then stays in the tray (it holds nothing of the extension but its
 * title and icon) and is used again by the next notification.
 */
export function removeNotifications() {
    if (Main.sessionMode.isLocked)
        return;
    const source = notificationSource;
    notificationSource = null;
    source?.destroy();
}

/**
 * Whether an image file is wider than high, from its header only, without blocking; null when it
 * cannot be read.
 *
 * @param {Gio.File} file
 * @param {Gio.Cancellable} cancellable
 * @returns {Promise<boolean | null>}
 */
export function imageIsWide(file, cancellable) {
    return new Promise(resolve => {
        try {
            GdkPixbuf.Pixbuf.get_file_info_async(file.get_path(), cancellable, (_source, result) => {
                try {
                    const [format, width, height] = GdkPixbuf.Pixbuf.get_file_info_finish(result);
                    resolve(!format || width <= 0 || height <= 0 || cancellable.is_cancelled() ? null : width >= height);
                } catch {
                    resolve(null);
                }
            });
        } catch {
            resolve(null);
        }
    });
}

/**
 * An image file drawn whole in a square, its proportions kept (a wide picture leaves room above and
 * under it): an actor that shows it once read, without blocking.
 *
 * @param {Gio.File} file
 * @param {boolean} wide - whether the picture is wider than high (see imageIsWide)
 * @param {number} side - the side of the square, in pixels of the screen (the icon-size of an icon)
 * @param {number} resourceScale - the resource scale of the icon it replaces
 * @returns {Clutter.Actor}
 */
export function imageInSquare(file, wide, side, resourceScale) {
    const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const logical = Math.max(1, Math.round(side / scale));
    // Given both sides, the cache stretches the picture to them: only the longer one is.
    return St.TextureCache.get_default().load_file_async(file, wide ? logical : -1, wide ? -1 : logical, scale, resourceScale);
}
