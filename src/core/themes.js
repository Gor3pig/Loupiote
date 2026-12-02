// SPDX-FileCopyrightText: 2026 Luciole contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// The colour themes of the launcher. Pure data and arithmetic: the shell turns a theme into a
// stylesheet, the preferences draw its preview from the same colours.
//
// Every theme fills the same roles:
//   background  the window            surface  the search field and the chips
//   text        names, what is typed  muted    paths, section titles, the help bar
//   accent      the chosen chip, the field's outline, the tint of the chosen row (unless the
//               theme gives a lighter tint of its own, `selection`, as the dark GNOME style does)
//   match       the letters that match the search (bold)
//   border      the window's edge     menu     the menu of actions
//
// Each one is checked for contrast (see CONTRAST_RULES, WCAG 2 formula): text and muted text at
// least 4.5:1 wherever they are drawn; the bold matching letters and the muted text on the chosen
// row at least 3:1, the threshold for bold text and indicators. Where a published palette falls
// short, the colour was moved just enough, and the comment says so.

/** How much of the accent tints the chosen row, over the background. */
export const SELECTION_TINT = 0.18;

/** The text drawn on the accent (the chosen chip): white, or this near-black when it reads better. */
export const ON_ACCENT_DARK = '#1a1a1a';

// The nine accent colours of GNOME (org.gnome.desktop.interface accent-color), as libadwaita
// draws them.
export const GNOME_ACCENTS = Object.freeze({
    blue: '#3584e4',
    teal: '#2190a4',
    green: '#3a944a',
    yellow: '#c88800',
    orange: '#ed5b00',
    red: '#e62d42',
    pink: '#d56199',
    purple: '#9141ac',
    slate: '#6f8396',
});

export const DEFAULT_THEME = 'gnome';

// In the dark GNOME style, how much an accent is lightened to be read as text (blue becomes the
// light blue the launcher has always used for the matching letters).
const DARK_TEXT_LIGHTEN = 0.45;

// variant: 'dark' or 'light' when the name needs it ("Gruvbox", dark), null when the name already
// tells (Catppuccin Mocha).
export const THEMES = Object.freeze([
    // https://github.com/morhetz/gruvbox (MIT): bg, bg1, fg1, fg4, yellow, bright yellow, bg2.
    theme('gruvbox-dark', 'Gruvbox', 'dark', {
        background: '#282828', surface: '#3c3836', text: '#ebdbb2', muted: '#a89984',
        accent: '#d79921', match: '#fabd2f', border: '#504945', menu: '#32302f',
    }),
    theme('gruvbox-light', 'Gruvbox', 'light', {
        background: '#fbf1c7', surface: '#ebdbb2', text: '#3c3836', muted: '#665c54',
        accent: '#076678', match: '#af3a03', border: '#d5c4a1', menu: '#f2e5bc',
    }),
    // https://draculatheme.com/contribute (MIT). Muted text: the published "comment" colour is
    // too faint for text, a lighter grey-blue of the same hue is used instead.
    theme('dracula', 'Dracula', null, {
        background: '#282a36', surface: '#44475a', text: '#f8f8f2', muted: '#a4a9c6',
        accent: '#bd93f9', match: '#ff79c6', border: '#44475a', menu: '#21222c',
    }),
    // https://www.nordtheme.com (MIT): Polar Night, Snow Storm, Frost.
    theme('nord-dark', 'Nord', 'dark', {
        background: '#2e3440', surface: '#3b4252', text: '#eceff4', muted: '#a9b1c1',
        accent: '#88c0d0', match: '#8fbcbb', border: '#434c5e', menu: '#3b4252',
    }),
    // Accent and match: nord10 (#5e81ac) darkened a little, for white text on the chip and the
    // matching letters on the chosen row.
    theme('nord-light', 'Nord', 'light', {
        background: '#eceff4', surface: '#e5e9f0', text: '#2e3440', muted: '#4c566a',
        accent: '#56799c', match: '#5a7da4', border: '#d8dee9', menu: '#e5e9f0',
    }),
    // https://github.com/catppuccin/palette (MIT): base, surface0, text, subtext0, mauve, blue,
    // surface1, mantle.
    theme('catppuccin-mocha', 'Catppuccin Mocha', null, {
        background: '#1e1e2e', surface: '#313244', text: '#cdd6f4', muted: '#a6adc8',
        accent: '#cba6f7', match: '#89b4fa', border: '#45475a', menu: '#181825',
    }),
    theme('catppuccin-latte', 'Catppuccin Latte', null, {
        background: '#eff1f5', surface: '#ccd0da', text: '#4c4f69', muted: '#5c5f77',
        accent: '#8839ef', match: '#1e66f5', border: '#bcc0cc', menu: '#e6e9ef',
    }),
    // https://github.com/folke/tokyonight.nvim (Apache-2.0): night and day.
    theme('tokyonight-night', 'Tokyo Night', null, {
        background: '#1a1b26', surface: '#292e42', text: '#c0caf5', muted: '#a9b1d6',
        accent: '#7aa2f7', match: '#bb9af7', border: '#3b4261', menu: '#16161e',
    }),
    // Day is the faintest published palette: text (#3760bf), muted text (#6172b0), accent
    // (#2e7de9) and match (#9854f1) are all darkened a little to be read on every surface.
    theme('tokyonight-day', 'Tokyo Night Day', null, {
        background: '#e1e2e7', surface: '#d0d5e3', text: '#3253a5', muted: '#4a5b8b',
        accent: '#2e75d9', match: '#8f4de3', border: '#c4c8da', menu: '#d0d5e3',
    }),
    // https://ethanschoonover.com/solarized (MIT): base03, base02, base1, base0, blue, yellow.
    // Text (#93a1a1) and muted text (#839496) lightened a little for the chosen row and the menu.
    theme('solarized-dark', 'Solarized', 'dark', {
        background: '#002b36', surface: '#073642', text: '#95a3a3', muted: '#8b9c9e',
        accent: '#268bd2', match: '#b58900', border: '#0b4553', menu: '#073642',
    }),
    // base3, base2, base01, base00, blue, orange. Text (#586e75) and muted text (#657b83)
    // darkened a little for the field, the chosen row and the menu.
    theme('solarized-light', 'Solarized', 'light', {
        background: '#fdf6e3', surface: '#eee8d5', text: '#51676e', muted: '#566c74',
        accent: '#268bd2', match: '#cb4b16', border: '#e4ddc8', menu: '#eee8d5',
    }),
    // https://github.com/atom/one-dark-syntax (MIT). Muted text (#8b929e) lightened a hair.
    theme('onedark', 'One Dark', null, {
        background: '#282c34', surface: '#3e4451', text: '#abb2bf', muted: '#8c939f',
        accent: '#61afef', match: '#c678dd', border: '#3e4451', menu: '#21252b',
    }),
]);

