// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later
// Timers: "timer 10 min" offers to start one, "timer" alone lists the ones that are running, and the menu of
// a running one cancels it. The timers themselves are kept by the TimerService, which the shell gives it.

import {formatLength} from '../core/timers.js';
import {parseTimer} from '../core/timer-parse.js';
import {Provider} from '../core/provider.js';

const ICON = 'alarm-symbolic';

function sessionClock() {
    const options = new Intl.DateTimeFormat().resolvedOptions();
    return {zone: options.timeZone ?? 'UTC', locale: options.locale ?? 'en-US'};
}

export class TimerProvider extends Provider {
    #service;
    #clock;
    #gettext = text => text;

    /**
     * @param {object} options
     * @param {import('../core/timer-service.js').TimerService} options.service
     * @param {() => {zone: string, locale: string}} [options.clock] - the time zone and language, for tests
     */
    constructor({service, clock = sessionClock}) {
        super();
        this.#service = service;
        this.#clock = clock;
    }

    get id() {
        return 'timer';
    }

    get name() {
        return this.#gettext('Timer');
    }

    // Right after the calculator, never moved up to "top hit", and no chip: it shows only for its keyword.
    get priority() {
        return 6;
    }

    get topHitEligible() {
        return false;
    }

    get isCategory() {
        return false;
    }

    get maxResults() {
        return 10;
    }

    get timeoutMs() {
        return 100;
    }

    async init({gettext}) {
        this.#gettext = gettext ?? (text => text);
    }

    wants(query) {
        return parseTimer(query) !== null;
    }

    // "15:50", or "tomorrow at 15:50" when it ends on another day.
    #endsText(endsAt) {
        const _ = this.#gettext;
        const {zone, locale} = this.#clock();
        const time = new Intl.DateTimeFormat(locale, {timeZone: zone, hour: 'numeric', minute: '2-digit'}).format(endsAt);
        const day = ms => new Intl.DateTimeFormat('en-CA', {timeZone: zone}).format(ms);
        const same = day(endsAt) === day(this.#service.now());
        return {time, text: (same ? _('rings at {time}') : _('rings tomorrow at {time}')).replace('{time}', () => time)};
    }

    async search(query) {
        const parsed = parseTimer(query);
        if (!parsed)
            return [];
        const _ = this.#gettext;
        const {locale} = this.#clock();
        const now = this.#service.now();
        // A number without its unit: nothing is guessed, the line says what to add. Enter changes nothing.
        if (parsed.kind === 'needsUnit') {
            return [{
                id: 'timer:unit',
                title: _('Add a unit to the number'),
                subtitle: _('For example: timer 10 min'),
                icon: ICON,
                providerScore: 1,
                highlight: false,
                completesTo: query,
            }];
        }
        if (parsed.kind === 'list') {
            const running = this.#service.running();
            // Nothing runs: the line comes first and says how to start one (Enter puts the example in the field).
            if (running.length === 0) {
                return [{
                    id: 'timer:none',
                    title: _('No timer is running'),
                    subtitle: _('Type a duration, for example: timer 10 min'),
                    icon: ICON,
                    providerScore: 1,
                    highlight: false,
                    // Translators: the example put in the field; keep the word that starts a timer in your language.
                    completesTo: _('timer 10 min'),
                }];
            }
            return running.map(timer => {
                const left = formatLength(Math.max(1, Math.ceil((timer.endsAt - now) / 1000)), locale);
                return {
                    id: `timer:${timer.id}`,
                    title: timer.label !== '' ? timer.label : formatLength(timer.seconds, locale),
                    subtitle: _('{left} left · {time}').replace('{left}', () => left).replace('{time}', () => this.#endsText(timer.endsAt).time),
                    icon: ICON,
                    providerScore: 1,
                    highlight: false,
                    // Nothing to open: the menu of a running timer only cancels it.
                    noOpenAction: true,
                    data: {action: 'show', id: timer.id},
                };
            });
        }
        const length = formatLength(parsed.seconds, locale);
        const what = parsed.label !== '' ? `${parsed.label}, ${length}` : length;
        if (this.#service.full) {
            return [{
                id: 'timer:full',
                title: _('Ten timers are already running'),
                subtitle: _('Cancel one first'),
                icon: ICON,
                providerScore: 1,
                highlight: false,
                data: {action: 'full'},
            }];
        }
        return [{
            id: `timer:start:${parsed.seconds}:${parsed.label}`,
            title: _('Start: {what}').replace('{what}', () => what),
            subtitle: this.#endsText(now + parsed.seconds * 1000).text,
            icon: ICON,
            providerScore: 1,
            highlight: false,
            activationConfirmation: _('Timer started'),
            data: {action: 'start', seconds: parsed.seconds, label: parsed.label},
        }];
    }

    async activate(result) {
        const data = result.data;
        if (data?.action === 'start') {
            if (!this.#service.startTimer(data.label, data.seconds))
                throw new Error('ten timers are already running');
        } else if (data?.action === 'full') {
            throw new Error('ten timers are already running');
        }
    }

    async actions(result) {
        if (result.data?.action !== 'show')
            return [];
        const _ = this.#gettext;
        return [{id: 'cancel', label: _('Cancel the Timer'), confirmation: _('Timer cancelled')}];
    }

    async activateAction(result, action) {
        if (action.id !== 'cancel' || result.data?.action !== 'show')
            throw new Error(`unknown action ${action.id}`);
        if (!this.#service.cancel(result.data.id))
            throw new Error('the timer is no longer there');
    }
}
