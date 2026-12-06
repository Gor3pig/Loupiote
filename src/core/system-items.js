// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// What the "System" source shows: the actions the shell offers (lock the screen, power off...)
// and the panels of the Settings application. The shell and the desktop files say what exists
// and give the names, already translated; this turns that into results. Pure functions.

import {TIER, createMatcher} from './matching.js';

// The shell's own identifiers for the actions it offers; nothing else is ever asked of it.
export const KNOWN_ACTIONS = new Set(['power-off', 'restart', 'lock-screen', 'logout', 'suspend', 'switch-user', 'lock-orientation', 'open-screenshot-ui']);

// Actions that end or interrupt the session. They are never selected for the user and never the
// top hit; the shell asks for a confirmation for most of them as well.
export const DESTRUCTIVE_ACTIONS = new Set(['power-off', 'restart', 'logout', 'suspend', 'switch-user']);
// The ones the shell confirms with its own dialog (with a Cancel button).
const CONFIRMED_BY_SHELL = new Set(['power-off', 'restart', 'logout']);

// The property of the shell's list that says an action is available now.
const AVAILABLE_PROPERTY = Object.freeze({
    'power-off': 'canPowerOff', restart: 'canRestart', suspend: 'canSuspend', 'lock-screen': 'canLockScreen',
    'switch-user': 'canSwitchUser', logout: 'canLogout',
});

// Words people type for an action, in both languages and without accents. The shell only knows the
// keywords of the language of the session, and not always the title it shows.
const ACTION_WORDS = Object.freeze({
    logout: ['logout', 'log out', 'sign out', 'deconnexion', 'se deconnecter', 'quitter la session', 'fermer la session'],
    'power-off': ['power off', 'poweroff', 'shutdown', 'shut down', 'eteindre', 'arreter'],
    restart: ['reboot', 'restart', 'redemarrer'],
    suspend: ['sleep', 'suspend', 'veille', 'mettre en veille'],
    'lock-screen': ['lock', 'lock screen', 'verrouiller', 'verrouiller l ecran'],
    'switch-user': ['switch user', 'changer d utilisateur'],
});

/**
 * The actions the text is about: those available now whose
 * title or usual words (ACTION_WORDS) the text starts, word by word. `exact` is true when the text
 * is one of those words in full: "veille" is the suspend action before the night light.
 *
 * @param {string} query
 * @param {object} actions - the shell's list: canPowerOff... and getName(id)
 * @returns {Array<{id: string, exact: boolean}>}
 */
export function actionsAsked(query, actions) {
    const matcher = createMatcher(query);
    // Three letters at least: fewer would offer "lock" and "logout" for any "l".
    if (matcher.query.length < 3 || !actions)
        return [];
    const found = [];
    for (const [id, property] of Object.entries(AVAILABLE_PROPERTY)) {
        if (actions[property] !== true)
            continue;
        const texts = [actions.getName?.(id) ?? '', ...ACTION_WORDS[id]].filter(text => text !== '');
        const best = Math.max(0, ...texts.map(text => matcher.match(text)?.score ?? 0));
        if (best >= TIER.WORD_PREFIX)
            found.push({id, exact: best === TIER.EXACT});
    }
    return found;
}

export const ACTION_PREFIX = 'action:';
export const PANEL_PREFIX = 'panel:';
const PANEL_ID = /^gnome-[a-z0-9-]+-panel\.desktop$/;

/**
 * Results for the shell's own actions.
 *
 * @param {Array<{id: string, name: string, iconName?: string}>} actions - the ones available now
 * @param {(text: string) => string} gettext
 * @param {Set<string>} [exact] - the ids whose usual word was typed in full: they come before the rest
 */
