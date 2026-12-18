import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { REPO_URL, UPDATE_URL, buildUpdateManifest, releaseAssetUrl, sha256Of } from '../scripts/update-manifest';
import manifest from '../src/manifest.firefox.json';

const ID = '{60a5efa8-7172-4776-a828-fb5cb6e1c628}';

test('the update manifest lists one update with a link, a hash and the minimum Firefox version', () => {
    const out = buildUpdateManifest({ id: ID, version: '3.0.1', fileName: 'abc-3.0.1.xpi', sha256: 'ff00', minVersion: '128.0' });
    const updates = out.addons[ID].updates;
    assert.equal(updates.length, 1);
    assert.equal(updates[0].version, '3.0.1');
    assert.equal(updates[0].update_link, `${REPO_URL}/releases/download/v3.0.1/abc-3.0.1.xpi`);
    assert.equal(updates[0].update_hash, 'sha256:ff00');
    assert.equal(updates[0].applications.gecko.strict_min_version, '128.0');
});

test('the release asset link escapes odd file names', () => {
    assert.equal(releaseAssetUrl('3.0.1', 'my file#1.xpi'), `${REPO_URL}/releases/download/v3.0.1/my%20file%231.xpi`);
});

test('sha256Of matches the node crypto digest', () => {
    const bytes = new Uint8Array([1, 2, 3, 250]);
    assert.equal(sha256Of(bytes), createHash('sha256').update(bytes).digest('hex'));
});

test('a version that is not dotted numbers is refused', () => {
    assert.throws(() => buildUpdateManifest({ id: ID, version: 'v3', fileName: 'a.xpi', sha256: 'aa', minVersion: '128.0' }));
});

test('the Firefox manifest points its update_url at the latest release updates file', () => {
    assert.equal(manifest.browser_specific_settings.gecko.update_url, UPDATE_URL);
    assert.equal(UPDATE_URL, `${REPO_URL}/releases/latest/download/updates.json`);
    assert.ok(UPDATE_URL.startsWith('https://'));
});
