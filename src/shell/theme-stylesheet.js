// SPDX-FileCopyrightText: 2026 Luciole contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {DEFAULT_THEME, gnomeAccentSheetName, themeById} from '../core/themes.js';
import * as compat from './compat.js';

/**
 * The stylesheet of the theme, loaded over the launcher's own. A fixed theme has one sheet of its
 * own; the "GNOME" theme follows GNOME's accent colour and its light or dark style, with one sheet
 * for each. The sheets are in the themes directory, generated from src/core/themes.js, and the one
 * loaded is swapped when the setting, the accent or the style changes.
 *
 * It is loaded again on each change, even when the file is the same: the shell reloads the
 * launcher's own stylesheet when the style changes, and the theme's must stay after it.
 */
export class ThemeStylesheet {
    #dir;
    #log;
    #settings;
    #loaded = null;

    /**
     * @param {object} options
     * @param {Gio.File} options.dir - the extension's directory
     * @param {Gio.Settings} options.settings - the extension's settings ('theme', 'style-action-menu')
     * @param {object} options.log
     * @param {import('../core/disposables.js').Disposables} options.disposables - signals and the
     *   unloading are registered there
     */
    constructor({dir, settings, log, disposables}) {
        this.#dir = dir.get_child('themes');
        this.#settings = settings;
        this.#log = log;
        compat.connectStyleChanged(disposables, () => this.#apply());
        disposables.connect(settings, 'changed::theme', () => this.#apply());
        disposables.add(() => this.#unload());
        this.#apply();
    }

    /** The file loaded now, or null. */
    get loaded() {
        return this.#loaded;
    }

    /** Whether the menu of actions takes the theme's colours: a fixed theme, and the option on. */
    get menuThemed() {
        return this.#log.guard('reading the theme of the menu', () =>
            this.#fixedTheme() !== null && this.#settings.get_boolean('style-action-menu'), false);
    }

    // The fixed theme chosen, or null for GNOME's (also for an unknown name).
    #fixedTheme() {
        const id = this.#settings.get_string('theme');
        return id === DEFAULT_THEME ? null : themeById(id);
    }

    #apply() {
        this.#log.guard('loading the stylesheet of the theme', () => {
            const fixed = this.#fixedTheme();
            const name = fixed ? `${fixed.id}.css` : gnomeAccentSheetName(compat.accentName(), compat.styleIsDark());
            const file = this.#dir.get_child(name);
            this.#unload();
            compat.loadStylesheet(file);
            this.#loaded = file;
        });
    }

    #unload() {
        const file = this.#loaded;
        this.#loaded = null;
        if (file)
            compat.unloadStylesheet(file);
    }
}
