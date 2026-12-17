import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import dayjs from 'dayjs';
import { parseHTML } from 'linkedom';
import { extensionFor, getFilenameFromUrl, sanitiseFilename } from '../src/content/utils/filename';
import { triggerDownload } from '../src/shared/download';
import { downloadResource } from '../src/content/utils/fn';

test('sanitiseFilename replaces characters Windows and Android reject', () => {
    assert.equal(sanitiseFilename('a/b:c'), 'a_b_c');
    assert.equal(sanitiseFilename('what?*"<>|'), 'what______');
    assert.equal(sanitiseFilename('tab\tname'), 'tab_name');
});

test('sanitiseFilename trims dots and spaces at the ends and never returns an empty name', () => {
    assert.equal(sanitiseFilename('  name. '), 'name');
    assert.equal(sanitiseFilename('...'), 'download');
    assert.equal(sanitiseFilename(''), 'download');
});

test('sanitiseFilename keeps accented and non latin text', () => {
    assert.equal(sanitiseFilename('été-猫'), 'été-猫');
});

test('a username with a slash cannot put a slash in the file name', async () => {
    const name = await getFilenameFromUrl({ url: 'https://x/y/1.jpg', username: 'a/b', id: '42', datetime: dayjs.unix(1700000000) });
    assert.ok(!name.includes('/'));
    assert.equal(name, 'a_b-42-1700000000');
});

test('extensionFor uses the content type when it is specific', () => {
    assert.equal(extensionFor('image/jpeg', 'https://x/y/z'), 'jpeg');
    assert.equal(extensionFor('video/mp4; codecs=avc1', 'https://x/y/z'), 'mp4');
});

test('extensionFor falls back to the url for octet-stream or a missing type', () => {
    assert.equal(extensionFor('application/octet-stream', 'https://x/y/z.mp4?e=1'), 'mp4');
    assert.equal(extensionFor(null, 'https://x/y/z.webp'), 'webp');
    assert.equal(extensionFor(undefined, 'https://x/y/z'), 'jpg');
    assert.equal(extensionFor('application/octet-stream', 'https://x/y/z'), 'jpg');
});

const fakeDoc = () => {
    const anchor = { href: '', download: '', clicked: 0, removed: 0, click() { this.clicked++; }, remove() { this.removed++; } };
    const doc = { createElement: () => anchor, body: { appendChild() {} } } as unknown as Document;
    return { doc, anchor };
};

test('triggerDownload clicks a named link and revokes the blob url only after the delay', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { doc, anchor } = fakeDoc();
    const revoked: string[] = [];
    triggerDownload(doc, 'blob:abc', 'file.zip', 10_000, (u) => revoked.push(u));
    assert.equal(anchor.download, 'file.zip');
    assert.equal(anchor.href, 'blob:abc');
    assert.equal(anchor.clicked, 1);
    assert.equal(anchor.removed, 1);
    assert.deepEqual(revoked, []);
    mock.timers.tick(9_999);
    assert.deepEqual(revoked, []);
    mock.timers.tick(1);
    assert.deepEqual(revoked, ['blob:abc']);
    mock.timers.reset();
});

test('downloadResource saves the file under the sanitised name with the right extension', async () => {
    const { doc, anchor } = fakeDoc();
    await downloadResource(
        { url: 'https://x/y/z', username: 'alice', id: '42', datetime: dayjs.unix(1700000000) },
        { fetchImpl: async () => new Response(new Blob(['x'], { type: 'video/mp4' })), doc }
    );
    assert.equal(anchor.download, 'alice-42-1700000000.mp4');
    assert.equal(anchor.clicked, 1);
});

test('downloadResource shows a toast and saves nothing on an HTTP error', async () => {
    const doc = parseHTML('<html><body></body></html>').document as unknown as Document;
    await downloadResource({ url: 'https://x/y/z.jpg', id: '1' }, { fetchImpl: async () => new Response('no', { status: 403 }), doc });
    assert.match(doc.getElementById('igdl-toast')?.textContent ?? '', /download: HTTP 403/);
    assert.equal(doc.querySelectorAll('a').length, 0);
});

test('downloadResource shows a toast when the request itself fails', async () => {
    const dom = parseHTML('<html><body></body></html>').document as unknown as Document;
    await downloadResource({ url: 'https://x/y/z.jpg', id: '1' }, { fetchImpl: async () => { throw new Error('blocked'); }, doc: dom });
    assert.match(dom.getElementById('igdl-toast')?.textContent ?? '', /blocked/);
});

test('an invalid datetime never reaches the file name', async () => {
    const name = await getFilenameFromUrl({ url: 'https://x/y/1.jpg', username: 'alice', id: '42', datetime: dayjs.unix(undefined as unknown as number) });
    assert.ok(!name.includes('Invalid'), name);
    assert.equal(name, '42');
});
