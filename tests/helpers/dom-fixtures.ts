import { parseHTML } from 'linkedom';

export const LIKE_PATH = 'M16.792 3.904a4.989 4.989 0 0 1 4.708 5.218';

export interface RowOptions {
    labels?: string[];
    extraWrapper?: boolean;
    noLabels?: boolean;
}

const button = (label: string, path: string, noLabel: boolean) =>
    `<span><div data-visualcompletion="ignore-late-mutation"><div role="button"><div><span>` +
    `<svg ${noLabel ? '' : `aria-label="${label}"`} role="img"><path d="${path}"/></svg></span></div></div></div></span>`;

/** The like/comment/share/save row as probed on Instagram's mobile layout: section > row > span > ... > svg. */
export function actionRowHtml({ labels = ['J’aime', 'Commenter', 'Partager', 'Enregistrer'], extraWrapper = false, noLabels = false }: RowOptions = {}): string {
    const paths = [LIKE_PATH, 'M20.656 17.008a9.993 9.993', 'M13.973 20.046 21.77', 'M20 21l-8-5.5'];
    const row = `<div class="row">${labels.map((l, i) => button(l, paths[i] ?? 'M0 0', noLabels)).join('')}</div>`;
    return `<section><div>${extraWrapper ? `<div>${row}</div>` : row}</div></section>`;
}

export const page = (inner: string): Document => parseHTML(`<html><body>${inner}</body></html>`).document as unknown as Document;

const iconButton = (label: string, inner = '<path d="M0 0"/>') =>
    `<div><div role="button"><svg aria-label="${label}" role="img">${inner}</svg></div></div>`;

/** The vertical icon rail of the reels feed: no section element around it. */
export function reelRailHtml(labels = ['J’aime', 'Commenter', 'Partager', 'Plus'], extraWrapper = false): string {
    const rail = `<div class="rail">${labels.map((l) => iconButton(l)).join('')}</div>`;
    return `<div class="item"><div>${extraWrapper ? `<div>${rail}</div>` : rail}</div></div>`;
}

const dots = '<circle cx="12" cy="12" r="1.5"/><circle cx="6" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/>';

/** The story / highlight viewer header as probed: layer > container(progress, row, ...) with a row of four children. */
export function storyViewerHtml(labels = ['Traduire', 'Le son est coupé', 'Menu', 'Fermer']): string {
    const row =
        `<div class="row"><div><svg aria-label="${labels[0]}"/></div><div><svg aria-label="${labels[1]}"/></div>` +
        `<div role="button" aria-haspopup="menu" aria-expanded="false"><div><svg aria-label="${labels[2]}" role="img">${dots}</svg></div></div>` +
        `<div role="button"><div><svg aria-label="${labels[3]}"/></div></div></div>`;
    return `<div class="layer"><div><div class="container"><div class="progress"><div></div><div></div><div></div></div>${row}<div></div></div></div><video></video></div>`;
}

/** The profile header options menu: header > ... > div(row) > [div, button with three dots]. */
export function profileHeaderHtml(): string {
    return `<header><section><div><div class="top"><div class="name"><a>name</a></div><div role="button" aria-haspopup="menu" aria-expanded="false"><div><svg aria-label="Options" role="img">${dots}</svg></div></div></div></div></section></header>`;
}

export const VIDEO_ICON_PATH = 'M22.942 7.464c-.062-1.36-.306-2.143-.511-2.671a5.366';

/** Profile tiles: a reel tile, a plain image post, a post with the video icon, a carousel post. */
export function profileTilesHtml(): string {
    const tile = (id: string, href: string, svg = '') => `<div id="${id}" style="position:relative"><a href="${href}"><img src="x.jpg"/>${svg}</a></div>`;
    return (
        tile('reel', '/someone/reel/AAA/', '<svg aria-label="Clip"><path d="M11.5.498c1.59"/></svg>') +
        tile('image', '/someone/p/BBB/') +
        tile('video', '/someone/p/CCC/', `<svg aria-label="Vidéo"><path d="${VIDEO_ICON_PATH}"/></svg>`) +
        tile('carousel', '/someone/p/DDD/', '<svg aria-label="Carrousel"><path d="M34.8 29.7"/></svg>')
    );
}

/** The carousel position dots as the 2026 page renders them: empty buttons, the current one carries aria-current="step". */
export function carouselButtonDotsHtml(count: number, current: number): string {
    const dot = (i: number) => `<button class="x1 x2" type="button" aria-label="Go to slide ${i + 1}"${i === current ? ' aria-current="step"' : ''}></button>`;
    return `<div class="media"><ul><li>slide</li></ul><div class="dots">${Array.from({ length: count }, (_, i) => dot(i)).join('')}</div></div>`;
}

/** The carousel position dots: the current dot has one more class than the others. */
export function carouselDotsHtml(count: number, current: number, withAriaCurrent = false): string {
    const dot = (i: number) => `<div class="${i === current ? 'dot on' : 'dot'}"${withAriaCurrent && i === current ? ' aria-current="step"' : ''}></div>`;
    return `<div class="media"><ul><li>slide</li></ul><div class="dots">${Array.from({ length: count }, (_, i) => dot(i)).join('')}</div></div>`;
}
