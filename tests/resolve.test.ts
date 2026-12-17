import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { installFakeChrome, type FakeChrome } from './helpers/fake-chrome';
import {
    extractAppId,
    extractMediaId,
    fetchMediaInfo,
    findShortcode,
    hasMedia,
    lookupCaptured,
    noteFailure,
    ownerOf,
    pickCarouselItem,
    reportFailure,
} from '../src/content/utils/resolve';
import { getImgOrVideoUrl } from '../src/content/utils/fn';

let fake: FakeChrome;
beforeEach(() => {
    fake = installFakeChrome();
});

test('findShortcode reads the code from the address when it is there', () => {
    assert.equal(findShortcode('/p/ABC/', []), 'ABC');
    assert.equal(findShortcode('/reels/ABC/', []), 'ABC');
    assert.equal(findShortcode('/reel/ABC/', []), 'ABC');
    assert.equal(findShortcode('/someone/p/ABC/', []), 'ABC');
    assert.equal(findShortcode('/someone/reel/ABC/', []), 'ABC');
    assert.equal(findShortcode('/stories/someone/123/', []), '123');
});

test('findShortcode falls back to links inside the post when the address has none', () => {
    assert.equal(findShortcode('/', ['/x/', '/p/XYZ/', '/p/OTHER/']), 'XYZ');
    assert.equal(findShortcode('/', ['/someone/reel/RRR/']), 'RRR');
    assert.equal(findShortcode('/', ['/x/', '/y/']), null);
});

test('extractAppId reads the app id from inline script text', () => {
    assert.equal(extractAppId(['nothing', 'a "X-IG-App-ID":"936619743392459" b']), '936619743392459');
    assert.equal(extractAppId(['nothing']), null);
});

test('extractMediaId reads both known shapes and nothing else', () => {
    assert.equal(extractMediaId('<a href="instagram://media?id=123456">'), '123456');
    assert.equal(extractMediaId('{"media_id":"789"}'), '789');
    assert.equal(extractMediaId('<html>no id here</html>'), null);
});

const jsonResponse = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });
const ids = { appId: '1', mediaId: '2' };

test('fetchMediaInfo returns the first item of an ok response and asks the page origin', async () => {
    const urls: string[] = [];
    const result = await fetchMediaInfo(ids, async (url) => {
        urls.push(String(url));
        return new Response(JSON.stringify({ status: 'ok', items: [{ code: 'X' }] }));
    });
    assert.deepEqual(result, { ok: true, value: { code: 'X' } });
    assert.deepEqual(urls, ['/api/v1/media/2/info/']);
});

test('fetchMediaInfo reports an HTTP error with the status', async () => {
    const result = await fetchMediaInfo(ids, jsonResponse(401, {}), 0);
    assert.equal(result.ok, false);
    assert.deepEqual(!result.ok && result.failure.step, 'info-call');
    assert.match(!result.ok ? result.failure.detail : '', /401/);
});

test('fetchMediaInfo reports a 200 that says status fail, with the server message', async () => {
    const result = await fetchMediaInfo(ids, jsonResponse(200, { status: 'fail', message: 'boom' }), 0);
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.failure.step, 'info-call');
    assert.match(!result.ok ? result.failure.detail : '', /boom/);
});

test('fetchMediaInfo reports an ok response without items as a parse failure', async () => {
    const result = await fetchMediaInfo(ids, jsonResponse(200, { status: 'ok', items: [] }), 0);
    assert.equal(!result.ok && result.failure.step, 'parse');
});

test('fetchMediaInfo retries once after a 429 and then succeeds', async () => {
    let calls = 0;
    const result = await fetchMediaInfo(
        ids,
        async () => (++calls === 1 ? new Response('{}', { status: 429 }) : new Response(JSON.stringify({ status: 'ok', items: [{ code: 'X' }] }))),
        0
    );
    assert.equal(calls, 2);
    assert.equal(result.ok, true);
});

test('fetchMediaInfo gives up after two 429 responses', async () => {
    let calls = 0;
    const result = await fetchMediaInfo(ids, async () => (++calls, new Response('{}', { status: 429 })), 0);
    assert.equal(calls, 2);
    assert.equal(!result.ok && result.failure.step, 'info-call');
});

test('fetchMediaInfo turns a network error into a failure instead of throwing', async () => {
    const result = await fetchMediaInfo(ids, async () => { throw new Error('offline'); }, 0);
    assert.equal(!result.ok && result.failure.step, 'info-call');
});

test('lookupCaptured returns a stored post or null', async () => {
    fake.local.posts_data = [['ABC', { code: 'ABC' }]];
    assert.deepEqual(await lookupCaptured('ABC'), { code: 'ABC' });
    assert.equal(await lookupCaptured('NOPE'), null);
    fake.local.posts_data = undefined;
    assert.equal(await lookupCaptured('ABC'), null);
});

