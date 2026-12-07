// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

import {ExtensionPreferences, gettext as _, pgettext} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {DEFAULT_INDICATOR_ICON, INDICATOR_ICONS, indicatorIconId} from './core/indicator-icon.js';
import {MAX_NAME_LENGTH, aliasKey, appItShadows, readAliases, withAlias, withoutAlias} from './core/aliases.js';
import {OPACITY_MAX, OPACITY_MIN} from './core/appearance.js';
import {MAX_FILE_BYTES, SPEC, exportSettings, parseImport} from './core/settings-transfer.js';
import {helpUrl} from './core/help-url.js';
import {chooseTerminal, parseTerminalList} from './core/terminal.js';
import {DEFAULT_THEME, THEMES, gnomeColors, onAccentColor, parseHex, selectedColor, themeById} from './core/themes.js';
import {MAX_LIST_BYTES, listFiles, usableInstalledTerminals} from './providers/terminals.js';

// The icon shipped next to the code (see `make icon`).
const ICON_FILE = 'loupiote-128x128.png';

// Schemas whose shortcuts could collide with ours.
const SHORTCUT_SCHEMAS = [
    'org.gnome.desktop.wm.keybindings',
    'org.gnome.shell.keybindings',
    'org.gnome.settings-daemon.plugins.media-keys',
    'org.gnome.mutter.keybindings',
];

const PROVIDERS = [
    {id: 'apps', title: () => _('Applications'), subtitle: () => _('Installed applications, by name, initials or keyword')},
    {id: 'files', title: () => _('Files'), subtitle: () => _('Found by name in the index of GNOME')},
    {id: 'content', title: () => _('Text in Files'), subtitle: () => _('Also finds a document by a word in its content')},
    {id: 'folders', title: () => _('Folders'), subtitle: () => _('Found by name; Enter opens them in your file manager')},
    {id: 'calc', title: () => _('Calculator'), subtitle: () => _('Calculations, conversions, dates and time zones')},
    {id: 'system', title: () => _('System'), subtitle: () => _('Actions, Settings panels and quick settings')},
    {id: 'emoji', title: () => _('Emoji and Symbols'), subtitle: () => _('After “:”, for example “:heart”')},
];

/** Which GNOME shortcut already uses this accelerator, if any ("schema key"). */
function findShortcutConflict(accelerator) {
    const [ok, keyval, mods] = Gtk.accelerator_parse(accelerator);
    if (!ok)
        return null;
    const source = Gio.SettingsSchemaSource.get_default();
    for (const schemaId of SHORTCUT_SCHEMAS) {
        const schema = source.lookup(schemaId, true);
        if (!schema)
            continue;
        const settings = new Gio.Settings({settings_schema: schema});
        for (const key of schema.list_keys()) {
            if (schema.get_key(key).get_value_type().dup_string() !== 'as')
                continue;
            for (const other of settings.get_strv(key)) {
                const [otherOk, otherKey, otherMods] = Gtk.accelerator_parse(other);
                if (otherOk && otherKey === keyval && otherMods === mods)
                    return key;
            }
        }
    }
    return null;
}

function setColor(cr, hex) {
    const [r, g, b] = parseHex(hex);
    cr.setSourceRGB(r / 255, g / 255, b / 255);
}

function roundedRect(cr, x, y, w, h, r) {
    cr.newSubPath();
    cr.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    cr.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    cr.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    cr.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI);
    cr.closePath();
}

// A small picture of the launcher in a theme's colours: the field with its outline, a chip, the
// chosen row, another row, and their text, drawn as bars.
function drawPreview(cr, width, height, colors) {
    const pad = width * 0.06;
    const inner = width - 2 * pad;
    setColor(cr, colors.border);
    roundedRect(cr, 0, 0, width, height, 9);
    cr.fill();
    setColor(cr, colors.background);
    roundedRect(cr, 1, 1, width - 2, height - 2, 8);
    cr.fill();
    const row = height * 0.17;
    // The field, outlined with the accent.
    setColor(cr, colors.match);
    roundedRect(cr, pad, pad, inner, row, 4);
    cr.fill();
    setColor(cr, colors.surface);
    roundedRect(cr, pad + 1.5, pad + 1.5, inner - 3, row - 3, 3);
    cr.fill();
    // The chosen chip, and a muted section title.
    const chipsY = pad + row + height * 0.06;
    setColor(cr, colors.accent);
    roundedRect(cr, pad, chipsY, inner * 0.22, row * 0.7, row * 0.35);
    cr.fill();
    setColor(cr, onAccentColor(colors.accent));
    cr.rectangle(pad + inner * 0.06, chipsY + row * 0.3, inner * 0.1, row * 0.12);
    cr.fill();
    setColor(cr, colors.surface);
    roundedRect(cr, pad + inner * 0.26, chipsY, inner * 0.22, row * 0.7, row * 0.35);
    cr.fill();
    // The chosen row with its name (the matching letters first), then another row.
    const rowY = chipsY + row * 0.7 + height * 0.07;
    setColor(cr, selectedColor(colors));
    roundedRect(cr, pad, rowY, inner, row * 1.25, 4);
    cr.fill();
    setColor(cr, colors.match);
    cr.rectangle(pad + inner * 0.05, rowY + row * 0.3, inner * 0.18, row * 0.22);
    cr.fill();
    setColor(cr, colors.text);
    cr.rectangle(pad + inner * 0.24, rowY + row * 0.3, inner * 0.3, row * 0.22);
    cr.fill();
    setColor(cr, colors.muted);
    cr.rectangle(pad + inner * 0.05, rowY + row * 0.75, inner * 0.36, row * 0.16);
    cr.fill();
    const otherY = rowY + row * 1.25 + height * 0.04;
    setColor(cr, colors.text);
    cr.rectangle(pad + inner * 0.05, otherY + row * 0.3, inner * 0.42, row * 0.22);
    cr.fill();
    setColor(cr, colors.muted);
    cr.rectangle(pad + inner * 0.05, otherY + row * 0.75, inner * 0.3, row * 0.16);
    cr.fill();
}

