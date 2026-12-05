// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {INDICATOR_ICONS, indicatorIconId} from '../core/indicator-icon.js';
import {shortcutLabel} from '../core/shortcut-label.js';
import * as compat from './compat.js';

const ROLE = 'loupiote';

const TopBarButton = GObject.registerClass(
class LoupioteTopBarButton extends PanelMenu.Button {
    _init({gettext, onOpen, onPreferences, onGuide}) {
        const _ = gettext;
        super._init(0.5, 'Loupiote');
        this.add_style_class_name('loupiote-top-bar-button');
        this._icon = new St.Icon({icon_name: 'system-search-symbolic', style_class: 'system-status-icon'});
        this.add_child(this._icon);
        // A left click opens Loupiote, as the shortcut; a right click (or Enter on the button) shows
        // the menu.
        compat.splitTopBarClicks(this, onOpen);

        // The items belong to the menu, which the button destroys with itself: nothing of them is
        // kept here but the label of the shortcut, reached through setShortcut while the button lives.
        const openItem = new PopupMenu.PopupMenuItem(_('Open Loupiote'));
        const shortcut = new St.Label({opacity: 150, style: 'padding-left: 24px;', x_expand: true, x_align: Clutter.ActorAlign.END});
        openItem.add_child(shortcut);
        openItem.connect('activate', () => onOpen());
        this.menu.addMenuItem(openItem);
        this._showShortcut = text => {
            shortcut.text = text;
        };
        this.connect('destroy', () => {
            this._showShortcut = null;
            this._icon = null;
        });
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const preferences = new PopupMenu.PopupMenuItem(_('Preferences'));
        preferences.connect('activate', () => onPreferences());
        this.menu.addMenuItem(preferences);
        const guide = new PopupMenu.PopupMenuItem(_('User Guide'));
        guide.connect('activate', () => onGuide());
        this.menu.addMenuItem(guide);
    }

    setShortcut(text) {
        this._showShortcut?.(text);
    }

    // The icon of the button: a theme icon by its name, or a file that ships with the extension.
    setIcon({name, file}) {
        if (!this._icon)
            return;
        if (file)
            this._icon.gicon = new Gio.FileIcon({file});
        else
            this._icon.icon_name = name;
    }
});

/**
 * The magnifier of Loupiote in the top bar, shown while the setting `show-indicator` is on: a click
 * opens Loupiote, a right click shows a menu to open it, its preferences or its user guide.
 */
export class TopBarIndicator {
    #settings;
    #gettext;
    #log;
    #onOpen;
    #onPreferences;
    #onGuide;
    #path;
    #button = null;

    /**
     * @param {object} options
     * @param {Gio.Settings} options.settings - 'show-indicator', and 'toggle-shortcut' for the menu
     * @param {(text: string) => string} options.gettext
     * @param {object} options.log
     * @param {string} options.path - the folder of the extension, where its own icon is
     * @param {() => void} options.onOpen - what the shortcut does
     * @param {() => void} options.onPreferences
     * @param {() => void} options.onGuide - shows the user guide
     * @param {import('../core/disposables.js').Disposables} options.disposables
     */
    constructor({settings, gettext, log, path, onOpen, onPreferences, onGuide, disposables}) {
        this.#settings = settings;
        this.#gettext = gettext;
        this.#log = log;
        this.#onOpen = onOpen;
        this.#onPreferences = onPreferences;
        this.#onGuide = onGuide;
        this.#path = path;
        disposables.connect(settings, 'changed::show-indicator', () => this.#sync());
        disposables.connect(settings, 'changed::indicator-icon', () => this.#showIcon());
        disposables.connect(settings, 'changed::toggle-shortcut', () => this.#showShortcut());
        disposables.add(() => this.#remove());
        this.#sync();
    }

    /** The button in the top bar, or null when it is hidden. */
    get button() {
        return this.#button;
    }

    #sync() {
        this.#log.guard('showing the magnifier in the top bar', () => {
            const wanted = this.#settings.get_boolean('show-indicator');
            if (wanted && !this.#button) {
                const button = new TopBarButton({
                    gettext: this.#gettext,
                    onOpen: () => this.#log.guard('opening from the top bar', () => this.#onOpen()),
                    onPreferences: () => this.#log.guard('opening the preferences', () => this.#onPreferences()),
                    onGuide: () => this.#log.guard('opening the user guide', () => this.#onGuide()),
                });
                this.#button = button;
                this.#showShortcut();
                this.#showIcon();
                compat.addToTopBar(ROLE, button);
            } else if (!wanted) {
                this.#remove();
            }
        });
    }

    #showIcon() {
        if (!this.#button)
            return;
        this.#log.guard('changing the icon in the top bar', () => {
            const icon = INDICATOR_ICONS[indicatorIconId(this.#settings.get_string('indicator-icon'))];
            this.#button.setIcon(icon.file ? {file: Gio.File.new_for_path(GLib.build_filenamev([this.#path, icon.file]))} : icon);
        });
    }

    #showShortcut() {
        if (!this.#button)
            return;
        const [accelerator] = this.#settings.get_strv('toggle-shortcut');
        this.#button.setShortcut(shortcutLabel(accelerator ?? '', this.#gettext));
    }

    #remove() {
        const button = this.#button;
        this.#button = null;
        if (button)
            compat.removeFromTopBar(button);
    }
}