test('hasMedia accepts an item with images, videos or a carousel and rejects the rest', () => {
    assert.ok(hasMedia({ image_versions2: { candidates: [{ url: 'u' }] } }));
    assert.ok(hasMedia({ video_versions: [{ url: 'u' }] }));
    assert.ok(hasMedia({ carousel_media: [{}] }));
    assert.ok(!hasMedia({ video_versions: null, image_versions2: null }));
    assert.ok(!hasMedia({}));
});

test('pickCarouselItem clamps the index into the list', () => {
    assert.equal(pickCarouselItem(['a', 'b', 'c'], 99), 'c');
    assert.equal(pickCarouselItem(['a', 'b', 'c'], -1), 'a');
    assert.equal(pickCarouselItem(['a', 'b', 'c'], 1), 'b');
});

test('ownerOf prefers owner, then user, then unknown', () => {
    assert.equal(ownerOf({ owner: { username: 'a' }, user: { username: 'b' } }), 'a');
    assert.equal(ownerOf({ user: { username: 'b' } }), 'b');
    assert.equal(ownerOf({}), 'unknown');
});

test('getImgOrVideoUrl copes with video_versions present but null', () => {
    const image = { video_versions: null, image_versions2: { candidates: [{ url: 'img' }] } };
    assert.equal(getImgOrVideoUrl(image), 'img');
    assert.equal(getImgOrVideoUrl({ video_versions: [{ url: 'vid' }], image_versions2: { candidates: [{ url: 'img' }] } }), 'vid');
    assert.equal(getImgOrVideoUrl({ image_versions2: { candidates: [{ url: 'img' }] } }), 'img');
});

test('reportFailure shows the noted API failure, else the fallback, and clears the note', () => {
    const doc = parseHTML('<html><body></body></html>').document as unknown as Document;
    noteFailure({ step: 'info-call', detail: 'HTTP 401' });
    reportFailure({ step: 'media', detail: 'fallback' }, doc);
    assert.match(doc.getElementById('igdl-toast')!.textContent ?? '', /info-call: HTTP 401/);
    reportFailure({ step: 'media', detail: 'fallback' }, doc);
    assert.match(doc.getElementById('igdl-toast')!.textContent ?? '', /media: fallback/);
});

import { failureFromError, hasCarousel, isFresh } from '../src/content/utils/resolve';
import { isExpired, urlExpiresAtMs } from '../src/shared/expiry';
import { pickProfilePicUrl } from '../src/content/utils/names';

const NOW = Date.UTC(2026, 11, 17) ;
const oe = (ms: number) => Math.floor(ms / 1000).toString(16);
const signed = (ms: number) => `https://scontent.example/v/abc.jpg?stp=x&oe=${oe(ms)}&oh=sig`;

test('urlExpiresAtMs reads the oe timestamp and ignores urls without one', () => {
    assert.equal(urlExpiresAtMs(signed(NOW + 1000)), Math.floor((NOW + 1000) / 1000) * 1000);
    assert.equal(urlExpiresAtMs('https://x/y.jpg'), null);
    assert.equal(urlExpiresAtMs('https://x/y.jpg?oe=zz'), null);
    assert.equal(urlExpiresAtMs('not a url'), null);
});

test('isExpired treats a link close to its expiry as expired', () => {
    assert.equal(isExpired(signed(NOW - 60_000), NOW), true);
    assert.equal(isExpired(signed(NOW + 60_000), NOW), true);
    assert.equal(isExpired(signed(NOW + 3 * 24 * 3600 * 1000), NOW), false);
    assert.equal(isExpired('https://x/y.jpg', NOW), false);
});

test('a captured item with an expired media link is not fresh, any other is', () => {
    const img = (ms: number) => ({ image_versions2: { candidates: [{ url: signed(ms) }] } });
    assert.equal(isFresh(img(NOW - 1000), NOW), false);
    assert.equal(isFresh(img(NOW + 3 * 24 * 3600 * 1000), NOW), true);
    assert.equal(isFresh({ video_versions: [{ url: signed(NOW - 1000) }] }, NOW), false);
    assert.equal(isFresh({ carousel_media: [img(NOW - 1000)] }, NOW), false);
    assert.equal(isFresh({ image_versions2: { candidates: [{ url: 'https://x/y.jpg' }] } }, NOW), true);
});

test('an expired captured profile picture falls back to the page thumbnail', () => {
    const map = new Map<string, unknown>([['alice', signed(Date.now() - 60_000)]]);
    assert.equal(pickProfilePicUrl(map, 'alice', 'https://thumb/a.jpg'), 'https://thumb/a.jpg');
});

test('hasCarousel is false for a null or empty carousel_media key', () => {
    assert.equal(hasCarousel({ carousel_media: null }), false);
    assert.equal(hasCarousel({ carousel_media: [] }), false);
    assert.equal(hasCarousel({}), false);
    assert.equal(hasCarousel({ carousel_media: [{}] }), true);
});

test('failureFromError turns anything thrown into a short media failure', () => {
    assert.deepEqual(failureFromError(new Error('boom')), { step: 'media', detail: 'boom' });
    assert.deepEqual(failureFromError('plain text'), { step: 'media', detail: 'plain text' });
    assert.equal(failureFromError(new Error('x'.repeat(500))).detail.length, 120);
});
