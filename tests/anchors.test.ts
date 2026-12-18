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

import { findProfileHeaderMenu, findProfileVideoTiles, findReelRail, findStoryViewer, getCarouselIndex } from '../src/content/utils/anchors';
import { carouselButtonDotsHtml, carouselDotsHtml, profileHeaderHtml, profileTilesHtml, reelRailHtml, storyViewerHtml } from './helpers/dom-fixtures';

test('finds the vertical icon rail of a reel without any section element', () => {
    assert.equal(rowClass(findReelRail(page(reelRailHtml()))), 'rail');
    assert.equal(rowClass(findReelRail(page(reelRailHtml(['Like', 'Comment', 'Share', 'More'], true)))), 'rail');
    assert.equal(findReelRail(page('<div></div>')), null);
});

test('finds the story viewer menu container and its layer, whatever the language', () => {
    for (const labels of [undefined, ['Translate', 'Muted', 'Menu', 'Close'], ['翻訳', 'ミュート', 'メニュー', '閉じる']]) {
        const found = findStoryViewer(page(storyViewerHtml(labels)));
        assert.equal(rowClass(found!.container), 'container');
        assert.equal(rowClass(found!.layer), 'layer');
    }
});

test('the story viewer finder ignores the profile header menu and an empty page', () => {
    assert.equal(findStoryViewer(page(profileHeaderHtml())), null);
    assert.equal(findStoryViewer(page('')), null);
});

test('finds the row that holds the profile options button', () => {
    assert.equal(rowClass(findProfileHeaderMenu(page(profileHeaderHtml()))), 'top');
    assert.equal(findProfileHeaderMenu(page(storyViewerHtml())), null);
    assert.equal(findProfileHeaderMenu(page('')), null);
});

test('profile video tiles are the reel tiles and the posts that carry the video icon', () => {
    const ids = findProfileVideoTiles(page(profileTilesHtml())).map((t) => t.id);
    assert.deepEqual(ids, ['reel', 'video']);
});

test('getCarouselIndex uses img_index only when there are no position dots', () => {
    assert.equal(getCarouselIndex(page('<div>no dots</div>'), '?img_index=3'), 2);
    assert.equal(getCarouselIndex(page('<div>no dots</div>'), '?img_index=0'), 0);
    assert.equal(getCarouselIndex(page('<div>no dots</div>'), '?img_index=abc'), 0);
});

test('the live dots win over a stale img_index in the address', () => {
    assert.equal(getCarouselIndex(page(carouselDotsHtml(5, 3)), '?img_index=1'), 3);
    assert.equal(getCarouselIndex(page(carouselDotsHtml(5, 1)), '?img_index=abc'), 1);
});

test('a two slide carousel is read from its two dots', () => {
    assert.equal(getCarouselIndex(page(carouselDotsHtml(2, 0)), ''), 0);
    assert.equal(getCarouselIndex(page(carouselDotsHtml(2, 1)), ''), 1);
});

test('getCarouselIndex finds the current dot at the first, a middle and the last position', () => {
    for (const current of [0, 2, 4]) assert.equal(getCarouselIndex(page(carouselDotsHtml(5, current)), ''), current);
});

test('getCarouselIndex prefers aria-current and falls back to 0 when nothing is marked', () => {
    assert.equal(getCarouselIndex(page(carouselDotsHtml(5, 3, true)), ''), 3);
    assert.equal(getCarouselIndex(page('<div>no dots</div>'), ''), 0);
    assert.equal(getCarouselIndex(page('<div><div class="a"></div><div class="a"></div><div class="a"></div></div>'), ''), 0);
});

test('getCarouselIndex reads position dots that are buttons with aria-current', () => {
    assert.equal(getCarouselIndex(page(carouselButtonDotsHtml(2, 1)), ''), 1);
    for (const current of [0, 2, 4]) assert.equal(getCarouselIndex(page(carouselButtonDotsHtml(5, current)), ''), current);
    assert.equal(getCarouselIndex(page(carouselButtonDotsHtml(5, 3)), '?img_index=1'), 3);
});

test('the reel rail finder never climbs out of the item it was given', () => {
    const lonely = `<div class="item"><div class="two"><div><div role="button"><svg aria-label="a"></svg></div></div><div><div role="button"><svg aria-label="b"></svg></div></div></div></div>`;
    const doc = page(`<div class="list">${lonely}${reelRailHtml()}${reelRailHtml()}</div>`);
    const item = doc.querySelector('.item')!;
    assert.ok(findReelRail(item) === null, 'must not return an element outside the item');
});

test('the action row finder never climbs out of the root it was given', () => {
    const doc = page(`<div class="list"><article class="a"><section><div><div role="button"><svg aria-label="x"></svg></div></div></section></article>${actionRowHtml()}${actionRowHtml()}</div>`);
    assert.ok(findActionRow(doc.querySelector('.a')!) === null, 'must not return an element outside the root');
});
