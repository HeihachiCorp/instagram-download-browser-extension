import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAPTURE_TAG, classifyRequest, isCaptureMessage, parseCapture, type CaptureMessage } from '../src/shared/capture';
import type { ParsedCapture } from '../src/shared/save';

const IG = 'https://www.instagram.com';
const msg = (method: string, url: string, body: string): CaptureMessage => ({ tag: CAPTURE_TAG, method, url, body });
const fixture = (name: string) => JSON.parse(readFileSync(`tests/fixtures/${name}.json`, 'utf8'))[0] as { method: string; pathname: string; body: string };
const fromFixture = (name: string) => {
    const f = fixture(name);
    return msg(f.method, IG + f.pathname, f.body);
};
const upserts = (parsed: ParsedCapture[], key: string) =>
    parsed.flatMap((p) => (p.type === 'upsert' && p.key === key ? p.entries : []));

test('classifies the requests the extension cares about', () => {
    assert.equal(classifyRequest('POST', '/graphql/query', IG), 'graphql');
    assert.equal(classifyRequest('POST', `${IG}/graphql/query?x=1`, IG), 'graphql');
    assert.equal(classifyRequest('POST', '/api/graphql', IG), 'api-graphql');
    assert.equal(classifyRequest('POST', '/ajax/bulk-route-definitions/', IG), 'route-definitions');
    assert.equal(classifyRequest('GET', '/api/v1/feed/reels_media/?reel_ids=1', IG), 'tray');
    assert.equal(classifyRequest('GET', '/api/v1/media/123456789/info/', IG), 'post-info');
    assert.equal(classifyRequest('POST', 'https://www.threads.com/graphql/query', 'https://www.threads.com'), 'threads-graphql');
    assert.equal(classifyRequest('POST', '/ajax/route-definition/', 'https://www.threads.com'), 'threads-route');
});

test('ignores everything else', () => {
    assert.equal(classifyRequest('GET', '/api/v1/other/', IG), null);
    assert.equal(classifyRequest('GET', '/graphql/query', IG), null);
    assert.equal(classifyRequest('POST', 'https://i.instagram.com/api/graphql', IG), null);
    assert.equal(classifyRequest('GET', '/api/v1/feed/reels_media/', IG), null);
    assert.equal(classifyRequest('POST', 'not a url', 'also not'), null);
});

test('isCaptureMessage rejects a wrong tag, missing fields and non-objects', () => {
    assert.ok(isCaptureMessage(msg('GET', 'u', 'b')));
    assert.ok(!isCaptureMessage({ ...msg('GET', 'u', 'b'), tag: 'other' }));
    assert.ok(!isCaptureMessage({ tag: CAPTURE_TAG, method: 'GET', url: 'u' }));
    assert.ok(!isCaptureMessage(null));
    assert.ok(!isCaptureMessage('igdl-capture-v1'));
});

test('a stories route payload yields the username to user id pair', () => {
    const body = 'for (;;);' + JSON.stringify({
        payload: { payloads: {
            '/stories/alice/': { result: { exports: { rootView: { props: { user_id: '123' } } } } },
            '/stories/highlights/55/': { result: { exports: { rootView: { props: { user_id: '999' } } } } },
        } },
    });
    assert.deepEqual(parseCapture(msg('POST', `${IG}/ajax/bulk-route-definitions/`, body)), [{ type: 'storyUser', username: 'alice', userId: '123' }]);
});

test('a captured post route payload yields nothing', () => {
    assert.deepEqual(parseCapture(fromFixture('route-defs')), []);
});

test('highlights feed fills highlights_data and stories_reels_media with the same ids', () => {
    const parsed = parseCapture(fromFixture('highlights'));
    const a = upserts(parsed, 'highlights_data').map(([k]) => k);
    const b = upserts(parsed, 'stories_reels_media').map(([k]) => k);
    assert.ok(a.length > 0);
    assert.deepEqual(a, b);
});

test('the same body parses identically on /graphql/query and /api/graphql', () => {
    const f = fixture('highlights');
    const viaApi = parseCapture(msg('POST', `${IG}/api/graphql`, f.body));
    const viaQuery = parseCapture(msg('POST', `${IG}/graphql/query`, f.body));
    assert.deepEqual(viaApi, viaQuery);
    assert.ok(viaApi.length > 0);
});

test('reels feed fills reels_edges_data keyed by the media code', () => {
    const f = fixture('reels-home');
    const edges = JSON.parse(f.body).data.xdt_api__v1__clips__home__connection_v2.edges;
    const entries = upserts(parseCapture(fromFixture('reels-home')), 'reels_edges_data');
    assert.equal(entries.length, edges.length);
    assert.deepEqual(entries.map(([k]) => k), edges.map((e: any) => e.node.media.code));
});

