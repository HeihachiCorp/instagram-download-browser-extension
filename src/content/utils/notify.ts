const TOAST_ID = 'igdl-toast';

/** Shows a short, non-blocking failure message in the page. Never throws. */
export function showFailure(step: string, detail?: string, doc: Document = document, ttlMs = 5000): void {
    try {
        if (!doc.body) return;
        doc.getElementById(TOAST_ID)?.remove();
        const toast = doc.createElement('div');
        toast.id = TOAST_ID;
        toast.textContent = detail ? `${step}: ${detail}` : step;
        toast.setAttribute(
            'style',
            'position:fixed;left:12px;right:12px;bottom:72px;z-index:2147483647;padding:10px 14px;border-radius:8px;' +
                'background:#262626;color:#fff;font:14px/1.3 sans-serif;pointer-events:none'
        );
        doc.body.appendChild(toast);
        setTimeout(() => toast.remove(), ttlMs);
    } catch {
        // a failed toast must never break the page
    }
}
