// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Disposables} from './core/disposables.js';
import {helpUrl} from './core/help-url.js';
import {createLogger} from './core/log.js';
import {ProviderRegistry, withFollowers} from './core/registry.js';
import {SearchController} from './core/session.js';
import {TimerService} from './core/timer-service.js';
import {formatLength} from './core/timers.js';
import {AliasesProvider} from './providers/aliases.js';
import {AppsProvider} from './providers/apps.js';
import {HelpProvider} from './providers/help.js';
import {IndexStatus} from './providers/index-status.js';
import {CalcProvider} from './providers/calc.js';
import {FilesProvider, SharedNameSearch} from './providers/files.js';
import {EmojiProvider} from './providers/emoji.js';
import {PathsProvider} from './providers/paths.js';
import {readThumbnail} from './providers/thumbnails.js';
import {TimerProvider} from './providers/timer.js';
import {WebProvider} from './providers/web.js';
import {SystemProvider} from './providers/system.js';
import * as compat from './shell/compat.js';
import {ChoiceStore, FrecencyStore, QueryHistoryStore, TimerStore} from './shell/persistence.js';
import {measure} from './shell/perf.js';
import {Previewer} from './shell/previewer.js';
import {GLibScheduler} from './shell/scheduler.js';
import {TopBarIndicator} from './shell/indicator.js';
import {ThemeStylesheet} from './shell/theme-stylesheet.js';
import {Launcher} from './ui/launcher.js';

const SHORTCUT_KEY = 'toggle-shortcut';
// Most results the window shows, whatever the providers return.
const MAX_TOTAL_RESULTS = 12;

export default class LoupioteExtension extends Extension {
    // Nothing is created at import time or in the constructor: everything is
    // built in enable() and released by disable().

    enable() {
        const bootLog = createLogger();
        const disposables = new Disposables(error =>
            bootLog.error('cleanup failed', error));

        this._disposables = disposables;

        try {
            const settings = this.getSettings();
            const log = createLogger({
                isDebug: () => settings.get_boolean('debug-timings'),
            });
            this._log = log;
            disposables.add(() => {
                this._log = null;
            });

            const scheduler = new GLibScheduler();
            disposables.add(() => scheduler.destroy());
            disposables.add(() => compat.removeNotifications());

            // Set once the history is loaded and the providers have started.
            const backend = {controller: null, queryHistory: null, indexStatus: null};

            // The theme's colours, over the launcher's own stylesheet.
            const themeStylesheet = new ThemeStylesheet({dir: this.dir, settings, log, disposables});
            this._themeStylesheet = themeStylesheet;
            disposables.add(() => {
                this._themeStylesheet = null;
            });

            const previewer = new Previewer({log});
            disposables.add(() => previewer.destroy());
            log.guardAsync('looking for the file previewer', () => previewer.init());

            // Registered early, so it is destroyed late (reverse order).
            const indexStatus = new IndexStatus();
            disposables.add(() => indexStatus.destroy());
            backend.indexStatus = indexStatus;
            const launcher = new Launcher({
                log,
                gettext: this.gettext.bind(this),
                onQuery: query => backend.controller?.search(query),
                onActivate: item => backend.controller?.activate(item),
                onSecondary: (item, id) => backend.controller?.activateSecondary(item, id),
                getBackdrop: () => settings.get_string('backdrop'),
                getAnimations: () => settings.get_boolean('animations'),
                getOpenClick: () => settings.get_string('open-click'),
                getMenuThemed: () => themeStylesheet.menuThemed,
                getOpacity: () => settings.get_int('panel-opacity'),
                getBlur: () => settings.get_boolean('background-blur'),
                getBlurStrength: () => settings.get_string('blur-strength'),
                getMenuTransparent: () => settings.get_boolean('menu-transparency'),
                getPathTip: () => settings.get_boolean('path-tip'),
                getFilesOn: () => settings.get_strv('providers-enabled').some(id => ['files', 'folders', 'content'].includes(id)),
                getIndexStatus: () => indexStatus.read(),
                getThumbnails: () => settings.get_boolean('show-thumbnails'),
                readThumbnail,
                getResume: () => settings.get_boolean('resume-last-search'),
                getWelcomeSeen: () => settings.get_int('welcome-shown'),
                setWelcomeSeen: count => settings.set_int('welcome-shown', count),
                getActions: item => backend.controller?.actionsFor(item) ?? Promise.resolve([]),
                onRunAction: (item, action) => backend.controller?.runAction(item, action) ?? Promise.resolve({ok: false, confirmation: null}),
                previewer,
                getPreviewUri: item => backend.controller?.previewUriFor(item) ?? Promise.resolve(null),
                getCategories: () => backend.controller?.categories() ?? [],
                onFilter: id => backend.controller?.setFilter(id),
                getQueries: () => (settings.get_boolean('remember-queries') ? backend.queryHistory?.entries ?? [] : []),
            });
            disposables.add(() => launcher.destroy());

            const close = () => log.guard('close', () => launcher.close());
            compat.connectScreenLock(disposables, close);
            // Locking the session forgets the search left, which is only ever kept in memory.
            compat.connectScreenLock(disposables, () => log.guard('forgetting the last search', () => launcher.forgetLastSearch()));
            disposables.connect(settings, 'changed::resume-last-search', () => log.guard('forgetting the last search', () => launcher.forgetLastSearch()));
            compat.connectSessionModeChanged(disposables, close);
            // A monitor appeared or went away while the launcher was open: close it rather than
            // move it under the user's eyes.
            compat.connectMonitorsChanged(disposables, close);

            const toggle = () => log.guard('toggle', () =>
                measure(log, launcher.isOpen ? 'close' : 'open', () => launcher.toggle()));
            compat.addKeybinding(settings, SHORTCUT_KEY, toggle);
            disposables.add(() => compat.removeKeybinding(SHORTCUT_KEY));

            // The magnifier in the top bar: a click does what the shortcut does.
            this._topBar = new TopBarIndicator({
                settings, log, disposables,
                path: this.path,
                gettext: this.gettext.bind(this),
                onOpen: toggle,
                onPreferences: () => this.openPreferences(),
                onGuide: () => compat.openUri(helpUrl(GLib.get_language_names()),
                    error => log.error('could not open the user guide', error)),
            });
            disposables.add(() => {
                this._topBar = null;
            });

            log.guardAsync('starting the search', () =>
                this._startSearch({settings, log, scheduler, launcher, backend, disposables}));

            log.debug(`enabled on GNOME Shell ${compat.SHELL_MAJOR_VERSION}`);
        } catch (error) {
            // Leave nothing half-built, then let the shell report the failure.
            this._teardown();
            throw error;
        }
    }

