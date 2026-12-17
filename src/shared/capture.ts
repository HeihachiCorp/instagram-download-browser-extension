import { findValueByKey, type MapStoreKey, type ParsedCapture } from './save';

export const CAPTURE_TAG = 'igdl-capture-v1' as const;

export interface CaptureMessage {
    tag: typeof CAPTURE_TAG;
    method: string;
    url: string;
    body: string;
}

export type CaptureKind = 'tray' | 'graphql' | 'api-graphql' | 'route-definitions' | 'post-info' | 'threads-graphql' | 'threads-route';

const IG_HOST = 'www.instagram.com';
const THREADS_HOST = 'www.threads.com';

/** Decides whether a request is one whose response the extension wants. Resolves relative URLs against `base`. */
export function classifyRequest(method: string, url: string, base: string): CaptureKind | null {
    let u: URL;
    try {
        u = new URL(url, base);
    } catch {
        return null;
    }
    const m = method.toUpperCase();
    if (u.hostname === IG_HOST) {
        if (m === 'GET' && u.pathname === '/api/v1/feed/reels_media/' && u.searchParams.has('reel_ids')) return 'tray';
        if (m === 'GET' && /^\/api\/v1\/media\/\d+\/info\/$/.test(u.pathname)) return 'post-info';
        if (m === 'POST' && u.pathname === '/graphql/query') return 'graphql';
        if (m === 'POST' && u.pathname === '/api/graphql') return 'api-graphql';
        if (m === 'POST' && u.pathname === '/ajax/bulk-route-definitions/') return 'route-definitions';
    }
    if (u.hostname === THREADS_HOST && m === 'POST') {
        if (u.pathname === '/graphql/query') return 'threads-graphql';
        if (u.pathname === '/ajax/route-definition/') return 'threads-route';
    }
    return null;
}

export function isCaptureMessage(x: unknown): x is CaptureMessage {
    if (!x || typeof x !== 'object') return false;
    const m = x as Record<string, unknown>;
    return m.tag === CAPTURE_TAG && typeof m.method === 'string' && typeof m.url === 'string' && typeof m.body === 'string';
}

const PREFIX = /^\s*for\s+\(;;\);\s*/;
const parseJson = (text: string): any => JSON.parse(text.replace(PREFIX, ''));
const asArray = (v: any): any[] => (Array.isArray(v) ? v : []);
const isObject = (v: any): boolean => !!v && typeof v === 'object' && !Array.isArray(v);

function upsert(key: MapStoreKey, entries: Array<[string, unknown]>): ParsedCapture[] {
    return entries.length > 0 ? [{ type: 'upsert', key, entries }] : [];
}

const byField = (items: any[], field: string): Array<[string, unknown]> =>
    items.filter((i) => i && typeof i[field] === 'string').map((i) => [i[field], i]);

/** Finds every object that has a username and an HD profile picture url, anywhere in the JSON. */
function harvestProfilePics(json: unknown): ParsedCapture[] {
    const found = new Map<string, string>();
    const walk = (v: any, depth: number): void => {
        if (!v || typeof v !== 'object' || depth > 40) return;
        if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
        if (typeof v.username === 'string' && typeof v.hd_profile_pic_url_info?.url === 'string') {
            found.set(v.username, v.hd_profile_pic_url_info.url);
        }
        for (const x of Object.values(v)) walk(x, depth + 1);
    };
    walk(json, 0);
    return upsert('user_profile_pic_url', [...found]);
}

// Shape based, not endpoint based: Instagram moved these from /graphql/query to /api/graphql.
function parseGraphql(json: any): ParsedCapture[] {
    const data = json?.data;
    const out: ParsedCapture[] = [];
    if (isObject(data)) {
        const highlightNodes = asArray(data.xdt_api__v1__feed__reels_media__connection?.edges).map((e) => e?.node);
        out.push(...upsert('highlights_data', byField(highlightNodes, 'id')));
        const storyItems = [...highlightNodes, ...asArray(data.xdt_api__v1__feed__reels_media?.reels_media)];
        out.push(...upsert('stories_reels_media', byField(storyItems, 'id')));
        out.push(...upsert('reels_edges_data', byField(asArray(data.xdt_api__v1__clips__home__connection_v2?.edges).map((e) => e?.node?.media), 'code')));
        out.push(...upsert('profile_reels_edges_data', byField(asArray(data.xdt_api__v1__clips__user__connection_v2?.edges).map((e) => e?.node?.media), 'code')));
        out.push(...upsert('posts_data', byField(asArray(data.xdt_api__v1__media__shortcode__web_info?.items), 'code')));
    }
    out.push(...harvestProfilePics(json));
    return out;
}

