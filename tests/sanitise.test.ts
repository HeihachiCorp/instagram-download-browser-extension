import { test } from 'node:test';
import assert from 'node:assert/strict';
import sanitise from '../scripts/sanitise';

const sample = () => ({
    pk: '1234567890123',
    code: 'CxYz123abcd',
    taken_at: 1700000000,
    is_video: false,
    user: { pk: '1234567890123', username: 'alice_real', full_name: 'Alice Real', profile_pic_url: 'https://scontent-xyz1.cdninstagram.com/v/t51/pic_n.jpg?oh=SIG&oe=1' },
    caption: { text: 'my secret caption' },
    image_versions2: {
        candidates: [{ url: 'https://scontent-xyz1.cdninstagram.com/v/t51/abc_n.jpg?oh=SIG&oe=1', width: 1080 }],
    },
    nothing: null,
});

const keyPaths = (v: unknown, prefix = ''): string[] =>
    v && typeof v === 'object'
        ? Object.entries(v as Record<string, unknown>).flatMap(([k, x]) =>
              Array.isArray(v) ? keyPaths(x, `${prefix}[]`) : [`${prefix}.${k}`, ...keyPaths(x, `${prefix}.${k}`)]
          )
        : [];

test('removes every identifying value from the output', () => {
    const text = JSON.stringify(sanitise(sample()));
    for (const secret of ['alice_real', 'Alice Real', '1234567890123', 'my secret caption', 'scontent-xyz1', 'SIG', 'CxYz123abcd']) {
        assert.ok(!text.includes(secret), `leaked: ${secret}`);
    }
});

test('keeps all keys and the structure', () => {
    assert.deepEqual(keyPaths(sanitise(sample())), keyPaths(sample()));
});

test('maps the same id to the same value everywhere and not to itself', () => {
    const out = sanitise(sample()) as any;
    assert.equal(out.pk, out.user.pk);
    assert.notEqual(out.pk, '1234567890123');
    assert.equal(out.pk.length, '1234567890123'.length);
});

test('replaces a URL with a numbered asset name that keeps only the extension', () => {
    const out = sanitise(sample()) as any;
    const candidate = out.image_versions2.candidates[0].url;
    assert.match(candidate, /^https:\/\/scontent\.invalid\/asset_\d+\.jpg$/);
    assert.notEqual(candidate, out.user.profile_pic_url);
    const same = sanitise({ a: 'https://h/x/abc_n.jpg?q=1', b: 'https://other/y/abc_n.jpg' }) as any;
    assert.equal(same.a, same.b);
});

test('sanitises JSON carried inside a string body and keeps its for(;;); prefix', () => {
    const body = 'for (;;);' + JSON.stringify({ payloads: { '/stories/alice_real/': { user_id: '1234567890123' } } });
    const out = sanitise({ method: 'POST', pathname: '/ajax/bulk-route-definitions/', body, user: { username: 'alice_real' } }) as any;
    assert.ok(out.body.startsWith('for (;;);'));
    assert.ok(!out.body.includes('alice_real'));
    assert.ok(!out.body.includes('1234567890123'));
    assert.deepEqual(Object.keys(JSON.parse(out.body.slice('for (;;);'.length)).payloads).length, 1);
});

test('scrubs a username that only appears inside a string body', () => {
    const body = JSON.stringify({ data: { user: { username: 'bob_real', pk: '99887766554433' } }, note: 'bob_real posted' });
    const out = sanitise([{ method: 'POST', pathname: '/graphql/query', status: 200, body }]) as any;
    assert.ok(!out[0].body.includes('bob_real'));
    assert.ok(!out[0].body.includes('99887766554433'));
});

test('redacts @handles and URLs inside free text, translations and dash manifests', () => {
    const out = sanitise({
        text_translation: 'Winner @heisman_x picked',
        note: 'thanks @some.handle_1 see https://cdn.example.com/a/b.jpg?sig=SECRET now',
        video_dash_manifest: '<MPD><BaseURL>https://cdn.example.com/v.mp4?sig=SECRET</BaseURL></MPD>',
    }) as any;
    const text = JSON.stringify(out);
    for (const secret of ['heisman_x', 'some.handle_1', 'cdn.example.com', 'SECRET']) assert.ok(!text.includes(secret), `leaked: ${secret}`);
});

test('redacts opaque tokens whose decoded form carries an id', () => {
    const encoded = Buffer.from(JSON.stringify({ viewer: '1234567890123', ts: 1700000000 })).toString('base64');
    const out = sanitise({
        organic_tracking_token: encoded,
        end_cursor: 'short',
        client_cache_key: 'MzAwMDAwMDAwMDAwMDAwMDAwMA==.2',
        edges: [{ node: { logging_info_token: encoded } }],
    });
    const text = JSON.stringify(out);
    assert.ok(!text.includes(encoded));
    assert.ok(!text.includes('short'));
    assert.ok(!text.includes('MzAwMDAw'));
    assert.deepEqual(Object.keys(out as object), ['organic_tracking_token', 'end_cursor', 'client_cache_key', 'edges']);
});

test('redacts any long opaque string but keeps paths and numeric ids usable', () => {
    const opaque = 'QWxhZGRpbjpvcGVuIHNlc2FtZQ' + 'x'.repeat(10);
    const out = sanitise({ blob: opaque, pathname: '/ajax/bulk-route-definitions/', strong_id__: '3000000000000000000_1234567890' }) as any;
    assert.ok(!JSON.stringify(out).includes('QWxhZGRpbjpvcGVuIHNlc2FtZQ'));
    assert.equal(out.pathname, '/ajax/bulk-route-definitions/');
    assert.match(out.strong_id__, /^\d+_\d+$/);
    assert.ok(!out.strong_id__.includes('3000000000000000000'));
});

test('maps every key ending in code, not just code and shortcode', () => {
    const out = sanitise({ media_code: 'CxYz123abcd', code: 'CxYz123abcd', codecs: 'avc1.64001f' }) as any;
    assert.ok(!JSON.stringify(out).includes('CxYz123abcd'));
    assert.equal(out.media_code, out.code);
    assert.equal(out.codecs, 'avc1.64001f');
});

test('leaves non-identifying values alone', () => {
    const out = sanitise(sample()) as any;
    assert.equal(out.taken_at, 1700000000);
    assert.equal(out.is_video, false);
    assert.equal(out.nothing, null);
    assert.equal(out.image_versions2.candidates[0].width, 1080);
});
