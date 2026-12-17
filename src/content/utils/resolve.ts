import { isExpired } from '../../shared/expiry';
import { debugLog } from './debug';
import { showFailure } from './notify';

export type FailureStep = 'app-id' | 'post-id' | 'media-id' | 'info-call' | 'parse' | 'media' | 'download';
export interface Failure {
    step: FailureStep;
    detail: string;
}
export type Result<T> = { ok: true; value: T } | { ok: false; failure: Failure };

const fail = (step: FailureStep, detail: string): { ok: false; failure: Failure } => ({ ok: false, failure: { step, detail } });

/** The shortcode of the post on screen (or the media id on a story page), from the address first, then from links inside the post. */
export function findShortcode(pathname: string, hrefs: string[]): string | null {
    const parts = pathname.split('/').filter(Boolean);
    if (parts[0] === 'reels' || parts[0] === 'reel') return parts[1] && parts[1] !== 'audio' ? parts[1] : null;
    if (parts[0] === 'stories') return parts[2] ?? null;
    const at = parts.findIndex((p, i) => i <= 1 && (p === 'p' || p === 'reel' || p === 'tv') && parts[i + 1]);
    if (at >= 0) return parts[at + 1];
    for (const href of hrefs) {
        const post = href.match(/\/p\/([^/]+)\//);
        if (post) return post[1];
        const segments = href.split('/').filter(Boolean);
        if (segments.length === 3 && segments[1] === 'reel') return segments[2];
    }
    return null;
}

export function extractAppId(scriptTexts: string[]): string | null {
    for (const text of scriptTexts) {
        const match = text.match(/"X-IG-App-ID":"(\d+)"/);
        if (match) return match[1];
    }
    return null;
}

export function extractMediaId(html: string): string | null {
    const match = html.match(/instagram:\/\/media\?id=(\d+)|["' ]media_id["' ]:["' ](\d+)["' ]/);
    return match ? match[1] || match[2] || null : null;
}

/** Instagram now answers 200 with status "fail" from i.instagram.com; the page's own origin still serves the item. */
export async function fetchMediaInfo(
    ids: { appId: string; mediaId: string },
    fetchImpl: typeof fetch = (...args) => fetch(...args),
    retryDelayMs = 400
): Promise<Result<Record<string, any>>> {
    const url = `/api/v1/media/${ids.mediaId}/info/`;
    const init: RequestInit = { headers: { Accept: '*/*', 'X-IG-App-ID': ids.appId }, credentials: 'include' };
    let resp: Response | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            resp = await fetchImpl(url, init);
        } catch (e) {
            return fail('info-call', `network error: ${e}`);
        }
        if (resp.status !== 429 && resp.status < 500) break;
        if (attempt === 0 && retryDelayMs > 0) await new Promise((r) => setTimeout(r, retryDelayMs));
    }
    if (!resp!.ok) return fail('info-call', `HTTP ${resp!.status}`);
    let json: any;
    try {
        json = await resp!.json();
    } catch {
        return fail('parse', 'the response is not JSON');
    }
    if (json?.status && json.status !== 'ok') return fail('info-call', json.message ? `${json.status}: ${json.message}` : `status ${json.status}`);
    const item = json?.items?.[0];
    return item ? { ok: true, value: item } : fail('parse', 'no items in the response');
}

export async function lookupCaptured(shortcodeOrId: string): Promise<Record<string, any> | null> {
    try {
        const { posts_data } = await chrome.storage.local.get(['posts_data']);
        return new Map<string, Record<string, any>>(posts_data ?? []).get(shortcodeOrId) ?? null;
    } catch {
        return null;
    }
}

/** True when the item is a real carousel: captured items carry carousel_media: null for single media. */
export function hasCarousel(item: Record<string, any> | null | undefined): boolean {
    return Array.isArray(item?.carousel_media) && item!.carousel_media.length > 0;
}

const firstMediaUrl = (item: Record<string, any> | null | undefined): string | undefined =>
    item?.video_versions?.[0]?.url || item?.image_versions2?.candidates?.[0]?.url || (hasCarousel(item) ? firstMediaUrl(item!.carousel_media[0]) : undefined);

/** False when a captured item's media link has expired or is about to. */
export function isFresh(item: Record<string, any> | null | undefined, nowMs: number = Date.now()): boolean {
    const url = firstMediaUrl(item);
    return !url || !isExpired(url, nowMs);
}

/** True when an item carries something downloadable. */
export function hasMedia(item: Record<string, any> | null | undefined): boolean {
    return (
        !!item &&
        ((Array.isArray(item.video_versions) && item.video_versions.length > 0) ||
            (Array.isArray(item.image_versions2?.candidates) && item.image_versions2.candidates.length > 0) ||
            (Array.isArray(item.carousel_media) && item.carousel_media.length > 0))
    );
}

export function pickCarouselItem<T>(items: T[], idx: number): T {
    return items[Math.min(Math.max(idx, 0), items.length - 1)];
}

export function ownerOf(item: Record<string, any> | null | undefined): string {
    return item?.owner?.username || item?.user?.username || 'unknown';
}

/** A thrown error as the failure shown to the user. */
export function failureFromError(e: unknown): Failure {
    return { step: 'media', detail: (e instanceof Error ? e.message : String(e)).slice(0, 120) };
}

let lastFailure: Failure | null = null;

/** Remembers why the API route failed, without bothering the user: the DOM fallback may still succeed. */
export function noteFailure(f: Failure): void {
    lastFailure = f;
    debugLog('failure', f.step, f.detail);
}

export function clearFailure(): void {
    lastFailure = null;
}

/** Shows the failure the user should see: the one noted from the API route, else `fallback`. */
export function reportFailure(fallback: Failure, doc?: Document): void {
    const f = lastFailure ?? fallback;
    lastFailure = null;
    debugLog('report', f.step, f.detail);
    showFailure(f.step, f.detail, doc);
}
