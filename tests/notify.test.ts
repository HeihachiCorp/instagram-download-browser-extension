import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { showFailure } from '../src/content/utils/notify';

const newDoc = () => parseHTML('<html><body></body></html>').document as unknown as Document;

test('shows the step and detail in one toast', () => {
    const doc = newDoc();
    showFailure('media-id', 'HTTP 401', doc);
    const toast = doc.getElementById('igdl-toast');
    assert.ok(toast);
    assert.match(toast.textContent ?? '', /media-id/);
    assert.match(toast.textContent ?? '', /HTTP 401/);
});

test('a second failure replaces the first toast', () => {
    const doc = newDoc();
    showFailure('app-id', undefined, doc);
    showFailure('info-call', 'x', doc);
    assert.equal(doc.querySelectorAll('#igdl-toast').length, 1);
    assert.match(doc.getElementById('igdl-toast')!.textContent ?? '', /info-call/);
});

test('removes the toast after the ttl', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const doc = newDoc();
    showFailure('parse', undefined, doc, 5000);
    mock.timers.tick(4999);
    assert.ok(doc.getElementById('igdl-toast'));
    mock.timers.tick(1);
    assert.equal(doc.getElementById('igdl-toast'), null);
    mock.timers.reset();
});

test('does not throw when the document has no body', () => {
    assert.doesNotThrow(() => showFailure('parse', 'x', { body: null } as unknown as Document));
});
