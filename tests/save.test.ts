import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeChrome, type FakeChrome } from './helpers/fake-chrome';
import { applyCapture, findValueByKey, limitMapSize, MAP_LIMIT } from '../src/shared/save';

let fake: FakeChrome;
beforeEach(() => {
    fake = installFakeChrome();
});

test('limitMapSize drops the oldest entries first', () => {
    const map = new Map<string, number>([['a', 1], ['b', 2], ['c', 3]]);
    limitMapSize(map, 2);
    assert.deepEqual([...map.keys()], ['b', 'c']);
});

test('findValueByKey finds a nested key and returns undefined when absent', () => {
    assert.equal(findValueByKey({ a: { b: [{ c: 1 }], target: 'x' } }, 'target'), 'x');
    assert.equal(findValueByKey({ a: { b: 1 } }, 'nope'), undefined);
});

test('upsert moves an existing key to the end and replaces its value', async () => {
    fake.local.highlights_data = [['a', 1], ['b', 2]];
    await applyCapture({ type: 'upsert', key: 'highlights_data', entries: [['a', 9]] });
    assert.deepEqual(fake.local.highlights_data, [['b', 2], ['a', 9]]);
});

test('upsert keeps only the newest MAP_LIMIT entries', async () => {
    const entries: Array<[string, number]> = Array.from({ length: MAP_LIMIT + 5 }, (_, i) => [`k${i}`, i]);
    await applyCapture({ type: 'upsert', key: 'reels_edges_data', entries });
    const stored = fake.local.reels_edges_data as Array<[string, number]>;
    assert.equal(stored.length, MAP_LIMIT);
    assert.equal(stored[0][0], 'k5');
    assert.equal(stored.at(-1)![0], `k${MAP_LIMIT + 4}`);
});

test('trayMerge replaces a reel with the same id and merges the reels object', async () => {
    fake.local.reels = { x: 1 };
    fake.local.reels_media = [{ id: '1', v: 'old' }, { id: '2', v: 'keep' }];
    await applyCapture({ type: 'trayMerge', reels: { y: 2 }, reelsMedia: [{ id: '1', v: 'new' }] });
    assert.deepEqual(fake.local.reels, { x: 1, y: 2 });
    assert.deepEqual(fake.local.reels_media, [{ id: '2', v: 'keep' }, { id: '1', v: 'new' }]);
});

test('storyUser fills both lookup maps', async () => {
    await applyCapture({ type: 'storyUser', username: 'alice', userId: '123' });
    assert.deepEqual(fake.local.stories_user_ids, [['alice', '123']]);
    assert.deepEqual(fake.local.id_to_username_map, [['123', 'alice']]);
});

test('twenty concurrent writers to the same key lose nothing', async () => {
    fake.delayMs = 10;
    await Promise.all(
        Array.from({ length: 20 }, (_, i) => applyCapture({ type: 'upsert', key: 'threads', entries: [[`code${i}`, { i }]] }))
    );
    const stored = new Map(fake.local.threads as Array<[string, unknown]>);
    assert.equal(stored.size, 20);
});
