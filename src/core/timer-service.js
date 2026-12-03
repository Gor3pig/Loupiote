// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Keeps the timers running and says when one ends. It looks at the clock at least every 30 seconds
// rather than trusting one long wait, so that a suspended computer or a changed clock is noticed.
// A timer that ended while Loupiote was not running (the session locked, logged out) is said once, when the
// service starts. Everything it needs from the shell comes in as arguments.

const CHECK_EVERY_MS = 30_000;

export class TimerService {
    #list;
    #scheduler;
    #notify;
    #onChange;
    #log;
    #pending = null;
    #destroyed = false;

    /**
     * @param {object} options
     * @param {import('./timers.js').TimerList} options.list
     * @param {{now: () => number, timeout: (ms: number) => {promise: Promise<void>, cancel: () => void}}} options.scheduler
     * @param {(timer: object, info: {late: boolean}) => void} options.notify - says that a timer ended
     * @param {() => void} [options.onChange] - the list changed and should be saved
     * @param {{guard: Function}} [options.log]
     */
    constructor({list, scheduler, notify, onChange = () => {}, log = null}) {
        this.#list = list;
        this.#scheduler = scheduler;
        this.#notify = notify;
        this.#onChange = onChange;
        this.#log = log;
    }

    /** Announces the timers that ended while Loupiote was away, then starts watching the clock. */
    start() {
        this.#announce(true);
        this.#arm();
    }

    get full() {
        return this.#list.full;
    }

    /** The time, in milliseconds (the scheduler's clock). */
    now() {
        return this.#scheduler.now();
    }

    running() {
        return this.#list.running();
    }

    /** Starts a timer; null when ten are already running. */
    startTimer(label, seconds) {
        const timer = this.#list.add({label, seconds}, this.#scheduler.now());
        if (!timer)
            return null;
        this.#onChange();
        this.#arm();
        return timer;
    }

    cancel(id) {
        if (!this.#list.cancel(id))
            return false;
        this.#onChange();
        this.#arm();
        return true;
    }

    /** Erases every timer (the history was cleared). */
    clear() {
        this.#list.clear();
        this.#onChange();
        this.#arm();
    }

    destroy() {
        this.#destroyed = true;
        this.#pending?.cancel();
        this.#pending = null;
    }

    #announce(late) {
        const due = this.#list.takeDue(this.#scheduler.now());
        if (due.length === 0)
            return;
        // Saved before the notifications, so that a timer is never said twice, even if one of them fails.
        this.#onChange();
        for (const timer of due) {
            const say = () => this.#notify(timer, {late});
            if (this.#log)
                this.#log.guard('notifying that a timer ended', say, null);
            else
                say();
        }
    }

    #arm() {
        this.#pending?.cancel();
        this.#pending = null;
        const next = this.#list.nextEnd;
        if (this.#destroyed || next === null)
            return;
        const wait = Math.max(0, Math.min(next - this.#scheduler.now(), CHECK_EVERY_MS));
        const pending = this.#scheduler.timeout(wait);
        this.#pending = pending;
        pending.promise.then(() => {
            if (this.#destroyed || this.#pending !== pending)
                return;
            this.#pending = null;
            this.#announce(false);
            this.#arm();
        });
    }
}