function theme(id, name, variant, colors) {
    return Object.freeze({id, name, variant, dark: luminance(colors.background) < 0.3, colors: Object.freeze(colors)});
}

/**
 * Which colour must stand out against which, and by how much. `selected` is the chosen row (see
 * selectedColor) and `onAccent` the text on the chosen chip (see onAccentColor).
 */
export const CONTRAST_RULES = Object.freeze([
    {fg: 'text', bg: 'background', min: 4.5},
    {fg: 'text', bg: 'surface', min: 4.5},
    {fg: 'text', bg: 'selected', min: 4.5},
    {fg: 'text', bg: 'menu', min: 4.5},
    {fg: 'muted', bg: 'background', min: 4.5},
    {fg: 'muted', bg: 'menu', min: 4.5},
    {fg: 'muted', bg: 'selected', min: 3},
    {fg: 'match', bg: 'background', min: 3},
    {fg: 'match', bg: 'selected', min: 3},
    {fg: 'onAccent', bg: 'accent', min: 4.5},
]);

/** The theme of an id, else null. */
export function themeById(id) {
    return THEMES.find(t => t.id === id) ?? null;
}

/** The colour of a GNOME accent name; an unknown name gives GNOME's default, blue. */
export function gnomeAccent(name) {
    return Object.hasOwn(GNOME_ACCENTS, name) ? GNOME_ACCENTS[name] : GNOME_ACCENTS.blue;
}

/**
 * The colours of the "GNOME" theme: the launcher's own light or dark style, with GNOME's accent.
 * The accent is darkened as much as white text on it needs. The matching letters and the field's
 * outline start, in the dark style, from the accent lightened as GNOME lightens it for text, and in
 * the light style from the darkened accent; they are then moved until they stand out.
 */
export function gnomeColors(dark, accentName) {
    const base = dark
        ? {background: '#2a2a2d', surface: '#3c3c3f', text: '#f4f4f6', muted: '#b4b3bb', border: '#3f3f42', menu: '#353539'}
        : {background: '#fafafb', surface: '#ececee', text: '#1f1f23', muted: '#5e5c64', border: '#dcdce0', menu: '#ffffff'};
    const accent = moveUntil(gnomeAccent(accentName), '#000000', c => contrastRatio('#ffffff', c) >= 4.5);
    // On a dark window a dark tint barely shows: the chosen row takes the lightened accent there.
    const selection = dark ? mixHex(gnomeAccent(accentName), '#ffffff', DARK_TEXT_LIGHTEN) : accent;
    const selected = mixHex(base.background, selection, SELECTION_TINT);
    const start = dark ? selection : accent;
    const match = moveUntil(start, dark ? '#ffffff' : '#000000',
        c => contrastRatio(c, base.background) >= 3 && contrastRatio(c, selected) >= 3);
    return {...base, accent, match, selection};
}

