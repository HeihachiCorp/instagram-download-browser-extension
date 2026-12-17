import { CONFIG_LIST, fillDefaults, MESSAGE_CAPTURE, MESSAGE_OPEN_URL, MESSAGE_ZIP_DOWNLOAD } from '../constants';
import { parseCapture } from '../shared/capture';
import { createDebugLogger } from '../shared/debug';
import { applyCapture } from '../shared/save';

let debugOn = false;
browser.storage.sync.get('setting_debug').then((r) => {
    debugOn = !!r.setting_debug;
});
browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.setting_debug) debugOn = !!changes.setting_debug.newValue;
});
const debugLog = createDebugLogger(() => debugOn);

browser.runtime.onInstalled.addListener(async () => {
    // 1. Initialize default settings
    const updates = fillDefaults(await browser.storage.sync.get(CONFIG_LIST));
    if (Object.keys(updates).length > 0) {
        await browser.storage.sync.set(updates);
    }

    // 2. Check permissions (Firefox specific)
    if (
        !(await browser.permissions.contains({
            origins: ['https://www.instagram.com/*', 'https://www.threads.com/*'],
        }))
    ) {
        await browser.runtime.openOptionsPage();
    }
});

browser.runtime.onStartup.addListener(() => {
    browser.storage.local.set({ stories_user_ids: [], id_to_username_map: [] });
});

browser.runtime.onMessage.addListener(async (message, sender) => {
    const { type, data } = message;
    switch (type) {
        case MESSAGE_CAPTURE: {
            try {
                const parsed = parseCapture(data);
                debugLog('capture', data.method, new URL(data.url).pathname, 'updates:', parsed.length);
                for (const p of parsed) await applyCapture(p);
            } catch (e) {
                debugLog('capture failed', e);
            }
            break;
        }
        case MESSAGE_OPEN_URL:
            await browser.tabs.create({ url: data, index: sender.tab!.index + 1 });
            break;
        case MESSAGE_ZIP_DOWNLOAD:
            const { BlobReader, BlobWriter, TextReader, ZipWriter } = await import('@zip.js/zip.js');
            const zipFileWriter = new BlobWriter();
            const zipWriter = new ZipWriter(zipFileWriter);
            for (const item of data.blobList) {
                const { filename, content } = item;
                if (filename === "caption.txt") {
                    await zipWriter.add(filename, new TextReader(content), {
                        useWebWorkers: false,
                    });
                    continue
                }
                let extension = content.type.split('/').pop() || 'jpg';
                const { setting_format_replace_jpeg_with_jpg } = await browser.storage.sync.get(['setting_format_replace_jpeg_with_jpg']);
                if (setting_format_replace_jpeg_with_jpg) {
                    extension = extension.replace('jpeg', 'jpg');
                }
                await zipWriter.add(filename + '.' + extension, new BlobReader(content), {
                    useWebWorkers: false,
                });
            }
            const zipContent = await zipWriter.close();
            const blobUrl = URL.createObjectURL(zipContent);
            downloadZip(blobUrl, data.zipFileName + '.zip');
            break
    }
});

function downloadZip(url: string, filename: string) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}