// A theme's preview, ringed and ticked with `ring` (a Gdk.RGBA) when it is the one chosen.
const RING = 3;
function drawChoice(cr, width, height, colors, ring) {
    const inset = RING + 2;
    cr.save();
    cr.translate(inset, inset);
    drawPreview(cr, width - 2 * inset, height - 2 * inset, colors);
    cr.restore();
    if (!ring)
        return;
    cr.setSourceRGBA(ring.red, ring.green, ring.blue, 1);
    cr.setLineWidth(RING);
    roundedRect(cr, RING / 2, RING / 2, width - RING, height - RING, 12);
    cr.stroke();
    // The tick, in a disc of the same colour, at the top right corner.
    const r = 10;
    const cx = width - r - 1;
    const cy = r + 1;
    cr.arc(cx, cy, r, 0, 2 * Math.PI);
    cr.fill();
    cr.setSourceRGB(1, 1, 1);
    cr.setLineWidth(2);
    cr.moveTo(cx - 4.5, cy + 0.5);
    cr.lineTo(cx - 1.5, cy + 3.5);
    cr.lineTo(cx + 4.5, cy - 3);
    cr.stroke();
}

/** A shortcut must include a modifier (or be a function key), or it would break typing. */
function isUsableShortcut(keyval, mods) {
    const isFunctionKey = keyval >= Gdk.KEY_F1 && keyval <= Gdk.KEY_F12;
    return mods !== 0 || isFunctionKey;
}

// The terminals the system prefers, in order, read at once: the preferences run in their own
// process, where reading a few small files is fine (the shell reads them without blocking, see
// preferredTerminals).
function preferredTerminalsNow() {
    const ids = [];
    for (const file of listFiles()) {
        let text;
        try {
            const bytes = file.load_contents(null)[1];
            text = bytes.length <= MAX_LIST_BYTES ? new TextDecoder().decode(bytes) : '';
        } catch {
            continue;
        }
        for (const id of parseTerminalList(text)) {
            if (!ids.includes(id))
                ids.push(id);
        }
    }
    return ids;
}

// The "selected" state of an accessible: GTK reads it as an integer, since it may also be
// "undefined"; a boolean is refused (a critical line in the journal) and read as not selected.
function selectedState(on) {
    const value = new GObject.Value();
    value.init(GObject.TYPE_INT);
    value.set_int(on ? 1 : 0);
    return value;
}

