import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQueue } from '../src/shared/queue';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('runs tasks in submission order even when an earlier one is slower', async () => {
    const run = createQueue();
    const order: string[] = [];
    await Promise.all([
        run(async () => { await sleep(30); order.push('A'); }),
        run(async () => { order.push('B'); }),
        run(async () => { await sleep(5); order.push('C'); }),
    ]);
    assert.deepEqual(order, ['A', 'B', 'C']);
});

test('never runs two tasks at the same time', async () => {
    const run = createQueue();
    let active = 0;
    let max = 0;
    await Promise.all(
        Array.from({ length: 10 }, () =>
            run(async () => {
                max = Math.max(max, ++active);
                await sleep(2);
                active--;
            })
        )
    );
    assert.equal(max, 1);
});

test('a rejected task rejects only its own promise', async () => {
    const run = createQueue();
    const failing = run(async () => { throw new Error('boom'); });
    const after = run(async () => 'ok');
    await assert.rejects(failing, /boom/);
    assert.equal(await after, 'ok');
});

test('resolves with the task result', async () => {
    assert.equal(await createQueue()(async () => 42), 42);
});
