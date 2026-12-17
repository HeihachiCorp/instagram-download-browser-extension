/** Starts a browser download of `href` under `filename`. The blob URL is revoked only after `revokeAfterMs`, so the download has started by then. */
export function triggerDownload(
    doc: Document,
    href: string,
    filename: string,
    revokeAfterMs = 10_000,
    revoke: (url: string) => void = (u) => URL.revokeObjectURL(u)
): void {
    const a = doc.createElement('a');
    a.href = href;
    a.download = filename;
    doc.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => revoke(href), revokeAfterMs);
}
