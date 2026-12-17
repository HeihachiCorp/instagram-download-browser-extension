const pick = (media: any): string | undefined => media?.video_versions?.[0]?.url || media?.image_versions2?.candidates?.[0]?.url;

/** Every downloadable url of a Threads post, in order: a giphy first, then the carousel items or the single media or inline media. */
export function threadsMediaUrls(post: Record<string, any>): string[] {
    const urls: string[] = [];
    const giphy = post.giphy_media_info?.first_party_cdn_proxied_images?.fixed_height?.webp;
    if (giphy) urls.push(giphy);
    if (Array.isArray(post.carousel_media) && post.carousel_media.length > 0) {
        for (const item of post.carousel_media) {
            const url = pick(item);
            if (url) urls.push(url);
        }
        return urls;
    }
    const single = pick(post);
    if (single) return [...urls, single];
    const inline = post.text_post_app_info?.linked_inline_media;
    if (inline && Array.isArray(inline.video_versions)) {
        const url = inline.video_versions[0]?.url;
        if (url) urls.push(url);
    } else if (inline && Array.isArray(inline.carousel_media)) {
        for (const item of inline.carousel_media) {
            const url = pick(item);
            if (url) urls.push(url);
        }
    }
    return urls;
}
