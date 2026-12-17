import { MESSAGE_OPEN_URL } from '../../constants';
import { triggerDownload } from '../../shared/download';
import { DownloadParams, extensionFor, getFilenameFromUrl } from './filename';
import { showFailure } from './notify';

import { debugLog } from './debug';
import {
    clearFailure,
    extractAppId,
    extractMediaId,
    fetchMediaInfo,
    findShortcode,
    hasCarousel,
    hasMedia,
    isFresh,
    lookupCaptured,
    noteFailure,
    ownerOf,
    pickCarouselItem,
} from './resolve';
import { storageCache } from './storage';

export async function openInNewTab(url: string) {
    try {
        await chrome.runtime.sendMessage({ type: MESSAGE_OPEN_URL, data: url });
    } catch {
        window.open(url, '_blank', 'noopener,noreferrer');
    }
}

function saveFile(doc: Document, href: string, filename: string, extension: string) {
    const ext = storageCache.settings.setting_format_replace_jpeg_with_jpg ? extension.replace('jpeg', 'jpg') : extension;
    triggerDownload(doc, href, `${filename}.${ext}`);
}

const mediaInfoCache: Map<string, any> = new Map(); // key: media id, value: media item
const mediaIdCache: Map<string, string> = new Map(); // key: shortcode, value: media id

async function findMediaId(shortcode: string): Promise<string | null> {
    const story = window.location.href.match(/www.instagram.com\/stories\/[^/]+\/(\d+)/);
    if (story) return story[1];
    if (!mediaIdCache.has(shortcode)) {
        const html = await (await fetch(`https://www.instagram.com/p/${shortcode}/`)).text();
        const id = extractMediaId(html);
        if (!id) return null;
        mediaIdCache.set(shortcode, id);
    }
    return mediaIdCache.get(shortcode) ?? null;
}

export const getImgOrVideoUrl = (item: Record<string, any>) => {
    if (Array.isArray(item.video_versions) && item.video_versions.length > 0) {
        return item.video_versions[0].url;
    }
    return item.image_versions2.candidates[0].url;
};

/** Resolves the media item for the post on screen: captured data first, then the info API. Notes why it failed and returns null. */
export const getDataFromAPI = async (articleNode: HTMLElement): Promise<Record<string, any> | null> => {
    clearFailure();
    try {
        const hrefs = [...articleNode.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
        const shortcode = findShortcode(window.location.pathname, hrefs);
        if (!shortcode) {
            noteFailure({ step: 'post-id', detail: 'no shortcode in the address or the post' });
            return null;
        }
        const captured = await lookupCaptured(shortcode);
        if (captured && hasMedia(captured) && isFresh(captured)) {
            debugLog('resolve', 'captured', shortcode);
            return captured;
        }
        const appId = extractAppId([...document.querySelectorAll<HTMLScriptElement>('body > script')].map((s) => s.text));
        if (!appId) {
            noteFailure({ step: 'app-id', detail: 'no app id on the page' });
            return null;
        }
        const mediaId = captured?.pk ? String(captured.pk) : await findMediaId(shortcode);
        if (!mediaId) {
            noteFailure({ step: 'media-id', detail: 'no media id for ' + shortcode });
            return null;
        }
        if (!mediaInfoCache.has(mediaId)) {
            const result = await fetchMediaInfo({ appId, mediaId });
            if (!result.ok) {
                noteFailure(result.failure);
                return null;
            }
            mediaInfoCache.set(mediaId, result.value);
        }
        debugLog('resolve', 'info-api', shortcode);
        return mediaInfoCache.get(mediaId);
    } catch (e) {
        noteFailure({ step: 'parse', detail: String(e) });
        return null;
    }
};

export const getUrlFromInfoApi = async (articleNode: HTMLElement, mediaIdx = 0): Promise<Record<string, any> | null> => {
    const data = await getDataFromAPI(articleNode);
    if (!data) return null;

    if (hasCarousel(data)) {
        // multi-media post
        const item = pickCarouselItem<Record<string, any>>(data.carousel_media, mediaIdx);
        return {
            ...item,
            url: getImgOrVideoUrl(item),
            taken_at: data.taken_at,
            owner: item.owner?.username || ownerOf(data),
            coauthor_producers: data.coauthor_producers?.map((i: any) => i.username) || [],
            origin_data: data,
        };
    } else {
        // single media post
        return {
            ...data,
            url: getImgOrVideoUrl(data),
            owner: ownerOf(data),
            coauthor_producers: data.coauthor_producers?.map((i: any) => i.username) || [],
        };
    }
};

export async function downloadResource(params: DownloadParams, deps: { fetchImpl?: typeof fetch; doc?: Document } = {}): Promise<void> {
    const { url } = params;
    const doc = deps.doc ?? document;
    const fetchImpl = deps.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
    debugLog('download', url.slice(0, 80));
    const filename = await getFilenameFromUrl(params);

    if (url.startsWith('blob:')) {
        saveFile(doc, url, filename, 'mp4');
        return;
    }
    try {
        const response = await fetchImpl(url, { mode: 'cors' });
        if (!response.ok) {
            showFailure('download', `HTTP ${response.status}`, doc);
            return;
        }
        const blob = await response.blob();
        saveFile(doc, URL.createObjectURL(blob), filename, extensionFor(blob.type, url));
    } catch (e) {
        showFailure('download', String(e), doc);
    }
}

export const checkType = () => {
    if (navigator && navigator.userAgent && /Mobi|Android|iPhone/i.test(navigator.userAgent)) {
        if (navigator && navigator.userAgent && /(iPhone|iPad|iPod|iOS)/i.test(navigator.userAgent)) {
            return 'ios';
        } else {
            return 'android';
        }
    } else {
        return 'pc';
    }
};

export async function fetchHtml() {
    const resp = await fetch(window.location.href, {
        referrerPolicy: 'no-referrer',
    });
    const content = await resp.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(content, 'text/html');
    return doc.querySelectorAll('script');
}