export function actionResults(actions, gettext, exact = new Set()) {
    if (!Array.isArray(actions))
        return [];
    const _ = gettext;
    const results = [];
    for (const action of actions) {
        if (!KNOWN_ACTIONS.has(action?.id) || typeof action.name !== 'string' || action.name === '')
            continue;
        const destructive = DESTRUCTIVE_ACTIONS.has(action.id);
        results.push({
            id: `${ACTION_PREFIX}${action.id}`,
            title: action.name,
            subtitle: CONFIRMED_BY_SHELL.has(action.id) ? `${_('System action')} · ${_('asks for confirmation')}` : _('System action'),
            icon: typeof action.iconName === 'string' ? action.iconName : undefined,
            matchFields: [action.name],
            // The shell already chose these by its own keywords: they match, whatever the title says.
            providerScore: exact.has(action.id) ? 0.95 : 0.8,
            // The window closes first, so the shell's dialog does not compete with its grab.
            closeBeforeActivate: true,
            ...(destructive ? {explicitSelectionOnly: true} : {}),
            data: {kind: 'action', action: action.id},
        });
    }
    return results;
}

/**
 * Results for the panels of the Settings application.
 *
 * @param {Array<{id: string, name: string, keywords?: string[], icon?: unknown}>} panels
 * @param {(text: string) => string} gettext
 */
// A panel is offered as the top hit only when its name is typed in full or from its start (a
// match scores 0.92 and up then; a word inside the name, a keyword or letters here and there score
// less): "son" opens Sound, not an application that merely has those letters. Actions and quick
// settings are never the top hit, so that Enter never does something drastic by surprise.
export const PANEL_TOP_HIT_MIN = 0.9;

// Words people type for a panel, in both languages and without accents; the desktop files only
// have those of the language of the session ("network" finds nothing in French, "affichage" is not
// in the keywords of "Écrans"). Shown as the keyword that found the panel.
const PANEL_WORDS = Object.freeze({
    'gnome-display-panel.desktop': ['affichage', 'display', 'screen', 'resolution', 'monitor', 'moniteur'],
    'gnome-background-panel.desktop': ['fond d ecran', 'fond d\'ecran', 'wallpaper', 'background', 'arriere-plan'],
    'gnome-network-panel.desktop': ['network', 'internet', 'ethernet', 'reseau'],
    'gnome-wifi-panel.desktop': ['wifi', 'wi-fi', 'wireless', 'sans fil'],
    'gnome-sound-panel.desktop': ['sound', 'audio', 'volume', 'speaker', 'haut-parleur', 'microphone', 'micro'],
    'gnome-printers-panel.desktop': ['printer', 'printers', 'print', 'imprimante'],
    'gnome-keyboard-panel.desktop': ['keyboard', 'clavier', 'shortcuts', 'raccourcis'],
    'gnome-mouse-panel.desktop': ['mouse', 'souris', 'touchpad', 'pave tactile'],
    'gnome-power-panel.desktop': ['battery', 'batterie', 'power', 'energie'],
    'gnome-datetime-panel.desktop': ['date', 'time', 'heure', 'clock', 'timezone', 'fuseau horaire'],
    'gnome-region-panel.desktop': ['language', 'langue', 'region', 'pays'],
    'gnome-notifications-panel.desktop': ['notifications', 'alerts', 'alertes'],
    'gnome-online-accounts-panel.desktop': ['accounts', 'comptes'],
    'gnome-default-apps-panel.desktop': ['default apps', 'applications par defaut'],
    'gnome-about-panel.desktop': ['about', 'system info', 'infos systeme'],
    'gnome-universal-access-panel.desktop': ['accessibility', 'accessibilite'],
    'gnome-users-panel.desktop': ['users', 'utilisateurs'],
});

export function panelResults(panels, gettext) {
    if (!Array.isArray(panels))
        return [];
    const results = [];
    for (const panel of panels) {
        if (typeof panel?.id !== 'string' || !PANEL_ID.test(panel.id) || typeof panel.name !== 'string' || panel.name === '')
            continue;
        const keywords = Array.isArray(panel.keywords) ? panel.keywords.filter(keyword => typeof keyword === 'string' && keyword !== '') : [];
        results.push({
            id: `${PANEL_PREFIX}${panel.id}`,
            title: panel.name,
            subtitle: gettext('Settings'),
            icon: panel.icon,
            // The name counts fully, the keywords a little less.
            matchFields: [panel.name, ...[...keywords, ...(PANEL_WORDS[panel.id] ?? [])].map(text => ({text, weight: 0.7, kind: 'keyword'}))],
            closeBeforeActivate: true,
            topHitMin: PANEL_TOP_HIT_MIN,
            data: {kind: 'panel', panel: panel.id},
        });
    }
    return results;
}
