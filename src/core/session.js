// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';

import {cleanActions} from './action-menu.js';
import {categoriesOf, effectiveFilter} from './categories.js';
import {isEmojiQuery} from './emoji.js';
import {isTypedPath} from './typed-path.js';
import {hasSyntax, matchTextOf, readFileSyntax} from './file-syntax.js';
import {createMatcher} from './matching.js';
import {FILE_TYPES, parseTypeQuery, typeLabels, typePrefix} from './type-filter.js';
import {mergeResults} from './merge.js';
import {RecentAnswers} from './recent-answers.js';
import {scoreForEmptyQuery, scoreResult, withKeyword} from './scoring.js';
import {sanitizeLabel} from './text.js';

const TYPE_ICONS = {
    images: 'image-x-generic-symbolic', documents: 'x-office-document-symbolic', pdf: 'x-office-document-symbolic',
    text: 'text-x-generic-symbolic', folders: 'folder-symbolic', music: 'audio-x-generic-symbolic',
    videos: 'video-x-generic-symbolic', archives: 'package-x-generic-symbolic',
};

const TIMED_OUT = Symbol('timed out');

function isCancelledError(error) {
    try {
        return error?.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED) === true;
    } catch {
        return false;
    }
}

/**
 * What a provider returned, made safe to show: unsafe characters out of every text the user can
 * see or that is matched (see sanitizeLabel). A result that is already clean comes back as it
 * is, with no copy; one left with no title is dropped (null).
 */
function cleanResult(result) {
    const title = sanitizeLabel(result.title);
    if (title === '')
        return null;
    const subtitle = typeof result.subtitle === 'string' ? sanitizeLabel(result.subtitle) : result.subtitle;
    let fields = result.matchFields;
    let fieldsChanged = false;
    if (Array.isArray(fields)) {
        fields = fields.map(field => {
            const raw = typeof field === 'string' ? field : field?.text;
            const text = sanitizeLabel(raw);
            if (text === raw)
                return field;
            fieldsChanged = true;
            // A text that changed no longer matches the folded form computed for the old one.
            return typeof field === 'string' ? text : {...field, text, folded: undefined};
        }).filter(field => (typeof field === 'string' ? field : field?.text) !== '');
    }
    if (title === result.title && subtitle === result.subtitle && !fieldsChanged)
        return result;
    return {...result, title, subtitle, matchFields: fields};
}

function isUsableResult(result) {
    return result && typeof result.id === 'string' && typeof result.title === 'string';
}

/**
 * Runs searches over all providers.
 *
 * Every keystroke starts a new search and cancels the previous one. Providers
 * run in parallel; each has its own delay, its own cancellable and its own
 * error barrier, so a slow or failing provider never delays or breaks the
 * others. Results are shown as they arrive.
 *
 * Time comes from an injected scheduler, so tests can drive it by hand:
 *   now(): number                        milliseconds since the epoch
 *   sleep(ms, cancellable): Promise      resolves after ms, or when cancelled
 *   timeout(ms): {promise, cancel()}     promise resolves after ms
 *   nextFrame(fn): () => void            runs fn soon (about one frame); returns a cancel function
 */
export class SearchController {
    #disposed = false;
    #getProviders;
    #frecency;
    #scheduler;
    #log;
    #onUpdate;
    #onFrecencyChange;
    #queryHistory;
    #rememberQueries;
    #onQueryHistoryChange;
    #choices;
    #learnChoices;
    #onChoicesChange;
    #gettext;
    #copyText;
    #mergeOptions;

    #cancellable = null;
    #cancelFrame = null;
    #scored = new Map();
    #emptyQuery = true;
    #query = '';
    #startedAt = 0;
    #filter = null;
    // The type of file the current search is restricted to ("/pdf ..."), or null.
    #typeFilter = null;
    // The query is a path typed ("~/Doc"): only the source of the paths answers it.
    #typedPath = false;
    // The query asks for emoji (":coeur"): only their source answers it.
    #emojiQuery = false;
    // The sources already said to be too slow (see #tooSlow).
    #slow = new Set();
    // The last answers of the slow sources, shown again at once for the same text (see #run).
    #recent;

