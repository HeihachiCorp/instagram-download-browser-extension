import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScheduler } from '../src/content/utils/scheduler';

function fakeClock() {
    let now = 0;
    let nextId = 0;
    let hidden = false;
    const timers = new Map<number, { at: number; fn: () => void }>();
    return {
        deps: {
            setTimer: (fn: () => void, ms: number) => {
                const id = ++nextId;
                timers.set(id, { at: now + ms, fn });
                return id;
            },
            clearTimer: (h: unknown) => void timers.delete(h as number),
            isHidden: () => hidden,
            now: () => now,
        },
        setHidden: (v: boolean) => { hidden = v; },
        advance(ms: number) {
            const end = now + ms;
            for (;;) {
                const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
                if (!due) break;
                now = due[1].at;
                timers.delete(due[0]);
                due[1].fn();
            }
            now = end;
        },
    };
}

test('one notification runs once after the quiet delay', () => {
    const clock = fakeClock();
    let runs = 0;
    const s = createScheduler(() => runs++, {}, clock.deps);
    s.notify();
    clock.advance(249);
    assert.equal(runs, 0);
    clock.advance(1);
    assert.equal(runs, 1);
});

test('a burst of notifications coalesces into a single run', () => {
    const clock = fakeClock();
    let runs = 0;
    const s = createScheduler(() => runs++, {}, clock.deps);
    for (let i = 0; i < 50; i++) {
        s.notify();
        clock.advance(2);
    }
    assert.equal(runs, 0);
    clock.advance(300);
    assert.equal(runs, 1);
});

test('constant activity cannot starve the run', () => {
    const clock = fakeClock();
    const runAt: number[] = [];
    const s = createScheduler(() => runAt.push(clock.deps.now()), {}, clock.deps);
    for (let t = 0; t < 5000; t += 100) {
        s.notify();
        clock.advance(100);
    }
    assert.ok(runAt.length >= 2, `runs: ${runAt.length}`);
    assert.ok(runAt[0] <= 2000);
    for (let i = 1; i < runAt.length; i++) assert.ok(runAt[i] - runAt[i - 1] <= 2000);
});

test('does not run while the page is hidden and runs again after the next notification', () => {
    const clock = fakeClock();
    let runs = 0;
    const s = createScheduler(() => runs++, {}, clock.deps);
    clock.setHidden(true);
    s.notify();
    clock.advance(1000);
    assert.equal(runs, 0);
    clock.setHidden(false);
    s.notify();
    clock.advance(300);
    assert.equal(runs, 1);
});

test('dispose cancels a pending run and ignores later notifications', () => {
    const clock = fakeClock();
    let runs = 0;
    const s = createScheduler(() => runs++, {}, clock.deps);
    s.notify();
    s.dispose();
    s.notify();
    clock.advance(5000);
    assert.equal(runs, 0);
});
