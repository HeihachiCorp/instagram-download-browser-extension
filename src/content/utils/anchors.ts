// Anchors find the elements the extension attaches its buttons to. They are structural, never based on
// label text, because Instagram localises every aria-label (the owner's account is in French).

// The shape of Instagram's like icon (prefix of its path data), used only when labelled buttons are not found.
const LIKE_ICON = 'path[d^="M16.792 3.904"]';

const STOP = new Set(['SECTION', 'ARTICLE', 'MAIN', 'BODY', 'HTML']);

/** The element whose children are the individual buttons: the nearest ancestor of `svg` with at least three children that each hold an icon. */
function rowOf(svg: Element): HTMLElement | null {
    for (let el = svg.parentElement; el && !STOP.has(el.tagName); el = el.parentElement) {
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
        const row = rowOf(icons[0]);
        if (row) return row;
    }
    // Fallback: the shape of the like icon, for markup without labelled buttons.
    const likeSvg = root.querySelector(LIKE_ICON)?.closest('svg');
    return likeSvg ? rowOf(likeSvg) : null;
}
