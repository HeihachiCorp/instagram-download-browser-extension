// Anchors find the elements the extension attaches its buttons to. They are structural, never based on
// label text, because Instagram localises every aria-label (the owner's account is in French).

// The shape of Instagram's like icon (prefix of its path data), used only when labelled buttons are not found.
const LIKE_ICON = 'path[d^="M16.792 3.904"]';

const STOP = new Set(['SECTION', 'ARTICLE', 'MAIN', 'BODY', 'HTML']);

/** The element whose children are the individual buttons: the nearest ancestor of `svg`, inside `root`, with at least three children that each hold an icon. */
function rowOf(svg: Element, root: ParentNode): HTMLElement | null {
    for (let el = svg.parentElement; el && el !== root && !STOP.has(el.tagName); el = el.parentElement) {
        const withIcons = [...el.children].filter((child) => child.querySelector('svg'));
        if (withIcons.length >= 3) return el;
    }
    return null;
}

/** The like, comment, share and save row of a post, feed article or detail page. */
export function findActionRow(root: ParentNode): HTMLElement | null {
    for (const section of root.querySelectorAll('section')) {
        const icons = section.querySelectorAll('[role="button"] svg[aria-label]');
        if (icons.length < 3) continue;
        const row = rowOf(icons[0], section);
        if (row) return row;
    }
    // Fallback: the shape of the like icon, for markup without labelled buttons.
    const likeSvg = root.querySelector(LIKE_ICON)?.closest('svg');
    return likeSvg ? rowOf(likeSvg, root) : null;
}

// The shape of the video icon on profile tiles (prefix of its path data).
const VIDEO_ICON = 'path[d^="M22.942 7.464"]';

const ancestors = (el: Element): Element[] => {
    const out: Element[] = [];
    for (let e: Element | null = el; e; e = e.parentElement) out.push(e);
    return out;
};

/** A three dots menu icon is one svg holding circles: list each svg once. */
const circleSvgs = (root: ParentNode): Element[] => [...new Set([...root.querySelectorAll('svg circle')].map((c) => c.closest('svg')!))];

/** The vertical icon rail next to a reel. It sits in no section, so it is found by the icons themselves. */
export function findReelRail(item: ParentNode): HTMLElement | null {
    const labelled = [...item.querySelectorAll('[role="button"] svg[aria-label]')];
    for (const svg of labelled) {
        for (let el = svg.parentElement; el && el !== item && !STOP.has(el.tagName); el = el.parentElement) {
            const buttons = [...el.children].filter((child) => child.querySelector('[role="button"] svg[aria-label]'));
            if (buttons.length >= 3) return el;
        }
    }
    return findActionRow(item);
}

export interface StoryViewer {
    /** Holds the progress bar, the header row and more: the buttons are appended here. */
    container: HTMLElement;
    /** The layer that also holds the playing video or image. */
    layer: HTMLElement;
}

/** The story or highlight viewer: the row with the menu button and a second button beside it, next to the story media. */
export function findStoryViewer(root: ParentNode): StoryViewer | null {
    for (const svg of circleSvgs(root)) {
        const button = svg.closest('[role="button"]');
        const row = button?.parentElement;
        const container = row?.parentElement;
        if (!button || !row || !container) continue;
        if ([...row.children].filter((c) => c.getAttribute('role') === 'button').length < 2) continue;
        const layer = ancestors(container).slice(0, 5).find((e) => e.querySelector('video, img[decoding="sync"]'));
        if (layer) return { container, layer: layer as HTMLElement };
    }
    return null;
}

/** The row of the profile header that holds the options button. */
export function findProfileHeaderMenu(root: ParentNode): HTMLElement | null {
    for (const svg of circleSvgs(root)) {
        const button = svg.closest('[role="button"]');
        if (button?.closest('header') && button.parentElement) return button.parentElement;
    }
    return null;
}

/** The tile wrappers of video posts on a profile grid: every reel tile and each post tile that carries the video icon. */
export function findProfileVideoTiles(root: ParentNode): HTMLElement[] {
    const tiles: HTMLElement[] = [];
    for (const a of root.querySelectorAll('a[href]')) {
        const href = a.getAttribute('href') ?? '';
        const isReel = /\/reel\/[^/]+/.test(href);
        const isVideoPost = /\/p\/[^/]+/.test(href) && !!a.querySelector(VIDEO_ICON);
        const tile = a.parentElement;
        if ((isReel || isVideoPost) && tile && !tiles.includes(tile)) tiles.push(tile);
    }
    return tiles;
}

/** Zero based index of the slide on screen: the marked position dot, else img_index in the address, else 0. */
export function getCarouselIndex(root: ParentNode, search: string): number {
    for (const div of root.querySelectorAll('div')) {
        const dots = [...div.children];
        if (dots.length < 2 || !dots.every((d) => (d.tagName === 'DIV' || d.tagName === 'BUTTON') && d.children.length === 0 && !d.textContent)) continue;
        const marked = dots.findIndex((d) => d.getAttribute('aria-current') === 'step');
        if (marked >= 0) return marked;
        const counts = dots.map((d) => d.classList.length);
        const most = Math.max(...counts);
        if (most > Math.min(...counts) && counts.filter((c) => c === most).length === 1) return counts.indexOf(most);
    }
    const fromUrl = new URLSearchParams(search).get('img_index');
    return fromUrl !== null && Number.isInteger(Number(fromUrl)) ? Math.max(0, Number(fromUrl) - 1) : 0;
}
