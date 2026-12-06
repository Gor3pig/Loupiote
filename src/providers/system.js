// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {Provider} from '../core/provider.js';
import {QUICK_PREFIX, quickSettingResults, quickSettingsFor} from '../core/quick-settings.js';
import {ACTION_PREFIX, actionResults, actionsAsked, KNOWN_ACTIONS, PANEL_PREFIX, panelResults} from '../core/system-items.js';
import {QuickSettingsBackend} from './quick-settings-backend.js';

// The panels of the Settings application are desktop files that are not listed as applications.
const PANEL_FILE = /^gnome-[a-z0-9-]+-panel\.desktop$/;

/** The shell's own list of actions (lock, power off...), whose names and availability it keeps. */
async function shellSystemActions() {
    const module = await import('resource:///org/gnome/shell/misc/systemActions.js');
    return module.getDefault();
}

/** The panels installed on this machine: [{id, name, keywords, icon, launch()}]. */
function installedPanels() {
    const panels = [];
    for (const info of Gio.AppInfo.get_all()) {
        const id = info.get_id();
        if (typeof id !== 'string' || !PANEL_FILE.test(id))
            continue;
        panels.push({
            id,
            name: info.get_name(),
            keywords: info.get_keywords?.() ?? [],
            icon: info.get_icon(),
            launch: () => info.launch([], null),
        });
    }
    return panels;
}

/**
 * What the system itself offers: its actions (lock the screen, power off, suspend...), asked of
 * the shell, which knows which exist here and confirms the drastic ones with its own dialog; the
 * panels of Settings; and the quick settings (dark style, Wi-Fi...), read only when a search is
 * about them, and turned only by Enter on their row.
 */
export class SystemProvider extends Provider {
    #gettext = null;
    #log = null;
    #actionsOf;
    #panelsOf;
    #actions = null;
    #panels = [];
    #quick;

    /**
     * @param {object} [options] - for tests
     * @param {() => Promise<object>} [options.systemActions] - the shell's action list
     * @param {() => Array<object>} [options.panels] - the installed Settings panels
     * @param {object} [options.quickSettings] - reads and turns the quick settings (QuickSettingsBackend)
     */
    constructor({systemActions = shellSystemActions, panels = installedPanels, quickSettings = new QuickSettingsBackend()} = {}) {
        super();
        this.#actionsOf = systemActions;
        this.#panelsOf = panels;
        this.#quick = quickSettings;
    }

    get id() {
        return 'system';
    }

    get name() {
        const _ = this.#gettext ?? (text => text);
        return _('System');
    }

    // After the applications and the files. Never the top hit, but for a panel typed by its name
    // (see PANEL_TOP_HIT_MIN).
    get priority() {
        return 25;
    }

    get topHitEligible() {
        return false;
    }

    get maxResults() {
        return 4;
    }

    // The quick settings may ask a service (Wi-Fi, Bluetooth), which may take a moment: what the
    // shell and Settings give is handed over first, at once.
    get timeoutMs() {
        return 400;
    }

    async init({gettext, log}) {
        this.#gettext = gettext;
        this.#log = log;
        this.#panels = this.#panelsOf();
        try {
            this.#actions = await this.#actionsOf();
        } catch (error) {
            // Without the shell's list there are still the panels.
            this.#log.warn(`the system actions are not available: ${error.message}`);
        }
    }

    destroy() {
        this.#actions = null;
        this.#panels = [];
        this.#quick?.destroy?.();
    }

    async search(query, {cancellable = null, emit = () => {}} = {}) {
        const _ = this.#gettext;
        const results = panelResults(this.#panels, _);
        if (this.#actions) {
            const [terms] = GLib.str_tokenize_and_fold(query, null);
            const shellIds = terms?.length ? this.#actions.getMatchingActions(terms) : [];
            // What the shell's keywords miss: the title, or the usual words of the action, in both languages.
            const asked = actionsAsked(query, this.#actions);
            const ids = [...new Set([...shellIds, ...asked.map(({id}) => id)])];
            const exact = new Set(asked.filter(item => item.exact).map(item => item.id));
            results.push(...actionResults(ids.map(id => ({
                id,
                name: this.#actions.getName(id),
                iconName: this.#actions.getIconName(id),
            })), _, exact));
        }
        // The quick settings the text may be about, and only those, as they are now.
        const quick = quickSettingsFor(query, _);
        if (quick.length === 0)
            return results;
        emit(results);
        return [...results, ...quickSettingResults(await this.#quick.states(quick, cancellable), _)];
    }

    async activate(result) {
        const {kind, action, panel} = result.data ?? {};
        if (kind === 'action' && KNOWN_ACTIONS.has(action) && result.id === `${ACTION_PREFIX}${action}`) {
            // The shell checks again that the action is available, and confirms the drastic ones.
            if (!this.#actions)
                throw new Error('the system actions are not available');
            this.#actions.activateAction(action);
        } else if (kind === 'quick' && result.id === `${QUICK_PREFIX}${result.data.setting}` && typeof result.data.on === 'boolean') {
            // Turned the other way from what the row showed, as the user saw it.
            await this.#quick.turn(result.data.setting, !result.data.on);
        } else if (kind === 'panel' && typeof panel === 'string' && result.id === `${PANEL_PREFIX}${panel}`) {
            const known = this.#panels.find(candidate => candidate.id === panel);
            if (!known)
                throw new Error(`the settings panel ${panel} is not installed`);
            known.launch();
        } else {
            throw new Error('unknown system item');
        }
    }
}
