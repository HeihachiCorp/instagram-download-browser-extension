import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickProfilePicUrl, posterFromArticle, posterFromLinks } from '../src/content/utils/names';
import { threadsMediaUrls } from '../src/content/threads/media';
import { handleVideoMaskClip } from '../src/content/utils/video';
import { storageCache } from '../src/content/utils/storage';
import { CONFIG_LIST } from '../src/constants';
import { page } from './helpers/dom-fixtures';

test('the captured profile picture wins over the page thumbnail', () => {
    const map = new Map<string, unknown>([['alice', 'https://hd/alice.jpg']]);
    assert.equal(pickProfilePicUrl(map, 'alice', 'https://thumb/a.jpg'), 'https://hd/alice.jpg');
});

test('the page thumbnail is used when nothing was captured, and null when there is none', () => {
    assert.equal(pickProfilePicUrl(new Map(), 'alice', 'https://thumb/a.jpg'), 'https://thumb/a.jpg');
    assert.equal(pickProfilePicUrl(new Map(), 'alice', null), null);
    assert.equal(pickProfilePicUrl(new Map(), null, null), null);
    assert.equal(pickProfilePicUrl(new Map([['alice', 42]]), 'alice', 'https://thumb/a.jpg'), 'https://thumb/a.jpg');
});

test('posterFromLinks takes the first single segment link, else highlights', () => {
    assert.equal(posterFromLinks(['/a/b/', '/alice/']), 'alice');
    assert.equal(posterFromLinks([null, '/stories/x/1/']), 'highlights');
    assert.equal(posterFromLinks([]), 'highlights');
});

test('posterFromArticle returns the author from the header, not a tagged account earlier in the page', () => {
    const doc = page(
        '<article><div class="media"><a href="/bob_tagged/">tag</a></div><header><a href="/explore/">x</a><a href="/alice/">alice</a></header></article>'
    );
    assert.equal(posterFromArticle(doc.querySelector('article')!), 'alice');
});

test('posterFromArticle is undefined without a header, never the first link', () => {
    const doc = page('<article><a href="/bob_tagged/">tag</a></article>');
    assert.equal(posterFromArticle(doc.querySelector('article')!), undefined);
});

test('threadsMediaUrls lists every carousel item in order', () => {
    const post = { carousel_media: [{ image_versions2: { candidates: [{ url: 'u1' }] } }, { video_versions: [{ url: 'u2' }] }, {}] };
    assert.deepEqual(threadsMediaUrls(post), ['u1', 'u2']);
});

test('threadsMediaUrls falls back from a single media to inline media and keeps a giphy first', () => {
    assert.deepEqual(threadsMediaUrls({ video_versions: [{ url: 'v' }] }), ['v']);
    assert.deepEqual(threadsMediaUrls({ text_post_app_info: { linked_inline_media: { video_versions: [{ url: 'inline' }] } } }), ['inline']);
    assert.deepEqual(
        threadsMediaUrls({ giphy_media_info: { first_party_cdn_proxied_images: { fixed_height: { webp: 'g' } } }, image_versions2: { candidates: [{ url: 'i' }] } }),
        ['g', 'i']
    );
    assert.deepEqual(threadsMediaUrls({}), []);
});

test('the video controls hack does nothing at all when its setting is off', () => {
    storageCache.settings = { setting_enable_video_controls: false };
    const video = { dataset: {} as Record<string, string>, style: {} as Record<string, string>, controls: false };
    handleVideoMaskClip({} as HTMLDivElement, video as unknown as HTMLVideoElement);
    assert.deepEqual(video.dataset, {});
    assert.equal(video.controls, false);
});

test('the dead explore clickthrough setting is gone', () => {
    assert.ok(!CONFIG_LIST.includes('setting_enable_explore_video_clickthrough'));
});
