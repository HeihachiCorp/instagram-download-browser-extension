import { isExpired } from '../../shared/expiry';

/** The profile picture to save: the captured HD url if there is one, else what the page shows. */
export function pickProfilePicUrl(map: Map<string, unknown>, username: string | null | undefined, fallbackSrc: string | null): string | null {
    const captured = username ? map.get(username) : undefined;
    if (typeof captured === 'string' && captured && !isExpired(captured)) return captured;
    return fallbackSrc || null;
}

/** The account a highlight belongs to: the first single segment link, else the word highlights. */
export function posterFromLinks(hrefs: Array<string | null>): string {
    for (const href of hrefs) {
        const segments = href?.split('/').filter(Boolean) ?? [];
        if (segments.length === 1) return segments[0];
    }
    return 'highlights';
}

const NOT_AN_ACCOUNT = new Set(['explore', 'reels', 'direct', 'accounts', 'stories']);

/** The author of a post: the account link in its header. Accounts tagged in the media are never the author. */
export function posterFromArticle(article: Element): string | undefined {
    const header = article.querySelector('header');
    if (!header) return undefined;
    for (const a of header.querySelectorAll('a[href]')) {
        const segments = (a.getAttribute('href') ?? '').split('/').filter(Boolean);
        if (segments.length === 1 && !NOT_AN_ACCOUNT.has(segments[0])) return segments[0];
    }
    return undefined;
}
