export interface SchedulerDeps {
    setTimer(fn: () => void, ms: number): unknown;
    clearTimer(handle: unknown): void;
    isHidden(): boolean;
    now(): number;
}

const browserDeps: SchedulerDeps = {
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    isHidden: () => document.hidden,
    now: () => performance.now(),
};

/**
 * Coalesces bursts of notifications (DOM mutations) into one `run`: it fires after `delayMs` of quiet,
 * but never later than `maxWaitMs` after the first notification, so constant activity cannot starve it.
 * While the page is hidden the run is skipped; the next notification arms it again.
 */
export function createScheduler(
    run: () => void,
    opts: { delayMs?: number; maxWaitMs?: number } = {},
    deps: SchedulerDeps = browserDeps
): { notify(): void; dispose(): void } {
    const delayMs = opts.delayMs ?? 250;
    const maxWaitMs = opts.maxWaitMs ?? 2000;
    let timer: unknown = null;
    let firstAt = 0;
    let disposed = false;

    const fire = () => {
        timer = null;
        if (disposed || deps.isHidden()) return;
        run();
    };

    return {
        notify() {
            if (disposed) return;
            const now = deps.now();
            if (timer === null) firstAt = now;
            else deps.clearTimer(timer);
            timer = deps.setTimer(fire, Math.min(delayMs, Math.max(0, firstAt + maxWaitMs - now)));
        },
        dispose() {
            disposed = true;
            if (timer !== null) deps.clearTimer(timer);
            timer = null;
        },
    };
}