test('post web info fills posts_data keyed by the shortcode', () => {
    const items = JSON.parse(fixture('post-webinfo').body).data.xdt_api__v1__media__shortcode__web_info.items;
    const entries = upserts(parseCapture(fromFixture('post-webinfo')), 'posts_data');
    assert.deepEqual(entries.map(([k]) => k), items.map((i: any) => i.code));
});

test('media info responses fill posts_data and harvest profile pictures', () => {
    for (const name of ['post-info-image', 'post-info-video', 'post-info-carousel']) {
        const parsed = parseCapture(fromFixture(name));
        const body = JSON.parse(fixture(name).body);
        assert.deepEqual(upserts(parsed, 'posts_data').map(([k]) => k), [body.items[0].code], name);
        for (const [username, url] of upserts(parsed, 'user_profile_pic_url')) {
            assert.equal(typeof username, 'string');
            assert.match(String(url), /^https:\/\/scontent\.invalid\//);
        }
    }
});

test('any user object with hd_profile_pic_url_info gives a username to url entry', () => {
    const body = JSON.stringify({ data: { x: [{ user: { username: 'u1', hd_profile_pic_url_info: { url: 'https://h/p.jpg' } } }] } });
    assert.deepEqual(upserts(parseCapture(msg('POST', `${IG}/api/graphql`, body)), 'user_profile_pic_url'), [['u1', 'https://h/p.jpg']]);
});

test('the home stories tray response becomes a trayMerge', () => {
    const body = JSON.stringify({ reels: { a: 1 }, reels_media: [{ id: '7' }] });
    assert.deepEqual(parseCapture(msg('GET', `${IG}/api/v1/feed/reels_media/?reel_ids=7`, body)), [
        { type: 'trayMerge', reels: { a: 1 }, reelsMedia: [{ id: '7' }] },
    ]);
});

const threadItem = (code: string) => ({ post: { code } });
const threadsCases: Array<[string, unknown]> = [
    ['feedData node.text_post_app_thread', { data: { feedData: { edges: [{ node: { text_post_app_thread: { thread_items: [threadItem('T1')] } } }] } } }],
    ['feedData node.thread_items', { data: { feedData: { edges: [{ node: { thread_items: [threadItem('T1')] } }] } } }],
    ['feedData text_post_app_thread', { data: { feedData: { edges: [{ text_post_app_thread: { thread_items: [threadItem('T1')] } }] } } }],
    ['mediaData', { data: { mediaData: { edges: [{ node: { thread_items: [threadItem('T1')] } }] } } }],
    ['data.data.edges', { data: { data: { edges: [{ node: { thread_items: [threadItem('T1')] } }] } } }],
    ['results', { data: { results: { edges: [{ node: { thread_items: [threadItem('T1')] } }] } } }],
    ['replyPost', { data: { replyPost: threadItem('T1') } }],
    ['searchResults', { data: { searchResults: { edges: [{ node: { thread: { thread_items: [threadItem('T1')] } } }] } } }],
];
for (const [name, json] of threadsCases) {
    test(`threads shape ${name} fills threads keyed by post code`, () => {
        const parsed = parseCapture(msg('POST', 'https://www.threads.com/graphql/query', JSON.stringify(json)));
        assert.deepEqual(upserts(parsed, 'threads').map(([k]) => k), ['T1']);
    });
}

test('threads route-definition search results are parsed from for(;;); segments', () => {
    const seg = JSON.stringify({ payload: { searchResults: { edges: [{ node: { thread: { thread_items: [threadItem('T9')] } } }] } } });
    const parsed = parseCapture(msg('POST', 'https://www.threads.com/ajax/route-definition/', `for (;;);${seg}for (;;);${seg}`));
    assert.ok(upserts(parsed, 'threads').every(([k]) => k === 'T9'));
    assert.ok(upserts(parsed, 'threads').length >= 1);
});

test('bodies that are not what we expect parse to nothing and never throw', () => {
    for (const body of ['<html>error</html>', '', 'null', '{"data":null}', '[]', '{"data":{"xdt_api__v1__feed__reels_media__connection":{"edges":"x"}}}', 'x'.repeat(5_000_000)]) {
        for (const url of [`${IG}/api/graphql`, `${IG}/graphql/query`, `${IG}/ajax/bulk-route-definitions/`, `${IG}/api/v1/media/123456789/info/`, 'https://www.threads.com/graphql/query']) {
            assert.deepEqual(parseCapture(msg(url.includes('/info/') ? 'GET' : 'POST', url, body)), [], `${url} ${body.slice(0, 20)}`);
        }
    }
});
