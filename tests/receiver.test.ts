import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleWindowMessage } from '../src/capture-receiver';
import { CAPTURE_TAG } from '../src/shared/capture';
import { MESSAGE_CAPTURE } from '../src/constants';

const valid = { tag: CAPTURE_TAG, method: 'POST', url: 'https://www.instagram.com/api/graphql', body: '{}' };

test('forwards a valid capture from the same window once', () => {
    const win = {};
    const sent: unknown[] = [];
    handleWindowMessage({ source: win, data: valid }, win, async (m) => { sent.push(m); });
    assert.deepEqual(sent, [{ type: MESSAGE_CAPTURE, data: valid }]);
});

test('ignores messages from other windows', () => {
    const sent: unknown[] = [];
    handleWindowMessage({ source: {}, data: valid }, {}, async (m) => { sent.push(m); });
    assert.equal(sent.length, 0);
});

test('ignores data with a wrong tag or shape', () => {
    const win = {};
    const sent: unknown[] = [];
    for (const data of [{ ...valid, tag: 'other' }, { tag: CAPTURE_TAG }, null, 'text']) {
        handleWindowMessage({ source: win, data }, win, async (m) => { sent.push(m); });
    }
    assert.equal(sent.length, 0);
});

test('a send that throws or rejects is swallowed', async () => {
    const win = {};
    assert.doesNotThrow(() => handleWindowMessage({ source: win, data: valid }, win, () => { throw new Error('no receiver'); }));
    assert.doesNotThrow(() => handleWindowMessage({ source: win, data: valid }, win, () => Promise.reject(new Error('closed'))));
    await new Promise((r) => setTimeout(r, 5));
});