/** The file name of the accent stylesheet of the GNOME theme, for an accent name and a style. */
export function gnomeAccentSheetName(accentName, dark) {
    const name = Object.hasOwn(GNOME_ACCENTS, accentName) ? accentName : 'blue';
    return `gnome-${name}-${dark ? 'dark' : 'light'}.css`;
}

/**
 * The rules that carry the accent, for colours of a theme: they are loaded over the launcher's own
 * stylesheet (see the themes directory and `make themes`). The chosen row is tinted with the
 * accent let through, so the window's own background shows under it.
 *
 * Each rule names the window first (THEME_SCOPE): with the same selector, the shell keeps the
 * launcher's own rule whatever the order the sheets were loaded in, so the theme's rules are made
 * more specific to win.
 */
export function accentStylesheet(colors) {
    const onAccent = onAccentColor(colors.accent);
    return [
        '/* Generated by `make themes` from src/core/themes.js: do not edit. */',
        `${THEME_SCOPE} .luciole-entry:focus { box-shadow: inset 0 0 0 2px ${colors.match}; }`,
        `${THEME_SCOPE} .luciole-chip:checked { background-color: ${colors.accent}; color: ${onAccent}; }`,
        `${THEME_SCOPE} .luciole-type-chip { background-color: ${colors.accent}; color: ${onAccent}; }`,
        `${THEME_SCOPE} .luciole-row:selected { background-color: ${rgba(colors.selection ?? colors.accent, SELECTION_TINT)}; }`,
        `${THEME_SCOPE} .luciole-row-match { color: ${colors.match}; }`,
        `${THEME_SCOPE} .luciole-row-subtitle-match { color: ${colors.match}; }`,
        `${THEME_SCOPE} .luciole-menu-check { color: ${colors.match}; }`,
        '',
    ].join('\n');
}

/** What every rule of a theme's stylesheet starts with: the launcher's window. */
export const THEME_SCOPE = '.luciole-panel';

/** The class the menu of actions gets when it takes the theme's colours (see themeStylesheet). */
export const THEMED_MENU_CLASS = 'luciole-context-menu-themed';

/** The text of the menu of actions that is muted (its keys, the folder under its title). */
export const MENU_HINT_CLASS = 'luciole-context-hint';