export default class LoupioteExtensionPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        // Keep the settings object alive as long as the window.
        window._settings = settings;
        window.set_default_size(640, 720);
        window.add(this._generalPage(window, settings));
        window.add(this._appearancePage(settings));
        window.add(this._searchPage(window, settings));
    }

    // The icon, the name and one line, centred above the settings. Without the icon file (a local
    // run that did not copy it) the name and the line are shown alone.
    _headerGroup() {
        const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 6, halign: Gtk.Align.CENTER, margin_top: 6, margin_bottom: 6});
        const file = Gio.File.new_for_path(GLib.build_filenamev([this.path, ICON_FILE]));
        if (file.query_exists(null)) {
            const picture = Gtk.Picture.new_for_file(file);
            picture.set_can_shrink(true);
            picture.set_content_fit(Gtk.ContentFit.CONTAIN);
            picture.set_size_request(96, 96);
            picture.set_halign(Gtk.Align.CENTER);
            picture.set_accessible_role?.(Gtk.AccessibleRole.IMG);
            picture.set_alternative_text(_('Loupiote icon: a magnifying glass with a spark'));
            box.append(picture);
        }
        box.append(new Gtk.Label({label: 'Loupiote', css_classes: ['title-1']}));
        box.append(new Gtk.Label({label: _('A search launcher for GNOME'), css_classes: ['dim-label']}));
        const group = new Adw.PreferencesGroup();
        group.add(box);
        return group;
    }

    _backdropRow(settings) {
        const levels = ['none', 'light', 'standard'];
        const row = new Adw.ComboRow({
            title: _('Backdrop'),
            subtitle: _('Dims the rest of the screen while Loupiote is open'),
            model: Gtk.StringList.new([_('None'), _('Light'), _('Standard')]),
        });
        row.selected = Math.max(0, levels.indexOf(settings.get_string('backdrop')));
        row.connect('notify::selected', () => {
            settings.set_string('backdrop', levels[row.selected] ?? 'none');
        });
        return row;
    }

    _blurStrengthRow(settings) {
        const strengths = ['light', 'medium', 'strong'];
        const row = new Adw.ComboRow({
            title: _('Blur Strength'),
            model: Gtk.StringList.new([_('Light'), _('Medium'), _('Strong')]),
        });
        const sync = () => {
            row.selected = Math.max(0, strengths.indexOf(settings.get_string('blur-strength')));
        };
        row.connect('notify::selected', () => {
            const value = strengths[row.selected] ?? 'medium';
            if (value !== settings.get_string('blur-strength'))
                settings.set_string('blur-strength', value);
        });
        settings.connect('changed::blur-strength', sync);
        sync();
        return row;
    }

    // The icon of the button in the top bar, one of a short list.
    _indicatorIconRow(settings) {
        const ids = Object.keys(INDICATOR_ICONS);
        const labels = {
            search: _('Magnifier'), loupiote: _('Loupiote'), bulb: _('Light Bulb'), sparks: _('Sparks'), eye: _('Eye'),
            target: _('Target'), bolt: _('Lightning Bolt'), compass: _('Compass'), flipped: _('Flipped Magnifier'),
        };
        const row = new Adw.ComboRow({
            title: _('Top Bar Icon'),
            model: Gtk.StringList.new(ids.map(id => labels[id])),
        });
        const sync = () => {
            row.selected = Math.max(0, ids.indexOf(indicatorIconId(settings.get_string('indicator-icon'))));
        };
        row.connect('notify::selected', () => {
            const value = ids[row.selected] ?? DEFAULT_INDICATOR_ICON;
            if (value !== settings.get_string('indicator-icon'))
                settings.set_string('indicator-icon', value);
        });
        settings.connect('changed::indicator-icon', sync);
        sync();
        return row;
    }

    _openClickRow(settings) {
        const modes = ['single', 'double'];
        const row = new Adw.ComboRow({
            title: _('Open a Result'),
            subtitle: _('With the mouse. Enter always opens the chosen result'),
            model: Gtk.StringList.new([_('With a Single Click'), _('With a Double Click')]),
        });
        row.selected = Math.max(0, modes.indexOf(settings.get_string('open-click')));
        row.connect('notify::selected', () => {
            settings.set_string('open-click', modes[row.selected] ?? 'single');
        });
        return row;
    }

    // The terminal of "Open in…": automatic (it says which one it takes), or one of those installed
    // that can open in a folder. A choice uninstalled since shows as automatic, which it then is.
    _terminalRow(settings) {
        let usable = [];
        let automatic = null;
        try {
            usable = usableInstalledTerminals();
            automatic = chooseTerminal(usable, '', preferredTerminalsNow());
        } catch (error) {
            console.error(`[Loupiote] listing the terminals failed: ${error.message}`);
        }
        const automaticLabel = automatic ? _('Automatic (%s)').replace('%s', () => automatic.name) : _('Automatic');
        const ids = ['', ...usable.map(terminal => terminal.id)];
        const row = new Adw.ComboRow({
            title: _('Terminal'),
            subtitle: _('For “Open in…” on a folder or a file'),
            model: Gtk.StringList.new([automaticLabel, ...usable.map(terminal => terminal.name)]),
        });
        row.selected = Math.max(0, ids.indexOf(settings.get_string('terminal')));
        // Set once the row shows the current choice: only a choice made here is saved.
        row.connect('notify::selected', () => settings.set_string('terminal', ids[row.selected] ?? ''));
        return row;
    }

    _timerSoundRow(settings) {
        const row = new Adw.SwitchRow({
            title: _('Timer Sound'),
            subtitle: _('Rings with the notification when a timer ends. No effect when event sounds are off in GNOME'),
        });
        settings.bind('timer-sound', row, 'active', Gio.SettingsBindFlags.DEFAULT);
        return row;
    }

    _pathTipRow(settings) {
        const row = new Adw.SwitchRow({
            title: _('Path Tip'),
            subtitle: _('Shows the whole path next to the pointer when a folder is shortened and the pointer stays still on the result'),
        });
        settings.bind('path-tip', row, 'active', Gio.SettingsBindFlags.DEFAULT);
        return row;
    }

    _animationsRow(settings) {
        const row = new Adw.SwitchRow({
            title: _('Animations'),
            subtitle: _('Opening, closing and the list growing. No effect when animations are off in GNOME'),
        });
        settings.bind('animations', row, 'active', Gio.SettingsBindFlags.DEFAULT);
        return row;
    }

    // How Loupiote is opened and how it behaves.
    _generalPage(window, settings) {
        const page = new Adw.PreferencesPage({title: _('General'), icon_name: 'preferences-system-symbolic'});

        page.add(this._headerGroup());

        const helpGroup = new Adw.PreferencesGroup();
        const help = new Adw.ActionRow({
            title: _('User Guide'),
            subtitle: _('Opens the guide in your browser'),
            activatable: true,
        });
        help.add_suffix(new Gtk.Image({icon_name: 'adw-external-link-symbolic'}));
        help.connect('activated', () => {
            try {
                Gtk.show_uri(window, helpUrl(GLib.get_language_names()), Gdk.CURRENT_TIME);
            } catch (error) {
                console.error(`Loupiote: could not open the guide: ${error.message}`);
            }
        });
        helpGroup.add(help);
        page.add(helpGroup);

        const shortcutGroup = new Adw.PreferencesGroup({title: _('Shortcut and Top Bar')});
        shortcutGroup.add(this._shortcutRow(window, settings));
        const topBar = new Adw.SwitchRow({
            title: _('Magnifier in the Top Bar'),
            subtitle: _('A click opens Loupiote, a right click offers its preferences and the guide'),
        });
        settings.bind('show-indicator', topBar, 'active', Gio.SettingsBindFlags.DEFAULT);
        shortcutGroup.add(topBar);
        const iconRow = this._indicatorIconRow(settings);
        settings.bind('show-indicator', iconRow, 'sensitive', Gio.SettingsBindFlags.GET);
        shortcutGroup.add(iconRow);
        page.add(shortcutGroup);

        const behaviorGroup = new Adw.PreferencesGroup({title: _('Behavior')});
        behaviorGroup.add(this._openClickRow(settings));
        const maxResults = new Adw.SpinRow({
            title: _('Results per Source'),
            subtitle: _('How many results each source shows at most'),
            adjustment: new Gtk.Adjustment({lower: 3, upper: 30, step_increment: 1, page_increment: 5}),
        });
        settings.bind('max-results', maxResults, 'value', Gio.SettingsBindFlags.DEFAULT);
        behaviorGroup.add(maxResults);
        behaviorGroup.add(this._terminalRow(settings));
        behaviorGroup.add(this._timerSoundRow(settings));
        behaviorGroup.add(this._pathTipRow(settings));
        page.add(behaviorGroup);

        const advanced = new Adw.PreferencesGroup({title: _('Advanced')});
        const debug = new Adw.SwitchRow({
            title: _('Log Timings'),
            subtitle: _('Writes debug messages to the system journal'),
        });
        settings.bind('debug-timings', debug, 'active', Gio.SettingsBindFlags.DEFAULT);
        advanced.add(debug);
        page.add(advanced);
        page.add(this._backupGroup(window, settings));
        return page;
    }

    // Saving the settings to a file, and restoring them from one: to keep them or to carry them to another computer.
    _backupGroup(window, settings) {
        const group = new Adw.PreferencesGroup({
            title: _('Backup'),
            description: _('Save the settings to a file, or restore them from one. The history and what was learned are never included.'),
        });
        const toast = title => window.add_toast(new Adw.Toast({title}));
        const filters = () => {
            const filter = new Gtk.FileFilter({name: _('Loupiote settings')});
            filter.add_suffix('json');
            const list = new Gio.ListStore({item_type: Gtk.FileFilter});
            list.append(filter);
            return list;
        };

        const save = new Adw.ButtonRow({title: _('Export Settings…')});
        save.connect('activated', () => {
            const dialog = new Gtk.FileDialog({title: _('Export Settings'), initial_name: 'loupiote-settings.json', filters: filters()});
            dialog.save(window, null, (source, result) => {
                let file;
                try {
                    file = source.save_finish(result);
                } catch {
                    // The dialog was closed without a choice: nothing to do.
                    return;
                }
                try {
                    const text = exportSettings(key => settings.get_value(key).deepUnpack());
                    file.replace_contents(new TextEncoder().encode(text), null, false,
                        Gio.FileCreateFlags.REPLACE_DESTINATION | Gio.FileCreateFlags.PRIVATE, null);
                    toast(_('Settings exported'));
                } catch (error) {
                    console.warn(`Loupiote: the settings could not be exported: ${error.message}`);
                    toast(_('The settings could not be saved to this file'));
                }
            });
        });
        group.add(save);

        const load = new Adw.ButtonRow({title: _('Import Settings…')});
        load.connect('activated', () => {
            const dialog = new Gtk.FileDialog({title: _('Import Settings'), filters: filters()});
            dialog.open(window, null, (source, result) => {
                let file;
                try {
                    file = source.open_finish(result);
                } catch {
                    return;
                }
                this._offerImport(window, settings, file, toast);
            });
        });
        group.add(load);
        return group;
    }

    // Reads the file chosen, says what is wrong with it or what it would change, and applies it once the user agrees.
    _offerImport(window, settings, file, toast) {
        let text;
        try {
            const size = file.query_info('standard::size', Gio.FileQueryInfoFlags.NONE, null).get_size();
            if (size > MAX_FILE_BYTES) {
                toast(_('This file is too big to be a settings file'));
                return;
            }
            const [, bytes] = file.load_contents(null);
            text = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
        } catch (error) {
            console.warn(`Loupiote: the settings file could not be read: ${error.message}`);
            toast(_('This file could not be read'));
            return;
        }
        const parsed = parseImport(text);
        if (!parsed.ok) {
            const says = {
                size: _('This file is too big to be a settings file'),
                json: _('This is not a Loupiote settings file'),
                format: _('This is not a Loupiote settings file'),
                version: _('This file comes from another version of Loupiote'),
                empty: _('This file holds no setting'),
                key: _('This file holds a setting that does not exist: %s').format(parsed.key ?? ''),
                value: _('This file holds a value that is not valid: %s').format(parsed.key ?? ''),
            };
            toast(says[parsed.reason] ?? _('This is not a Loupiote settings file'));
            return;
        }
        const keys = Object.keys(parsed.values);
        const dialog = new Adw.AlertDialog({
            heading: _('Import These Settings?'),
            body: _('%d settings of this computer will be replaced by those of the file. The others stay as they are.').format(keys.length),
        });
        dialog.add_response('cancel', _('Cancel'));
        dialog.add_response('import', _('Import'));
        dialog.set_response_appearance('import', Adw.ResponseAppearance.SUGGESTED);
        dialog.set_default_response('cancel');
        dialog.set_close_response('cancel');
        dialog.choose(window, null, (source, result) => {
            if (source.choose_finish(result) !== 'import')
                return;
            try {
                // All together or not at all: the settings are written once, at the end.
                settings.delay();
                for (const key of keys) {
                    if (!settings.set_value(key, new GLib.Variant(SPEC[key].type, parsed.values[key])))
                        throw new Error(`${key} was refused`);
                }
                settings.apply();
                toast(_('Settings imported'));
            } catch (error) {
                settings.revert();
                console.warn(`Loupiote: the settings could not be imported: ${error.message}`);
                toast(_('The settings could not be imported'));
            }
        });
    }

    // How the window looks: its colours, how see-through it is, the dimming around it.
    _appearancePage(settings) {
        const page = new Adw.PreferencesPage({title: _('Appearance'), icon_name: 'preferences-desktop-appearance-symbolic'});

        const themeGroup = new Adw.PreferencesGroup({
            title: _('Theme'),
            description: _('The colors of the window and of its menu of actions. “GNOME” follows the light or dark style of GNOME and its accent color.'),
        });
        themeGroup.add(this._themeGrid(settings));
        page.add(themeGroup);

        const lookGroup = new Adw.PreferencesGroup({title: _('Transparency')});
        lookGroup.add(this._opacityRow(settings));
        const blur = new Adw.SwitchRow({
            title: _('Blur the Background'),
            subtitle: _('Makes the text easier to read through the window. May slow down a modest computer'),
        });
        settings.bind('background-blur', blur, 'active', Gio.SettingsBindFlags.DEFAULT);
        const strength = this._blurStrengthRow(settings);
        // Nothing shows through a fully opaque window: there is nothing to blur. The strength only
        // matters once the blur is on.
        const syncBlur = () => {
            blur.sensitive = settings.get_int('panel-opacity') < OPACITY_MAX;
            strength.sensitive = blur.sensitive && settings.get_boolean('background-blur');
        };
        settings.connect('changed::panel-opacity', syncBlur);
        settings.connect('changed::background-blur', syncBlur);
        syncBlur();
        lookGroup.add(blur);
        lookGroup.add(strength);
        const menu = new Adw.SwitchRow({
            title: _('Transparent Menu of Actions'),
            subtitle: _('As the window, when it is blurred: its transparency and its blur. Otherwise the menu is opaque'),
        });
        settings.bind('menu-transparency', menu, 'active', Gio.SettingsBindFlags.DEFAULT);
        lookGroup.add(menu);
        page.add(lookGroup);

        const windowGroup = new Adw.PreferencesGroup({title: _('Window')});
        windowGroup.add(this._backdropRow(settings));
        windowGroup.add(this._animationsRow(settings));
        page.add(windowGroup);

        return page;
    }

    // The name of a theme as the grid shows it ("Gruvbox Dark"); null is GNOME's.
    _themeTitle(theme) {
        if (!theme)
            return _('GNOME');
        if (theme.variant === 'dark') {
            // Translators: %s is the name of a colour theme, such as Gruvbox
            return _('%s Dark').format(theme.name);
        }
        if (theme.variant === 'light') {
            // Translators: %s is the name of a colour theme, such as Gruvbox
            return _('%s Light').format(theme.name);
        }
        return theme.name;
    }

    // One preview per theme, drawn from the colours of src/core/themes.js. A theme is chosen by a
    // click, Enter or Space; moving the keyboard across the grid chooses nothing. The one chosen is
    // ringed with the accent colour and ticked. GNOME's preview follows GNOME's style and accent
    // colour, as the theme does.
    _themeGrid(settings) {
        const grid = new Gtk.FlowBox({
            selection_mode: Gtk.SelectionMode.NONE,
            activate_on_single_click: true,
            homogeneous: true,
            min_children_per_line: 2,
            max_children_per_line: 3,
            column_spacing: 6,
            row_spacing: 6,
            margin_top: 6,
        });
        grid.update_property([Gtk.AccessibleProperty.LABEL], [_('Theme')]);
        const style = Adw.StyleManager.get_default();
        const desktop = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        // Kept alive as long as the grid.
        grid._desktopSettings = desktop;
        const gnomeColorsNow = () => gnomeColors(style.dark, desktop.get_string('accent-color'));
        const chosen = () => {
            const id = settings.get_string('theme');
            return id === DEFAULT_THEME || themeById(id) ? id : DEFAULT_THEME;
        };

        const entries = [];
        for (const theme of [null, ...THEMES]) {
            const id = theme?.id ?? DEFAULT_THEME;
            const preview = new Gtk.DrawingArea({content_width: 156, content_height: 98});
            preview.set_draw_func((_area, cr, width, height) => {
                drawChoice(cr, width, height, theme ? theme.colors : gnomeColorsNow(),
                    id === chosen() ? style.get_accent_color_rgba() : null);
                cr.$dispose();
            });
            const title = this._themeTitle(theme);
            const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 4, margin_top: 4, margin_bottom: 4, margin_start: 4, margin_end: 4});
            box.append(preview);
            box.append(new Gtk.Label({label: title, ellipsize: Pango.EllipsizeMode.END, css_classes: ['caption']}));
            const child = new Gtk.FlowBoxChild({child: box});
            child.update_property([Gtk.AccessibleProperty.LABEL], [title]);
            grid.append(child);
            entries.push({id, child, preview});
        }

        const sync = () => {
            for (const {id, child, preview} of entries) {
                child.update_state([Gtk.AccessibleState.SELECTED], [selectedState(id === chosen())]);
                preview.queue_draw();
            }
        };
        grid.connect('child-activated', (_grid, child) => {
            const entry = entries.find(e => e.child === child);
            if (entry && entry.id !== settings.get_string('theme'))
                settings.set_string('theme', entry.id);
        });
        // Followed while the grid is on screen only: the style manager is one for the whole process,
        // which outlives a closed window, and would keep calling it (and keep it alive) otherwise.
        let watches = [];
        grid.connect('realize', () => {
            if (watches.length > 0)
                return;
            watches = [
                [settings, settings.connect('changed::theme', sync)],
                [style, style.connect('notify::dark', sync)],
                [style, style.connect('notify::accent-color', sync)],
                [desktop, desktop.connect('changed::accent-color', sync)],
            ];
            sync();
        });
        grid.connect('unrealize', () => {
            for (const [object, id] of watches)
                object.disconnect(id);
            watches = [];
        });
        sync();
        return grid;
    }

    // Opacity in steps of 5, from 60 to 100 percent.
    _opacityRow(settings) {
        const row = new Adw.ActionRow({
            title: _('Opacity'),
            subtitle: _('The background only: the text and the icons stay sharp. Below 80 %, turn on “Blur the Background” to keep the text easy to read'),
        });
        const adjustment = new Gtk.Adjustment({lower: OPACITY_MIN, upper: OPACITY_MAX, step_increment: 5, page_increment: 10});
        const scale = new Gtk.Scale({adjustment, draw_value: false, hexpand: true, width_request: 160, valign: Gtk.Align.CENTER});
        scale.update_property([Gtk.AccessibleProperty.LABEL], [_('Opacity')]);
        const value = new Gtk.Label({width_chars: 5, xalign: 1, css_classes: ['dim-label', 'numeric']});
        const show = () => {
            const percent = settings.get_int('panel-opacity');
            if (Math.round(adjustment.value) !== percent)
                adjustment.value = percent;
            // Translators: an opacity in percent, such as "75 %"
            value.label = _('%d %%').format(percent);
        };
        adjustment.connect('value-changed', () => {
            const percent = Math.round(adjustment.value / 5) * 5;
            if (percent !== settings.get_int('panel-opacity'))
                settings.set_int('panel-opacity', percent);
            else if (adjustment.value !== percent)
                adjustment.value = percent;
        });
        settings.connect('changed::panel-opacity', show);
        show();
        row.add_suffix(scale);
        row.add_suffix(value);
        return row;
    }

    _historyGroup(settings) {
        const group = new Adw.PreferencesGroup({
            title: _('History'),
            description: _('Loupiote remembers which results you open and the searches that led to them, only on this computer.'),
        });
        const remember = new Adw.SwitchRow({
            title: _('Remember Searches'),
            subtitle: _('Lets the up arrow bring back a previous search. Turning this off erases them'),
        });
        settings.bind('remember-queries', remember, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(remember);
        const resume = new Adw.SwitchRow({
            title: _('Resume the Last Search'),
            subtitle: _('Opening the window again within two minutes brings back the search you left. Kept in memory only, forgotten when the session is locked'),
        });
        settings.bind('resume-last-search', resume, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(resume);
        const learn = new Adw.SwitchRow({
            title: _('Learn From My Choices'),
            subtitle: _('A result chosen twice for the same search comes first among results that match equally well. Nothing is added or hidden. Turning this off erases what was learned'),
        });
        settings.bind('learn-choices', learn, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(learn);
        const clear = new Adw.ButtonRow({title: _('Clear History'), css_classes: ['destructive-action']});
        clear.connect('activated', () => {
            settings.set_int('history-generation', settings.get_int('history-generation') + 1);
        });
        group.add(clear);
        return group;
    }

    _shortcutRow(window, settings) {
        const row = new Adw.ActionRow({title: _('Open Loupiote')});
        const label = new Gtk.ShortcutLabel({
            valign: Gtk.Align.CENTER,
            disabled_text: _('Disabled'),
        });
        const refresh = () => {
            const [accelerator] = settings.get_strv('toggle-shortcut');
            label.accelerator = accelerator ?? '';
            const conflict = accelerator ? findShortcutConflict(accelerator) : null;
            // Translators: %s is the name of another GNOME shortcut
            row.subtitle = conflict === null ? '' : _('Already used by the GNOME shortcut “%s”').format(conflict);
        };
        const change = new Gtk.Button({label: _('Change…'), valign: Gtk.Align.CENTER});
        change.connect('clicked', () => this._captureShortcut(window, settings));
        row.add_suffix(label);
        row.add_suffix(change);
        settings.connect('changed::toggle-shortcut', refresh);
        refresh();
        return row;
    }

    _captureShortcut(window, settings) {
        const dialog = new Adw.AlertDialog({
            heading: _('Set Shortcut'),
            body: _('Press the new shortcut. Escape cancels, Backspace disables the shortcut.'),
        });
        dialog.add_response('cancel', _('Cancel'));
        dialog.set_close_response('cancel');

        const keys = new Gtk.EventControllerKey();
        keys.connect('key-pressed', (_controller, keyval, _keycode, state) => {
            const mods = state & Gtk.accelerator_get_default_mod_mask();
            if (keyval === Gdk.KEY_Escape && mods === 0) {
                dialog.close();
            } else if (keyval === Gdk.KEY_BackSpace && mods === 0) {
                settings.set_strv('toggle-shortcut', []);
                dialog.close();
            } else if (isUsableShortcut(keyval, mods) && !this._isModifierKey(keyval)) {
                settings.set_strv('toggle-shortcut', [Gtk.accelerator_name(keyval, mods)]);
                dialog.close();
            }
            return Gdk.EVENT_STOP;
        });
        dialog.add_controller(keys);
        dialog.present(window);
    }

    _isModifierKey(keyval) {
        return [
            Gdk.KEY_Shift_L, Gdk.KEY_Shift_R, Gdk.KEY_Control_L, Gdk.KEY_Control_R,
            Gdk.KEY_Alt_L, Gdk.KEY_Alt_R, Gdk.KEY_Super_L, Gdk.KEY_Super_R,
            Gdk.KEY_Meta_L, Gdk.KEY_Meta_R, Gdk.KEY_ISO_Level3_Shift,
        ].includes(keyval);
    }

    // What Loupiote searches, what it leaves out, and what it remembers.
    _searchPage(window, settings) {
        // Translators: the name of the preferences page about searching (a noun)
        const page = new Adw.PreferencesPage({title: pgettext('preferences page', 'Search'), icon_name: 'system-search-symbolic'});

        const providers = new Adw.PreferencesGroup({
            title: _('Sources'),
            description: _('What Loupiote searches.'),
        });
        for (const provider of PROVIDERS) {
            const row = new Adw.SwitchRow({title: provider.title(), ...provider.subtitle ? {subtitle: provider.subtitle()} : {}});
            const sync = () => {
                row.active = settings.get_strv('providers-enabled').includes(provider.id);
            };
            sync();
            row.connect('notify::active', () => {
                const enabled = settings.get_strv('providers-enabled').filter(id => id !== provider.id);
                if (row.active)
                    enabled.push(provider.id);
                // Keep the order the sources are declared in.
                const ordered = PROVIDERS.map(p => p.id).filter(id => enabled.includes(id));
                if (ordered.join() !== settings.get_strv('providers-enabled').join())
                    settings.set_strv('providers-enabled', ordered);
            });
            settings.connect('changed::providers-enabled', sync);
            providers.add(row);
        }
        page.add(providers);
        page.add(this._aliasesGroup(window, settings));

        page.add(this._listGroup(window, settings, 'excluded-folders', {
            title: _('Excluded Folders'),
            description: _('Files in these folders are never shown. A name such as “node_modules” excludes every folder with that name; hidden files are always left out.'),
            addLabel: _('Add Folder…'),
            pick: callback => this._pickFolder(window, callback),
        }));
        page.add(this._listGroup(window, settings, 'excluded-types', {
            title: _('Excluded File Types'),
            description: _('Files with these extensions are never shown, for example “tmp” or “.log”.'),
            addLabel: _('Add Type'),
            entry: true,
        }));
        const details = new Adw.PreferencesGroup({
            title: _('File Details'),
            description: _('Shown on the right of a file or folder result'),
        });
        for (const [key, title, subtitle] of [['show-file-date', _('Date')], ['show-file-size', _('Size')],
            ['show-thumbnails', _('Thumbnails'), _('Of images and PDF files, once GNOME has made them')]]) {
            const row = new Adw.SwitchRow({title, ...subtitle ? {subtitle} : {}});
            settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
            details.add(row);
        }
        page.add(details);
        page.add(this._historyGroup(settings));
        return page;
    }

    // The aliases kept in a setting: the list, each with a remove button, and a row that unfolds to add one.
    _aliasesGroup(window, settings) {
        const group = new Adw.PreferencesGroup({
            title: _('Aliases'),
            description: _('A short word of your own for an application, a file or a folder. Typed alone in Loupiote, it brings its target first.'),
        });
        const current = () => settings.get_value('aliases').deepUnpack();
        const save = list => settings.set_value('aliases', new GLib.Variant('a(sss)', list));
        const toast = title => window.add_toast(new Adw.Toast({title}));
        const home = GLib.get_home_dir();
        const shorten = path => (path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);

        // Adding: a word, what it stands for (an application of the list, or a file or folder to choose).
        const add = new Adw.ExpanderRow({title: _('Add Alias'), subtitle: _('For example “ff” for Firefox, or “docs” for a folder')});
        const word = new Adw.EntryRow({title: _('Word')});
        word.max_length = MAX_NAME_LENGTH;
        const kind = new Adw.ComboRow({title: _('Stands For'), model: Gtk.StringList.new([_('Application'), _('File or Folder')])});
        const apps = Gio.AppInfo.get_all().filter(info => info.should_show() && info.get_id()).sort((a, b) => a.get_name().localeCompare(b.get_name()));
        const appRow = new Adw.ComboRow({title: _('Application'), enable_search: true, model: Gtk.StringList.new(apps.map(info => info.get_name()))});
        appRow.expression = Gtk.PropertyExpression.new(Gtk.StringObject, null, 'string');
        let target = null;
        const pathRow = new Adw.ActionRow({title: _('File or Folder'), subtitle: _('None chosen'), visible: false});
        const choose = (label, folder) => {
            const button = new Gtk.Button({label, valign: Gtk.Align.CENTER});
            button.connect('clicked', () => {
                const dialog = new Gtk.FileDialog({title: folder ? _('Choose a Folder') : _('Choose a File')});
                const done = (source, result) => {
                    try {
                        const file = folder ? source.select_folder_finish(result) : source.open_finish(result);
                        target = shorten(file.get_path());
                        pathRow.subtitle = GLib.markup_escape_text(target, -1);
                    } catch {
                        // The dialog was closed without a choice: nothing to do.
                    }
                };
                if (folder)
                    dialog.select_folder(window, null, done);
                else
                    dialog.open(window, null, done);
            });
            return button;
        };
        pathRow.add_suffix(choose(_('File…'), false));
        pathRow.add_suffix(choose(_('Folder…'), true));
        const sync = () => {
            const application = kind.selected === 0;
            appRow.visible = application;
            pathRow.visible = !application;
        };
        // A word that already leads to an application: said, never refused: the alias can still be added.
        const warningRow = new Adw.ActionRow({visible: false});
        warningRow.add_prefix(new Gtk.Image({icon_name: 'dialog-warning-symbolic'}));
        const appNames = apps.map(info => info.get_name());
        const warn = () => {
            const shadowed = appItShadows(word.text, appNames);
            warningRow.visible = shadowed !== null;
            if (shadowed !== null) {
                warningRow.title = GLib.markup_escape_text(_('“{word}” already leads to {app}: your alias will come first')
                    .replace('{word}', () => word.text.trim()).replace('{app}', () => shadowed), -1);
            }
        };
        word.connect('changed', warn);
        kind.connect('notify::selected', sync);
        const confirm = new Adw.ButtonRow({title: _('Add'), css_classes: ['suggested-action']});
        confirm.connect('activated', () => {
            if (aliasKey(word.text) === null) {
                toast(_('Use one short word: letters, digits and . _ + # -'));
                return;
            }
            const application = kind.selected === 0;
            const value = application ? apps[appRow.selected]?.get_id() : target;
            if (!value) {
                toast(application ? _('Choose an application') : _('Choose a file or a folder'));
                return;
            }
            const list = withAlias(current(), word.text, application ? 'app' : 'path', value);
            if (list === null) {
                toast(_('This alias could not be added: the list may be full'));
                return;
            }
            save(list);
            word.text = '';
            target = null;
            pathRow.subtitle = _('None chosen');
            add.expanded = false;
        });
        for (const row of [word, warningRow, kind, appRow, pathRow, confirm])
            add.add_row(row);
        sync();
        group.add(add);

        const rows = [];
        const rebuild = () => {
            for (const row of rows.splice(0))
                group.remove(row);
            for (const alias of readAliases(current())) {
                const what = alias.kind === 'app'
                    ? Gio.DesktopAppInfo.new(alias.target)?.get_name() ?? alias.target
                    : alias.target;
                const row = new Adw.ActionRow({title: GLib.markup_escape_text(alias.name, -1), subtitle: GLib.markup_escape_text(what, -1)});
                const remove = new Gtk.Button({
                    icon_name: 'edit-delete-symbolic',
                    valign: Gtk.Align.CENTER,
                    css_classes: ['flat'],
                    tooltip_text: _('Remove Alias'),
                });
                remove.update_property([Gtk.AccessibleProperty.LABEL], [_('Remove Alias')]);
                remove.connect('clicked', () => save(withoutAlias(current(), alias.name)));
                row.add_suffix(remove);
                group.add(row);
                rows.push(row);
            }
        };
        settings.connect('changed::aliases', rebuild);
        rebuild();
        return group;
    }

    // A list of strings kept in a setting, with a remove button on each and a way to add one.
    _listGroup(window, settings, key, {title, description, addLabel, pick, entry}) {
        const group = new Adw.PreferencesGroup({title, description});
        const rows = [];
        const rebuild = () => {
            for (const row of rows.splice(0))
                group.remove(row);
            for (const value of settings.get_strv(key)) {
                const row = new Adw.ActionRow({title: GLib.markup_escape_text(value, -1)});
                const remove = new Gtk.Button({
                    icon_name: 'edit-delete-symbolic',
                    valign: Gtk.Align.CENTER,
                    css_classes: ['flat'],
                    tooltip_text: _('Remove'),
                });
                remove.connect('clicked', () => {
                    settings.set_strv(key, settings.get_strv(key).filter(v => v !== value));
                });
                row.add_suffix(remove);
                group.add(row);
                rows.push(row);
            }
        };
        const add = value => {
            const clean = value.trim();
            const current = settings.get_strv(key);
            if (clean !== '' && !current.includes(clean))
                settings.set_strv(key, [...current, clean]);
        };

        if (entry) {
            const input = new Adw.EntryRow({title: addLabel, show_apply_button: true});
            input.connect('apply', () => {
                add(input.text);
                input.text = '';
            });
            group.add(input);
        } else {
            const button = new Adw.ButtonRow({title: addLabel});
            button.connect('activated', () => pick(add));
            group.add(button);
        }
        settings.connect(`changed::${key}`, rebuild);
        rebuild();
        return group;
    }

    _pickFolder(window, callback) {
        const dialog = new Gtk.FileDialog({title: _('Choose a Folder to Exclude')});
        dialog.select_folder(window, null, (source, result) => {
            try {
                const folder = source.select_folder_finish(result);
                const home = GLib.get_home_dir();
                const path = folder.get_path();
                callback(path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);
            } catch {
                // The user closed the dialog without choosing: nothing to do.
            }
        });
    }
}
