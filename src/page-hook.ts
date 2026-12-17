// Runs in the page's own JavaScript world (manifest "world": "MAIN") at document_start.
// It watches Instagram's own fetch/XHR calls and posts a copy of the interesting responses to the
// content script. It never changes a request or a response, and it must never break the page.
import { CAPTURE_TAG, classifyRequest } from './shared/capture';

export interface HookWindow {
    location: { origin: string };
    fetch: typeof fetch;
    XMLHttpRequest: typeof XMLHttpRequest;
    postMessage(message: unknown, targetOrigin: string): void;
}

const HOOKED = Symbol.for('igdl.hooked');

export function installHooks(win: HookWindow, classify: typeof classifyRequest = classifyRequest): void {
    if ((win as any)[HOOKED]) return;
    (win as any)[HOOKED] = true;

    const origin = win.location.origin;
    const post = (method: string, url: string, body: string) => {
        try {
            win.postMessage({ tag: CAPTURE_TAG, method: method.toUpperCase(), url, body }, origin);
        } catch {
            // the page must not see our failures
        }
    };
    const absolute = (url: string) => new URL(url, origin).href;

    const realFetch = win.fetch;
    win.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        const promise = realFetch.apply(this, arguments as unknown as [RequestInfo | URL, RequestInit?]);
        try {
            const isRequest = typeof input === 'object' && input !== null && 'url' in input;
            const url = absolute(typeof input === 'string' ? input : isRequest ? (input as Request).url : String(input));
            const method = init?.method ?? (isRequest ? (input as Request).method : 'GET');
            if (classify(method, url, origin)) {
                promise
                    .then((res) => {
                        if (!res.ok) return;
                        return res
                            .clone()
                            .text()
                            .then((body) => post(method, url, body));
                    })
                    .catch(() => {});
            }
        } catch {
            // classification problems are ignored
        }
        return promise;
    } as typeof fetch;

    const proto = win.XMLHttpRequest.prototype;
    const realOpen = proto.open;
    proto.open = function (this: XMLHttpRequest, method: string, url: string | URL) {
        try {
            const abs = absolute(String(url));
            if (classify(method, abs, origin)) {
                this.addEventListener('load', () => {
                    try {
                        if (this.status >= 200 && this.status < 300) post(method, abs, this.responseText);
                    } catch {
                        // responseText throws for non-text response types
                    }
                });
            }
        } catch {
            // classification problems are ignored
        }
        return (realOpen as (...args: unknown[]) => void).apply(this, arguments as unknown as unknown[]);
    } as typeof proto.open;
}

if (typeof window !== 'undefined') installHooks(window as unknown as HookWindow);
