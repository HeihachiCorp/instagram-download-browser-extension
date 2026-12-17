// Content script (isolated world) at document_start: hands captures posted by the page hook to the
// background page. It must be attached before the page's first request, so it does nothing else.
import { MESSAGE_CAPTURE } from './constants';
import { isCaptureMessage } from './shared/capture';

export function handleWindowMessage(e: { source: unknown; data: unknown }, win: unknown, send: (message: unknown) => Promise<unknown> | void): void {
    if (e.source !== win || !isCaptureMessage(e.data)) return;
    try {
        Promise.resolve(send({ type: MESSAGE_CAPTURE, data: e.data })).catch(() => {});
    } catch {
        // no receiver (extension reloading): the capture is dropped
    }
}

if (typeof window !== 'undefined' && typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    window.addEventListener('message', (e) => handleWindowMessage(e, window, (m) => chrome.runtime.sendMessage(m)));
}
