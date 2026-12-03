// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// The timers that are running: each has a name (possibly empty), a length, and the moment it ends.
// The class is pure data: the file is read and written by the caller, with serialize() and
// TimerList.from(). Anything malformed in a file is ignored, never trusted.

import {MAX_LABEL, MAX_SECONDS, MIN_SECONDS} from './timer-parse.js';
import {sanitizeLabel} from './text.js';

/** A length of time as people say it for a timer: "10 min", "1 h 30 min", "2 h", "45 s". */
export function formatLength(total, locale) {
    const whole = Math.round(total);
    const [hours, minutes, seconds] = [Math.floor(whole / 3600), Math.floor((whole % 3600) / 60), whole % 60];
    const two = number => String(number).padStart(2, '0');
    if (hours > 0) {
        const h = new Intl.NumberFormat(locale).format(hours);
        if (minutes === 0 && seconds === 0)
            return `${h} h`;
        return seconds === 0 ? `${h} h ${two(minutes)} min` : `${h} h ${two(minutes)} min ${two(seconds)} s`;
    }
    if (minutes > 0)
        return seconds === 0 ? `${minutes} min` : `${minutes} min ${two(seconds)} s`;
    return `${seconds} s`;
}

/** How many timers can run at once. */
export const MAX_TIMERS = 10;

export class TimerList {
    /** @type {Array<{id: string, label: string, seconds: number, startedAt: number, endsAt: number}>} */
    #timers = [];
    #counter = 0;
    #dirty = false;

    /** Rebuilds from the output of serialize(); ignores anything malformed. */
    static from(data) {
        const list = new TimerList();
        const timers = data && typeof data === 'object' && Array.isArray(data.timers) ? data.timers : [];
        for (const timer of timers) {
            if (list.#timers.length >= MAX_TIMERS)
                break;
            if (!timer || typeof timer !== 'object' || typeof timer.id !== 'string' || timer.id === '' || timer.id.length > 40 ||
                typeof timer.label !== 'string' || timer.label.length > MAX_LABEL || sanitizeLabel(timer.label) !== timer.label ||
                !Number.isInteger(timer.seconds) || timer.seconds < MIN_SECONDS || timer.seconds > MAX_SECONDS ||
                !Number.isFinite(timer.startedAt) || !Number.isFinite(timer.endsAt) ||
                timer.endsAt - timer.startedAt !== timer.seconds * 1000 || list.#timers.some(known => known.id === timer.id))
                continue;
            list.#timers.push({id: timer.id, label: timer.label, seconds: timer.seconds, startedAt: timer.startedAt, endsAt: timer.endsAt});
        }
        list.#timers.sort((a, b) => a.endsAt - b.endsAt);
        return list;
    }

    get size() {
        return this.#timers.length;
    }

    get full() {
        return this.#timers.length >= MAX_TIMERS;
    }

    /** True when something changed since the last markSaved(). */
    get dirty() {
        return this.#dirty;
    }

    markSaved() {
        this.#dirty = false;
    }

    /** Starts a timer now; null when ten are already running or the length is not one. */
    add({label, seconds}, now) {
        if (this.full || !Number.isInteger(seconds) || seconds < MIN_SECONDS || seconds > MAX_SECONDS || !Number.isFinite(now))
            return null;
        const timer = {
            id: `${now}-${++this.#counter}`,
            label: sanitizeLabel(String(label ?? '')).slice(0, MAX_LABEL),
            seconds,
            startedAt: now,
            endsAt: now + seconds * 1000,
        };
        this.#timers.push(timer);
        this.#timers.sort((a, b) => a.endsAt - b.endsAt);
        this.#dirty = true;
        return timer;
    }

    /** Cancels a timer; whether there was one. */
    cancel(id) {
        const index = this.#timers.findIndex(timer => timer.id === id);
        if (index < 0)
            return false;
        this.#timers.splice(index, 1);
        this.#dirty = true;
        return true;
    }

    /** The running timers, the one that ends first first. */
    running() {
        return this.#timers.map(timer => ({...timer}));
    }

    /** The moment the next timer ends, or null when none runs. */
    get nextEnd() {
        return this.#timers.length > 0 ? this.#timers[0].endsAt : null;
    }

    /** Removes and returns the timers that have ended by `now`: each one is announced once, then it is gone. */
    takeDue(now) {
        const due = [];
        while (this.#timers.length > 0 && this.#timers[0].endsAt <= now)
            due.push(this.#timers.shift());
        if (due.length > 0)
            this.#dirty = true;
        return due;
    }

    clear() {
        if (this.#timers.length > 0)
            this.#dirty = true;
        this.#timers = [];
    }

    serialize() {
        return {version: 1, timers: this.#timers.map(timer => ({...timer}))};
    }
}
