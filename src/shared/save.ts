import { createQueue } from './queue';

export type MapStoreKey =
    | 'highlights_data'
    | 'reels_edges_data'
    | 'profile_reels_edges_data'
    | 'stories_reels_media'
    | 'threads'
    | 'posts_data'
    | 'user_profile_pic_url';

export const MAP_LIMIT = 200;

export type ParsedCapture =
    | { type: 'upsert'; key: MapStoreKey; entries: Array<[string, unknown]> }
    | { type: 'trayMerge'; reels: Record<string, unknown>; reelsMedia: Array<{ id: string } & Record<string, unknown>> }
    | { type: 'storyUser'; username: string; userId: string };

/** Deletes the oldest entries (insertion order) until the map fits. */
export function limitMapSize(map: Map<unknown, unknown>, maxSize: number = MAP_LIMIT): void {
    while (map.size > maxSize) {
        map.delete(map.keys().next().value);
    }
}

export function findValueByKey(obj: Record<string, any>, key: string): any {
    for (const property in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, property)) {
            if (property === key) return obj[property];
            if (obj[property] && typeof obj[property] === 'object') {
                const result = findValueByKey(obj[property], key);
                if (result !== undefined) return result;
            }
        }
    }
}

// One queue for every write: the read-modify-write below would otherwise lose updates when
// several captures arrive at once (several tabs, several responses per page load).
const enqueue = createQueue();

export function applyCapture(p: ParsedCapture): Promise<void> {
    return enqueue(() => apply(p));
}

async function apply(p: ParsedCapture): Promise<void> {
    switch (p.type) {
        case 'upsert': {
            const stored = await chrome.storage.local.get([p.key]);
            const map = new Map<string, unknown>(stored[p.key] ?? []);
            for (const [key, value] of p.entries) {
                map.delete(key);
                map.set(key, value);
            }
            limitMapSize(map);
            await chrome.storage.local.set({ [p.key]: [...map] });
            return;
        }
        case 'trayMerge': {
            const { reels, reels_media } = await chrome.storage.local.get(['reels', 'reels_media']);
            const incoming = new Set(p.reelsMedia.map((i) => i.id));
            const kept = ((reels_media as Array<{ id: string }>) || []).filter((i) => !incoming.has(i.id));
            await chrome.storage.local.set({
                reels: Object.assign({}, reels, p.reels),
                reels_media: [...kept, ...p.reelsMedia],
            });
            return;
        }
        case 'storyUser': {
            const { stories_user_ids, id_to_username_map } = await chrome.storage.local.get(['stories_user_ids', 'id_to_username_map']);
            const nameToId = new Map<string, string>(stories_user_ids ?? []);
            const idToName = new Map<string, string>(id_to_username_map ?? []);
            nameToId.set(p.username, p.userId);
            idToName.set(p.userId, p.username);
            await chrome.storage.local.set({ stories_user_ids: [...nameToId], id_to_username_map: [...idToName] });
            return;
        }
    }
}
