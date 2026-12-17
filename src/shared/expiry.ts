/** Instagram CDN links carry `oe=<hex unix seconds>`: the moment their signature stops working. */
export function urlExpiresAtMs(url: string): number | null {
    try {
        const oe = new URL(url).searchParams.get('oe');
        return oe && /^[0-9a-f]{6,8}$/i.test(oe) ? parseInt(oe, 16) * 1000 : null;
    } catch {
        return null;
    }
}

/** True when the link is expired or about to be (within `marginMs`). Links without a timestamp count as usable. */
export function isExpired(url: string, nowMs: number = Date.now(), marginMs: number = 5 * 60_000): boolean {
    const expires = urlExpiresAtMs(url);
    return expires !== null && expires - marginMs <= nowMs;
}
