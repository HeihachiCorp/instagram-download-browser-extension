import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createDebugLogger } from '../src/shared/debug';

test('logs a tagged line when debugging is on', () => {
    const log = mock.method(console, 'log', () => {});
    createDebugLogger(() => true)('capture', 'graphql', 3);
    assert.equal(log.mock.callCount(), 1);
    assert.deepEqual(log.mock.calls[0].arguments, ['[igdl] capture', 'graphql', 3]);
    log.mock.restore();
});

test('prints nothing when debugging is off', () => {
    const log = mock.method(console, 'log', () => {});
    createDebugLogger(() => false)('capture', 'x');
    assert.equal(log.mock.callCount(), 0);
    log.mock.restore();
});

test('reads the flag on every call, not once', () => {
    const log = mock.method(console, 'log', () => {});
    let on = false;
    const debug = createDebugLogger(() => on);
    debug('a');
    on = true;
    debug('b');
    assert.equal(log.mock.callCount(), 1);
    log.mock.restore();
});
