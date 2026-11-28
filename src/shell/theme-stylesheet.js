// SPDX-FileCopyrightText: 2026 Luciole contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {gnomeAccentSheetName} from '../core/themes.js';
import * as compat from './compat.js';

/**
 * The stylesheet of the theme, loaded over the launcher's own. The "GNOME" theme follows GNOME's
 * accent colour and its light or dark style: one of the sheets of the themes directory, generated
 * from src/core/themes.js, is loaded, and swapped when either changes.
 *
 * It is loaded again on each change, even when the file is the same: the shell reloads the
 * launcher's own stylesheet when the style changes, and the theme's must stay after it to win.
 */
export class ThemeStylesheet {
    #dir;
    #log;
    #loaded = null;

    /**
     * @param {object} options
     * @param {Gio.File} options.dir - the extension's directory
     * @param {object} options.log
     * @param {import('../core/disposables.js').Disposables} options.disposables - signals and the
     *   unloading are registered there
     */
    constructor({dir, log, disposables}) {
        this.#dir = dir.get_child('themes');
        this.#log = log;
        compat.connectStyleChanged(disposables, () => this.#apply());
        disposables.add(() => this.#unload());
        this.#apply();
    }

    /** The file loaded now, or null. */
    get loaded() {
        return this.#loaded;
    }

    #apply() {
        this.#log.guard('loading the stylesheet of the theme', () => {
            const file = this.#dir.get_child(gnomeAccentSheetName(compat.accentName(), compat.styleIsDark()));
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