function parseRouteDefinitions(json: any): ParsedCapture[] {
    const out: ParsedCapture[] = [];
    const payloads = json?.payload?.payloads;
    if (!isObject(payloads)) return out;
    for (const [key, value] of Object.entries<any>(payloads)) {
        if (!key.startsWith('/stories/')) continue;
        const username = key.split('/')[2];
        const userId = value?.result?.exports?.rootView?.props?.user_id;
        if (!username || username === 'highlights' || (typeof userId !== 'string' && typeof userId !== 'number')) continue;
        out.push({ type: 'storyUser', username, userId: String(userId) });
    }
    return out;
}

function threadEntries(items: any[]): ParsedCapture[] {
    const entries: Array<[string, unknown]> = [];
    for (const item of items) {
        const code = item?.post?.code || item?.code;
        if (typeof code === 'string') entries.push([code, item]);
    }
    return upsert('threads', entries);
}

function parseThreadsGraphql(json: any): ParsedCapture[] {
    const d = json?.data;
    if (!isObject(d)) return [];
    const items: any[] = [];
    const fromEdges = (edges: any, pick: (e: any) => any) => asArray(edges).forEach((e) => items.push(...asArray(pick(e))));
    fromEdges(d.feedData?.edges, (e) => e?.node?.text_post_app_thread?.thread_items || e?.node?.thread_items || e?.text_post_app_thread?.thread_items);
    fromEdges(d.mediaData?.edges, (e) => e?.node?.thread_items);
    fromEdges(d.data?.edges, (e) => e?.node?.thread_items);
    fromEdges(d.results?.edges, (e) => e?.node?.thread_items);
    fromEdges(d.searchResults?.edges, (e) => e?.node?.thread?.thread_items);
    if (isObject(d.replyPost)) items.push(d.replyPost);
    if (isObject(d.data)) items.push(d.data);
    return threadEntries(items);
}

function parseThreadsRoute(body: string): ParsedCapture[] {
    const items: any[] = [];
    for (const segment of body.split(/\s*for\s+\(;;\);\s*/).filter(Boolean)) {
        try {
            const result = findValueByKey(JSON.parse(segment), 'searchResults');
            asArray(result?.edges).forEach((e) => items.push(...asArray(e?.node?.thread?.thread_items)));
        } catch {
            // one bad segment must not hide the others
        }
    }
    return threadEntries(items);
}

/** Turns one captured response into storage updates. Never throws: anything unexpected gives []. */
export function parseCapture(msg: CaptureMessage): ParsedCapture[] {
    try {
        const kind = classifyRequest(msg.method, msg.url, `https://${IG_HOST}`);
        switch (kind) {
            case 'tray': {
                const json = parseJson(msg.body);
                return Array.isArray(json?.reels_media)
                    ? [{ type: 'trayMerge', reels: isObject(json.reels) ? json.reels : {}, reelsMedia: json.reels_media }]
                    : [];
            }
            case 'graphql':
            case 'api-graphql':
                return parseGraphql(parseJson(msg.body));
            case 'post-info': {
                const json = parseJson(msg.body);
                return [...upsert('posts_data', byField(asArray(json?.items), 'code')), ...harvestProfilePics(json)];
            }
            case 'route-definitions':
                return parseRouteDefinitions(parseJson(msg.body));
            case 'threads-graphql':
                return parseThreadsGraphql(parseJson(msg.body));
            case 'threads-route':
                return parseThreadsRoute(msg.body);
            default:
                return [];
        }
    } catch {
        return [];
    }
}