function rgba(hex, alpha) {
    const [r, g, b] = parseHex(hex);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * The whole stylesheet of a fixed theme: every colour of the launcher's window, and the menu of
 * actions when it carries THEMED_MENU_CLASS. Rules name the window first, as in accentStylesheet;
 * the window itself is named inside the overlay that holds it.
 */
export function themeStylesheet(colors) {
    const onAccent = onAccentColor(colors.accent);
    const hover = rgba(colors.text, 0.08);
    const rule = (selector, body) => `${selector} { ${body} }`;
    const inPanel = (selector, body) => rule(`${THEME_SCOPE} ${selector}`, body);
    const inMenu = (selector, body) => rule(`.${THEMED_MENU_CLASS} ${selector}`, body);
    return [
        '/* Generated by `make themes` from src/core/themes.js: do not edit. */',
        rule(`.luciole-overlay ${THEME_SCOPE}`, `border: 1px solid ${colors.border}; background-color: ${colors.background}; color: ${colors.text};`),
        inPanel('.luciole-entry', `background-color: ${colors.surface}; color: ${colors.text};`),
        inPanel('.luciole-entry:focus', `box-shadow: inset 0 0 0 2px ${colors.match};`),
        inPanel('.luciole-entry StLabel.hint-text', `color: ${colors.muted};`),
        inPanel('.luciole-entry-ghost', `color: ${colors.muted};`),
        inPanel('.luciole-entry-icon', `color: ${colors.muted};`),
        inPanel('.luciole-history-hint', `color: ${colors.muted};`),
        inPanel('.luciole-chip', `background-color: ${colors.surface}; color: ${colors.text};`),
        inPanel('.luciole-chip:hover', `background-color: ${mixHex(colors.surface, colors.text, 0.08)};`),
        inPanel('.luciole-chip:checked', `background-color: ${colors.accent}; color: ${onAccent};`),
        inPanel('.luciole-empty-hint', `color: ${colors.muted};`),
        inPanel('.luciole-help-bar', `border-top: 1px solid ${colors.border};`),
        inPanel('.luciole-help-label', `color: ${colors.muted};`),
        inPanel('.luciole-help-key', `color: ${colors.text};`),
        inPanel('.luciole-menu-check', `color: ${colors.match};`),
        inPanel('.luciole-section-title', `color: ${colors.muted};`),
        inPanel('.luciole-row:hover', `background-color: ${hover};`),
        inPanel('.luciole-row:selected', `background-color: ${rgba(colors.selection ?? colors.accent, SELECTION_TINT)};`),
        inPanel('.luciole-row-text', `color: ${colors.text};`),
        inPanel('.luciole-row-match', `color: ${colors.match};`),
        inPanel('.luciole-row-subtitle-match', `color: ${colors.match};`),
        inPanel('.luciole-row-subtitle', `color: ${colors.muted};`),
        inPanel('.luciole-tile-name', `color: ${colors.muted};`),
        // The state of a quick setting: the accent when on, a faint tint of the text when off.
        inPanel('.luciole-row-badge', `background-color: ${rgba(colors.text, 0.12)};`),
        inPanel('.luciole-row-badge-on', `background-color: ${rgba(colors.accent, 0.3)};`),
        inPanel('.luciole-type-chip', `background-color: ${colors.accent}; color: ${onAccent};`),
        // The whole path of a row is a sibling of the window, not inside it: the type makes the rule win over the launcher's own.
        rule('StLabel.luciole-tip', `border: 1px solid ${colors.border}; background-color: ${colors.menu}; color: ${colors.text};`),
        inMenu('.popup-menu-content', `background-color: ${colors.menu}; border: 1px solid ${colors.border};`),
        inMenu('.popup-menu-item', `color: ${colors.text};`),
        inMenu('.popup-menu-item:hover', `color: ${colors.text}; background-color: ${mixHex(colors.menu, colors.text, 0.1)};`),
        inMenu('.popup-menu-item:selected', `color: ${colors.text}; background-color: ${mixHex(colors.menu, colors.text, 0.1)};`),
        inMenu('.popup-menu-item:active', `color: ${colors.text}; background-color: ${mixHex(colors.menu, colors.text, 0.16)};`),
        inMenu('.popup-separator-menu-item-separator', `background-color: ${colors.border};`),
        inMenu(`.${MENU_HINT_CLASS}`, `color: ${colors.muted};`),
        '',
    ].join('\n');
}

/** Every generated stylesheet, as {name: css}: each fixed theme, and the GNOME theme with each accent, light and dark. */
export function generatedStylesheets() {
    const sheets = {};
    for (const t of THEMES)
        sheets[`${t.id}.css`] = themeStylesheet(t.colors);
    for (const accent of Object.keys(GNOME_ACCENTS)) {
        for (const dark of [true, false])
            sheets[gnomeAccentSheetName(accent, dark)] = accentStylesheet(gnomeColors(dark, accent));
    }
    return sheets;
}

/** The chosen row: the accent (or the theme's own tint), SELECTION_TINT of it, over the background. */
export function selectedColor(colors) {
    return mixHex(colors.background, colors.selection ?? colors.accent, SELECTION_TINT);
}

/** White on the accent, or near-black when that reads better. */
export function onAccentColor(accent) {
    return contrastRatio('#ffffff', accent) >= contrastRatio(ON_ACCENT_DARK, accent) ? '#ffffff' : ON_ACCENT_DARK;
}

/** The rules a set of colours breaks: [{fg, bg, ratio, min}], empty when it reads well everywhere. */
export function contrastFailures(colors) {
    const all = {...colors, selected: selectedColor(colors), onAccent: onAccentColor(colors.accent)};
    return CONTRAST_RULES
        .map(rule => ({...rule, ratio: contrastRatio(all[rule.fg], all[rule.bg])}))
        .filter(result => !(result.ratio >= result.min));
}

/** "#rrggbb" as [r, g, b] (0 to 255); anything else throws. */
export function parseHex(hex) {
    if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex))
        throw new TypeError(`not a colour: ${hex}`);
    return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
}

function toHex(channels) {
    return `#${channels.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
}

/** `a` moved toward `b` by t (0: a, 1: b). */
export function mixHex(a, b, t) {
    const from = parseHex(a);
    const to = parseHex(b);
    return toHex(from.map((v, i) => v + (to[i] - v) * t));
}

/** Relative luminance (WCAG 2). */
export function luminance(hex) {
    const [r, g, b] = parseHex(hex).map(v => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast ratio of two colours (WCAG 2), from 1 to 21. */
export function contrastRatio(a, b) {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// Moves a colour toward another by steps of 1 % until `good` holds (at worst, all the way).
function moveUntil(color, toward, good) {
    for (let step = 0; step <= 100; step++) {
        const candidate = mixHex(color, toward, step / 100);
        if (good(candidate))
            return candidate;
    }
    return toward;
}
