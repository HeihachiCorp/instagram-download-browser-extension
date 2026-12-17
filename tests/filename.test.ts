import { test } from 'node:test';
import assert from 'node:assert/strict';
import dayjs from 'dayjs';
import { getFilenameFromUrl } from '../src/content/utils/filename';

test('uses the template with a unix timestamp when datetime formatting is off', async () => {
    const name = await getFilenameFromUrl({
        url: 'https://x/y/123_n.jpg',
        username: 'alice',
        id: '42',
        datetime: dayjs.unix(1700000000),
    });
    assert.equal(name, 'alice-42-1700000000');
});

test('falls back to the id alone when there is no username', async () => {
    const name = await getFilenameFromUrl({ url: 'https://x/y/123_n.jpg', id: '42' });
    assert.equal(name, '42');
});

test('appends the carousel index to the id', async () => {
    const name = await getFilenameFromUrl({ url: 'https://x/y/123_n.jpg', id: '42', index: 3 });
    assert.equal(name, '42_3');
});

test('hashes an id longer than 40 characters into digits', async () => {
    const name = await getFilenameFromUrl({ url: 'https://x/y/123_n.jpg', id: 'a'.repeat(41) });
    assert.match(name, /^\d+$/);
});

test('uses the CDN file name when there is no id', async () => {
    const name = await getFilenameFromUrl({ url: 'https://x/y/123_n.jpg' });
    assert.equal(name, '123_n');
});
