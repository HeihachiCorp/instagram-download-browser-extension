import dayjs from 'dayjs';
import { downloadResource, openInNewTab } from '../utils/fn';
import { getMediaName } from '../utils/filename';
import { MediaType } from "../../constants";
import { storageCache } from '../utils/storage';
import { threadsMediaUrls } from './media';

function findFeedDataEdges(obj: Record<string, any>): Array<Record<string, any>> | null {
    if (obj) {
        if (Array.isArray(obj.edges)) {
            return obj.edges;
        }
        if (Array.isArray(obj.relatedPosts?.threads)) {
            return obj.relatedPosts.threads;
        }
    }

    for (const key in obj) {
        if (typeof obj[key] === 'object') {
            const result = findFeedDataEdges(obj[key]);
            if (result) {
                return result;
            }
        } else if (Array.isArray(obj[key])) {
            for (const item of obj[key]) {
                const result = findFeedDataEdges(item);
                if (result) {
                    return result;
                }
            }
        }
    }

    return null;
}

function handleMedia(post: any, action: 'download' | 'open') {
    const urls = threadsMediaUrls(post);
    const { setting_format_use_indexing } = storageCache.settings;
    urls.forEach((url, i) => {
        const params = {
            url,
            username: post.user.username,
            datetime: dayjs.unix(post.taken_at),
            id: getMediaName(url),
            index: setting_format_use_indexing && urls.length > 1 ? i + 1 : undefined,
        };
        if (action === 'download') {
            downloadResource({ ...params, type: MediaType.Threads });
        } else {
            openInNewTab(url);
        }
    });
}

export async function handleThreadsPost(container: HTMLDivElement, action: 'download' | 'open') {
    const postCode = [...container.querySelectorAll('a')].find((i) => /\w+\/post\/\w+/.test(i.href))?.href
                                                         .split('/post/')[1];
    const { threads } = await chrome.storage.local.get(['threads']);
    const data = new Map(threads || []);
    const thread = data.get(postCode) as Record<string, any> | undefined;

    if (thread) {
        handleMedia(thread.post || thread, action);
        return;
    } else {
        for (const script of window.document.scripts) {
            try {
                const innerHTML = script.innerHTML;
                const data = JSON.parse(innerHTML);
                if (innerHTML.includes('thread_items')) {
                    const arr = findFeedDataEdges(data);

                    if (Array.isArray(arr)) {
                        const data = arr
                            .map(
                                (i) =>
                                    i.node?.text_post_app_thread?.thread_items ||
                                    i.node?.thread_items ||
                                    i.node?.thread?.thread_items ||
                                    i.text_post_app_thread?.thread_items ||
                                    i.thread_items
                            )
                            .flat()
                            .find((i: Record<string, any> | undefined) => i?.post.code === postCode);

                        if (data) {
                            const { post } = data;
                            handleMedia(post, action);
                            return;
                        }
                    }
                }
            } catch {
            }
        }
    }
}
