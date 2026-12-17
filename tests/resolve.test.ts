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