    /**
     * @param {object} options
     * @param {() => import('./provider.js').Provider[]} options.getProviders
     * @param {import('./frecency.js').Frecency} options.frecency
     * @param {object} options.scheduler
     * @param {object} options.log
     * @param {(merged: ReturnType<typeof mergeResults>, state: {done: boolean}) => void} options.onUpdate
     * @param {() => void} [options.onFrecencyChange]
     * @param {import('./query-history.js').QueryHistory} [options.queryHistory] - where useful searches are remembered
     * @param {() => boolean} [options.rememberQueries] - asked at each use: whether searches may be remembered now
     * @param {() => void} [options.onQueryHistoryChange]
     * @param {import('./choice-memory.js').ChoiceMemory} [options.choices] - what the user chose for the searches they repeat
     * @param {() => boolean} [options.learnChoices] - asked at each use: whether choices are learned and used now
     * @param {() => void} [options.onChoicesChange]
     * @param {(text: string) => string} [options.gettext] - for the texts the controller adds itself
     * @param {(text: string) => void} [options.copyText] - puts a text on the clipboard
     * @param {object} [options.mergeOptions]
     */
    constructor({getProviders, frecency, scheduler, log, onUpdate, onFrecencyChange = () => {}, queryHistory = null, rememberQueries = () => false, onQueryHistoryChange = () => {}, choices = null, learnChoices = () => false, onChoicesChange = () => {}, gettext = text => text, copyText = () => {}, mergeOptions = {}}) {
        this.#getProviders = getProviders;
        this.#frecency = frecency;
        this.#scheduler = scheduler;
        this.#log = log;
        this.#onUpdate = onUpdate;
        this.#onFrecencyChange = onFrecencyChange;
        this.#queryHistory = queryHistory;
        this.#rememberQueries = rememberQueries;
        this.#onQueryHistoryChange = onQueryHistoryChange;
        this.#choices = choices;
        this.#learnChoices = learnChoices;
        this.#onChoicesChange = onChoicesChange;
        this.#gettext = gettext;
        this.#copyText = copyText;
        this.#mergeOptions = mergeOptions;
        this.#recent = new RecentAnswers({now: () => this.#scheduler.now()});
    }

    /** Forgets the answers kept for the searches typed again: the session locks, a setting changed. */
    forgetRecentAnswers() {
        this.#recent.clear();
    }

    /** One category per source, for the window to offer; none when there is nothing to choose between. */
    categories() {
        return categoriesOf(this.#getProviders());
    }

    /**
     * Restricts the searches to one source (its id), or to all of them (null). The caller runs
     * the search again. A source that is gone counts as all.
     */
    setFilter(id) {
        this.#filter = typeof id === 'string' ? id : null;
    }

    // The sources a search goes to: the files for a type of file (the folders for "/folders", when
    // they are a source of their own), else the chosen one, or all of them.
    #searched() {
        const providers = this.#getProviders();
        if (this.#typedPath)
            return providers.filter(provider => provider.id === 'paths');
        // ":coeur": the emoji alone.
        if (this.#emojiQuery)
            return providers.filter(provider => provider.id === 'emoji');
        if (this.#typeFilter !== null) {
            const folders = this.#typeFilter === 'folders' && providers.some(provider => provider.id === 'folders');
            return providers.filter(provider => provider.id === (folders ? 'folders' : 'files'));
        }
        const only = effectiveFilter(this.#filter, providers);
        return only === null ? providers : providers.filter(provider => provider.id === only);
    }

    /**
     * Starts a search and cancels the previous one. The returned promise
     * resolves once every provider has finished or been given up on.
     *
     * @param {string} rawQuery
     * @returns {Promise<void>}
     */
    search(rawQuery) {
        this.#cancelCurrent();
        const cancellable = new Gio.Cancellable();
        this.#cancellable = cancellable;
        this.#scored = new Map();

        this.#query = rawQuery.trim();
        this.#startedAt = this.#scheduler.now();
        // "/" and the beginning of a type: the types to choose from, nothing searched.
        const typed = parseTypeQuery(rawQuery);
        if (typed?.suggestions) {
            this.#typeFilter = null;
            this.#publishTypes(typed.suggestions);
            return Promise.resolve();
        }
        // "/pdf facture": "facture" among the PDF files only.
        this.#typeFilter = typed?.type ?? null;
        this.#typedPath = this.#typeFilter === null && isTypedPath(rawQuery) && this.#getProviders().some(provider => provider.id === 'paths');
        this.#emojiQuery = this.#typeFilter === null && isEmojiQuery(rawQuery) && this.#getProviders().some(provider => provider.id === 'emoji');
        const query = typed ? typed.text : this.#query;
        const matcher = createMatcher(query);
        // The sources of files read a phrase, an exclusion or a time in the text and score their
        // results against the words alone; the others keep the text as typed.
        const syntax = readFileSyntax(query);
        const wordsMatcher = hasSyntax(syntax) ? createMatcher(matchTextOf(syntax)) : null;
        this.#emptyQuery = matcher.isEmpty;
        const alive = () => !cancellable.is_cancelled();

        // A type with no word yet finds nothing: listing every PDF is not a search.
        const providers = this.#typeFilter !== null && matcher.isEmpty ? [] : this.#searched();
        const runs = providers.map(provider => {
            const own = provider.searchSyntax && wordsMatcher ? wordsMatcher : matcher;
            // Only exclusions: nothing to search for, which is not an empty search (that lists the usual files).
            if (own !== matcher && own.isEmpty)
                return Promise.resolve();
            // A source that fails in any way is logged and left out: the others and the end of the search still come.
            return this.#run(provider, query, own, alive, cancellable).catch(error => {
                if (alive() && !isCancelledError(error)) {
                    this.#log.error(`provider "${provider.id}" failed`, error);
                    // What it had shown (an answer kept for the same text) goes with it.
                    this.#scored.delete(provider.id);
                }
            });
        });
        return Promise.all(runs).then(() => {
            if (!alive())
                return;
            this.#cancelPendingFrame();
            this.#publish(true);
        });
    }

    /** Runs the chosen item and remembers it for frecency. Resolves to whether it worked. */
    async activate(item, options = {}) {
        const provider = this.#getProviders().find(p => p.id === item.providerId);
        if (!provider)
            return false;
        const query = this.#query;
        const done = await this.#log.guardAsync(`activating ${item.key}`, async () => {
            await provider.activate(item.result, options);
            return true;
        }, false);
        // The action turned the extension off (locking the screen does): nothing more is kept or saved.
        if (this.#disposed)
            return done;
        if (done && item.result.frecencyKey) {
            this.#frecency.record(item.result.frecencyKey, this.#scheduler.now());
            this.#onFrecencyChange();
            this.#learnChoice(query, item);
        }
        if (done)
            this.#rememberQuery(query);
        return done;
    }