    disable() {
        this._log?.debug('disabling');
        this._teardown();
    }

    // The shell's notification for a timer that ended (and, for one that ended while Loupiote was away, when).
    #timerEnded(timer, late, withSound) {
        const _ = this.gettext.bind(this);
        const options = new Intl.DateTimeFormat().resolvedOptions();
        const what = timer.label !== '' ? timer.label : formatLength(timer.seconds, options.locale ?? 'en-US');
        const body = late
            ? _('{what} (ended at {time})').replace('{what}', () => what)
                .replace('{time}', () => new Intl.DateTimeFormat(options.locale, {timeZone: options.timeZone, hour: 'numeric', minute: '2-digit'}).format(timer.endsAt))
            : what;
        // A timer that ended while Loupiote was away rang a while ago: said, not rung.
        const rings = withSound && !late;
        this._log?.debug(`timer ended: ${what}${late ? ' (late)' : ''} (${rings ? 'sound' : 'silent'})`);
        compat.notify(_('Timer finished'), body, {iconName: 'alarm-symbolic', soundName: rings ? 'alarm-clock-elapsed' : null});
    }

    // Loads the history, then starts the providers. Runs in the background after
    // enable() returned; if the extension is disabled meanwhile, it stops at once.
    async _startSearch({settings, log, scheduler, launcher, backend, disposables}) {
        const store = new FrecencyStore({log, scheduler});
        const queryStore = new QueryHistoryStore({log, scheduler});
        const choiceStore = new ChoiceStore({log, scheduler});
        const timerStore = new TimerStore({log, scheduler});
        const [frecency, queryHistory, choices, timers] = await Promise.all([store.load(), queryStore.load(), choiceStore.load(), timerStore.load()]);
        if (disposables.disposed)
            return;
        // Last in, first out: the histories are saved after everything else stopped.
        disposables.add(() => store.save(frecency));
        disposables.add(() => queryStore.save(queryHistory));
        disposables.add(() => choiceStore.save(choices));
        disposables.add(() => timerStore.save(timers));
        backend.queryHistory = queryHistory;
        disposables.add(() => {
            backend.queryHistory = null;
        });

        // The preferences ask for the history to be erased by changing this counter.
        disposables.connect(settings, 'changed::history-generation', () => {
            frecency.clear();
            store.save(frecency);
            queryHistory.clear();
            queryStore.save(queryHistory);
            choices.clear();
            choiceStore.save(choices);
            log.debug('usage and search history erased');
        });
        // Learning from choices is off by default; turning it off also forgets what was learned.
        disposables.connect(settings, 'changed::learn-choices', () => {
            if (settings.get_boolean('learn-choices'))
                return;
            choices.clear();
            choiceStore.save(choices);
            log.debug('learned choices erased');
        });
        if (!settings.get_boolean('learn-choices')) {
            choices.clear();
            choiceStore.save(choices);
        }
        // Turning the remembering off also forgets what was remembered.
        disposables.connect(settings, 'changed::remember-queries', () => {
            if (settings.get_boolean('remember-queries'))
                return;
            queryHistory.clear();
            queryStore.save(queryHistory);
            log.debug('remembered searches erased');
        });
        if (!settings.get_boolean('remember-queries')) {
            queryHistory.clear();
            queryStore.save(queryHistory);
        }

        const registry = new ProviderRegistry({log});
        registry.register('apps', () => new AppsProvider());
        // Files, Folders and the content ask the index through one search of the names.
        const fileOptions = {copyFile: uri => compat.copyFile(uri), spawn: argv => compat.spawn(argv), nameSearch: new SharedNameSearch(), onIndexDown: () => backend.indexStatus?.markDown(), onIndexUp: () => backend.indexStatus?.answered()};
        registry.register('files', () => new FilesProvider(fileOptions));
        registry.register('folders', () => new FilesProvider({kind: 'folders', ...fileOptions}));
        registry.register('content', () => new FilesProvider({kind: 'content', ...fileOptions}));
        registry.register('paths', () => new PathsProvider(fileOptions));
        registry.register('system', () => new SystemProvider());
        registry.register('calc', () => new CalcProvider({copyText: text => compat.copyText(text)}));
        registry.register('emoji', () => new EmojiProvider({copyText: text => compat.copyText(text)}));
        registry.register('web', () => new WebProvider());
        registry.register('aliases', () => new AliasesProvider({lookupApp: id => Shell.AppSystem.get_default().lookup_app(id)}));
        // The timers keep running while the window is closed; one that ended while the extension was off is said when it comes back.
        const timerService = new TimerService({
            list: timers,
            scheduler,
            log,
            // Saved at once: the extension may be turned off a moment later (the session is locked).
            onChange: () => timerStore.save(timers),
            notify: (timer, {late}) => this.#timerEnded(timer, late, settings.get_boolean('timer-sound')),
        });
        disposables.add(() => timerService.destroy());
        registry.register('timer', () => new TimerProvider({service: timerService}));
        registry.register('help', () => new HelpProvider());
        disposables.add(() => registry.stop());

        const controller = new SearchController({
            getProviders: () => registry.providers,
            frecency,
            scheduler,
            log,
            onUpdate: (merged, state) => measure(log, 'show results', () => launcher.showResults(merged, state)),
            onFrecencyChange: () => store.scheduleSave(frecency),
            gettext: this.gettext.bind(this),
            copyText: text => compat.copyText(text),
            queryHistory,
            rememberQueries: () => settings.get_boolean('remember-queries'),
            onQueryHistoryChange: () => queryStore.scheduleSave(queryHistory),
            choices,
            learnChoices: () => settings.get_boolean('learn-choices'),
            onChoicesChange: () => choiceStore.scheduleSave(choices),
            mergeOptions: {maxTotal: MAX_TOTAL_RESULTS},
        });
        disposables.add(() => controller.dispose());
        // The answers kept for a word typed again (see RecentAnswers) are of the settings they were
        // found with, and are only ever kept in memory: a setting changed, or the session locks,
        // and they are forgotten.
        disposables.connect(settings, 'changed', () => controller.forgetRecentAnswers());
        compat.connectScreenLock(disposables, () => controller.forgetRecentAnswers());

        timerService.start();

        const context = {settings, frecency, log, scheduler, gettext: this.gettext.bind(this)};
        await registry.start(context, withFollowers(settings.get_strv('providers-enabled')));
        if (disposables.disposed) {
            registry.stop();
            return;
        }
        backend.controller = controller;
        log.debug(`search ready: ${registry.providers.map(p => p.id).join(', ')}`);

        // A source switched on or off in the preferences: the sources are started anew, one change
        // after the other, the search in flight given up first.
        let restarting = Promise.resolve();
        disposables.connect(settings, 'changed::providers-enabled', () => {
            restarting = restarting.then(() => log.guardAsync('restarting the sources', async () => {
                if (disposables.disposed)
                    return;
                controller.cancel();
                registry.stop();
                backend.indexStatus?.markUp();
                await registry.start(context, withFollowers(settings.get_strv('providers-enabled')));
                if (disposables.disposed) {
                    registry.stop();
                    return;
                }
                log.debug(`sources restarted: ${registry.providers.map(p => p.id).join(', ')}`);
                launcher.sourcesChanged();
            }));
        });
        // The launcher may already be open: show the recent items.
        if (launcher.isOpen)
            controller.search('');
    }

    _teardown() {
        const disposables = this._disposables;
        this._disposables = null;
        disposables?.dispose();
    }
}
