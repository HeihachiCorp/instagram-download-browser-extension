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
