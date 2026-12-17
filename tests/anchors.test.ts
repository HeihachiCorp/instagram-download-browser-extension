import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findActionRow } from '../src/content/utils/anchors';
import { actionRowHtml, page } from './helpers/dom-fixtures';

const rowClass = (el: Element | null) => el?.getAttribute('class');

test('finds the row that holds the like, comment, share and save buttons', () => {
    const doc = page(`<article>${actionRowHtml()}</article>`);
    assert.equal(rowClass(findActionRow(doc)), 'row');
});

test('finds it inside a single article', () => {
    const doc = page(`<article id="a">${actionRowHtml()}</article><article id="b">${actionRowHtml({ labels: ['Like', 'Comment', 'Share', 'Save'] })}</article>`);
    const second = doc.getElementById('b')!;
    assert.ok(second.contains(findActionRow(second)));
    assert.ok(!doc.getElementById('a')!.contains(findActionRow(second)));
});

test('returns null on a page without an action row', () => {
    assert.equal(findActionRow(page('<main><section><div>nothing</div></section></main>')), null);
    assert.equal(findActionRow(page('')), null);
});

test('still finds the row when one extra wrapper element is added', () => {
    assert.equal(rowClass(findActionRow(page(`<article>${actionRowHtml({ extraWrapper: true })}</article>`))), 'row');
});

test('does not depend on the language of the labels', () => {
    for (const labels of [['Gefällt mir', 'Kommentieren', 'Teilen', 'Speichern'], ['いいね！', 'コメント', 'シェア', '保存'], ['Like', 'Comment', 'Share', 'Save']]) {
        assert.equal(rowClass(findActionRow(page(`<article>${actionRowHtml({ labels })}</article>`))), 'row', labels[0]);
    }
});

test('falls back to the like icon shape when the buttons carry no labels at all', () => {
    assert.equal(rowClass(findActionRow(page(`<article>${actionRowHtml({ noLabels: true })}</article>`))), 'row');
});

test('ignores a section that only has one or two labelled buttons', () => {
    const doc = page(`<article>${actionRowHtml({ labels: ['Like', 'Comment'] })}</article>`);
    assert.equal(findActionRow(doc), null);
});