    // What the user chose for a search, kept only while the user allows it (the option is off by default),
    // and never for a result that does something drastic.
    #learnChoice(query, item) {
        if (!this.#choices || query === '' || item.result.explicitSelectionOnly === true || !this.#learningOn())
            return;
        this.#choices.record(query, item.result.frecencyKey, this.#scheduler.now());
        this.#onChoicesChange();
    }

    #learningOn() {
        return this.#log.guard('reading the learn-choices setting', () => this.#learnChoices(), false) === true;
    }

    // A search is kept only once it led somewhere, and only while the user allows it.
    #rememberQuery(query) {
        if (this.#disposed || !this.#queryHistory || query === '')
            return;
        const allowed = this.#log.guard('reading the remember-searches setting', () => this.#rememberQueries(), false);
        if (!allowed)
            return;
        this.#queryHistory.record(query);
        this.#onQueryHistoryChange();
    }

    /**
     * The actions of a result, for its menu: "Open" first, then what its source offers. A result that
     * says `noOpenAction` has nothing to open (a timer running): its menu holds only what its source offers.
     * What a source hands over is checked (see cleanActions); a source that fails offers only Open.
     *
     * @returns {Promise<Array<object>>}
     */
    async actionsFor(item) {
        const provider = this.#getProviders().find(p => p.id === item.providerId);
        const _ = this.#gettext;
        // Enter on an emoji copies it: its menu says so.
        const copies = typeof item.result?.glyph === 'string';
        const open = {id: 'open', label: copies ? _('Copy') : _('Open'), hint: _('Enter'), group: 'open'};
        const hasOpen = item.result?.noOpenAction !== true;
        if (!provider?.actions)
            return hasOpen ? [open] : [];
        const offered = await this.#log.guardAsync(`listing the actions of ${item.key}`,
            () => provider.actions(item.result), []);
        const actions = cleanActions(offered);
        if (!hasOpen)
            return actions.filter(action => action.id !== 'open');
        // A source may word the main action its own way ("Copy Result"); it stays first.
        const own = actions.find(action => action.id === 'open');
        return [own ?? open, ...actions.filter(action => action.id !== 'open')];
    }

    /** The local file to preview for a result, as its source checked it, or null. */
    async previewUriFor(item) {
        const provider = this.#getProviders().find(p => p.id === item.providerId);
        if (!provider?.previewUri)
            return null;
        const uri = await this.#log.guardAsync(`finding the file to preview for ${item.key}`,
            () => provider.previewUri(item.result), null);
        return typeof uri === 'string' && uri.startsWith('file:///') ? uri : null;
    }

    /**
     * Runs one action of a result's menu. Resolves to {ok, confirmation}: whether it worked, and the
     * text to show for a copy. Copying only writes to the clipboard.
     *
     * @returns {Promise<{ok: boolean, confirmation: string | null}>}
     */
    async runAction(item, action) {
        const none = {ok: false, confirmation: null};
        if (!action || typeof action.id !== 'string')
            return none;
        if (typeof action.copy === 'string') {
            const copied = this.#log.guard(`copying for ${item.key}`, () => {
                this.#copyText(action.copy);
                return true;
            }, false);
            return {ok: copied, confirmation: copied ? action.confirmation ?? null : null};
        }
        if (action.id === 'open')
            return {ok: await this.activate(item), confirmation: null};
        const provider = this.#getProviders().find(p => p.id === item.providerId);
        if (!provider?.activateAction)
            return none;
        const query = this.#query;
        const ok = await this.#log.guardAsync(`action ${action.id} on ${item.key}`, async () => {
            await provider.activateAction(item.result, action);
            return true;
        }, false);
        if (ok) {
            this.#log.debug(`action ${action.id} on ${item.key} done`);
            this.#rememberQuery(query);
        }
        // An action that says it did something unseen ("File copied") says so once done.
        return {ok, confirmation: ok ? action.confirmation ?? null : null};
    }

    /**
     * Runs a secondary action of an item: the first one (for a file: show its folder), or the one
     * named (Alt+Enter: its properties). Resolves to whether there was one and it worked.
     */
    async activateSecondary(item, id = null) {
        const provider = this.#getProviders().find(p => p.id === item.providerId);
        const actions = provider?.secondaryActions?.(item.result) ?? [];
        const action = id === null ? actions[0] : actions.find(candidate => candidate.id === id);
        if (!action)
            return false;
        const query = this.#query;
        const done = await this.#log.guardAsync(`action ${action.id} on ${item.key}`, async () => {
            await provider.activateAction(item.result, action);
            return true;
        }, false);
        if (done)
            this.#rememberQuery(query);
        return done;
    }

    /** Gives up the search in flight (the sources are about to change): results that arrive afterwards are ignored. */
    cancel() {
        this.#cancelCurrent();
    }

    /** The extension is turned off: everything in flight is cancelled, and nothing more is kept or saved. */
    dispose() {
        this.#disposed = true;
        this.#cancelCurrent();
    }

    async #run(provider, query, matcher, alive, parent) {
        if (!matcher.isEmpty && typeof provider.wants === 'function' && !provider.wants(query))
            return;
        // A slow source that answered the very same search a moment ago: its answer is shown at
        // once, and the source is asked again all the same; its new answer takes the place of the
        // one kept, which goes if the source fails.
        const recentKey = !matcher.isEmpty && provider.remembersAnswers === true ? this.#recentKey(provider, query) : null;
        let kept = recentKey === null ? null : this.#recent.get(recentKey);
        if (kept)
            this.#accept(provider, kept, matcher);
        const accept = batch => {
            if (kept) {
                this.#scored.delete(provider.id);
                kept = null;
            }
            this.#accept(provider, batch, matcher);
        };
        // Own cancellable: a timeout stops this provider only.
        const own = new Gio.Cancellable();
        // Gio.Cancellable.connect() takes the callback only (no signal name); it runs at once if already cancelled.
        const link = parent.connect(() => own.cancel());
        let timer = null;
        try {
            if (!matcher.isEmpty && provider.debounceMs > 0) {
                await this.#scheduler.sleep(provider.debounceMs, parent);
                if (!alive())
                    return;
            }
            const options = {
                cancellable: own,
                limit: provider.maxResults,
                ...(this.#typeFilter !== null ? {typeFilter: this.#typeFilter} : {}),
                // The user restricted the search to this source (its chip).
                ...(effectiveFilter(this.#filter, this.#getProviders()) === provider.id ? {chosen: true} : {}),
                emit: batch => {
                    if (alive())
                        accept(batch);
                },
            };
            const work = matcher.isEmpty
                ? provider.emptyQueryResults(options)
                : provider.search(query, options);
            timer = this.#scheduler.timeout(provider.timeoutMs);
            const outcome = await Promise.race([work, timer.promise.then(() => TIMED_OUT)]);
            if (outcome === TIMED_OUT) {
                own.cancel();
                if (alive())
                    this.#tooSlow(provider);
                return;
            }
            if (alive()) {
                accept(outcome);
                if (recentKey !== null && Array.isArray(outcome))
                    this.#recent.set(recentKey, outcome);
                // How long each source took to answer, for the debug timings.
                this.#log.debug(`perf ${provider.id} answered: ${this.#scheduler.now() - this.#startedAt} ms`);
            }
        } catch (error) {
            if (alive() && !isCancelledError(error)) {
                this.#log.error(`provider "${provider.id}" failed`, error);
                if (kept) {
                    this.#scored.delete(provider.id);
                    this.#schedulePublish();
                }
            }
        } finally {
            timer?.cancel();
            parent.disconnect(link);
        }
    }

    // What an answer is kept for: the source, the text, and what restricts the search (a type of
    // file, the chosen category).
    #recentKey(provider, query) {
        const chosen = effectiveFilter(this.#filter, this.#getProviders()) === provider.id;
        return [provider.id, this.#typeFilter ?? '', chosen ? 'chosen' : '', query].join('\n');
    }

    // A source too slow to answer is said once as a warning; afterwards only in the debug log: an index
    // still being built is slow at every keystroke, and the journal would fill with the same line.
    #tooSlow(provider) {
        const message = `provider "${provider.id}" gave no answer within ${provider.timeoutMs} ms`;
        if (this.#slow.has(provider.id)) {
            this.#log.debug(message);
            return;
        }
        this.#slow.add(provider.id);
        this.#log.warn(`${message} (said once; again only in the debug log)`);
    }

    #accept(provider, batch, matcher) {
        if (!Array.isArray(batch)) {
            if (batch !== undefined && batch !== null)
                this.#log.warn(`provider "${provider.id}" returned something that is not a list`);
            return;
        }
        const now = this.#scheduler.now();
        // The result the user's choices put first for this search, only while the option is on.
        const learnedKey = this.#choices && !matcher.isEmpty && this.#learningOn() ? this.#choices.learned(this.#query, now) : null;
        let store = this.#scored.get(provider.id);
        if (!store) {
            store = new Map();
            this.#scored.set(provider.id, store);
        }
        for (const received of batch) {
            if (!isUsableResult(received)) {
                this.#log.warn(`provider "${provider.id}" returned a result without id or title`);
                continue;
            }
            const result = cleanResult(received);
            if (!result) {
                this.#log.warn(`provider "${provider.id}" returned a result with nothing to show as its title`);
                continue;
            }
            const scored = matcher.isEmpty
                ? scoreForEmptyQuery(result, this.#frecency, now)
                : scoreResult(result, matcher, this.#frecency, now, learnedKey);
            if (scored) {
                const weight = provider.scoreWeight ?? 1;
                store.set(result.id, {result: scored.via ? withKeyword(result, scored.via, this.#gettext) : result, final: scored.final * weight, ranges: result.highlight === false ? [] : scored.ranges});
            }
        }
        this.#schedulePublish();
    }

    #schedulePublish() {
        if (this.#cancelFrame)
            return;
        this.#cancelFrame = this.#scheduler.nextFrame(() => {
            this.#cancelFrame = null;
            this.#publish(false);
        });
    }

    #publish(done) {
        const entries = this.#searched().map(provider => ({
            provider,
            scored: [...(this.#scored.get(provider.id)?.values() ?? [])],
        }));
        const merged = mergeResults(entries, {...this.#mergeOptions, topHit: !this.#emptyQuery && this.#typeFilter === null && effectiveFilter(this.#filter, this.#getProviders()) === null});
        this.#log.guard('updating the results', () => this.#onUpdate(merged, {done}));
    }

    // The types of file to choose from, as results that complete the field ("/pdf ").
    // (Their icons are GNOME's usual ones for those kinds of files.)
    #publishTypes(ids) {
        const _ = this.#gettext;
        const labels = typeLabels(_);
        const scored = FILE_TYPES.filter(type => ids.includes(type.id)).map((type, index) => ({
            result: {
                id: type.id,
                title: labels[type.id] ?? type.id,
                subtitle: typePrefix(type.id, _).trim(),
                icon: TYPE_ICONS[type.id] ?? 'text-x-generic-symbolic',
                completesTo: typePrefix(type.id, _),
            },
            // In the order of the list.
            final: 1 - index / 100,
            ranges: [],
        }));
        const merged = mergeResults([{provider: {id: 'types', name: _('File Types'), priority: 0, topHitEligible: false}, scored}], {...this.#mergeOptions, topHit: false});
        this.#log.guard('updating the results', () => this.#onUpdate(merged, {done: true}));
    }

    #cancelPendingFrame() {
        this.#cancelFrame?.();
        this.#cancelFrame = null;
    }

    #cancelCurrent() {
        this.#cancelPendingFrame();
        this.#cancellable?.cancel();
        this.#cancellable = null;
    }
}
