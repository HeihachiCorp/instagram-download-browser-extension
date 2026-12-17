import { downloadResource, openInNewTab } from './utils/fn';
import { pickProfilePicUrl } from './utils/names';

export async function profileOnClicked(target: HTMLAnchorElement) {
    const { user_profile_pic_url } = await chrome.storage.local.get(['user_profile_pic_url']);
    const data = new Map(user_profile_pic_url || []);
    const arr = window.location.pathname.split('/').filter((e) => e);
    const username = arr.length === 1 ? arr[0] : document.querySelector('main header h2')?.textContent;
    const url = pickProfilePicUrl(data as Map<string, unknown>, username, document.querySelector('header img')?.getAttribute('src') ?? null);
    if (url) {
        if (target.className.includes('download-btn')) {
            downloadResource({
                url: url,
                id: username!,
            });
        } else {
            openInNewTab(url);
        }
    }
}


import type { IconColor } from '../types/global';
import { CLASS_CUSTOM_BUTTON } from '../constants';
import { addCustomBtn, addVideoDownloadCoverBtn } from './button';
import type { PageHandler } from './handlers';
import { postOnClicked } from './post';
import { findProfileHeaderMenu, findProfileVideoTiles } from './utils/anchors';

export class ProfilePageHandler implements PageHandler {
    match(url: URL, pathnameList: string[]) {
        return pathnameList.length === 1 || (pathnameList.length === 2 && ['tagged', 'reels'].includes(pathnameList[1]));
    }

    process(iconColor: IconColor) {
        const menuRow = findProfileHeaderMenu(document);
        if (menuRow && menuRow.getElementsByClassName(CLASS_CUSTOM_BUTTON).length === 0) {
            addCustomBtn(menuRow, iconColor);
        }

        for (const tile of findProfileVideoTiles(document)) {
            if (tile.getElementsByClassName(CLASS_CUSTOM_BUTTON).length === 0) {
                addVideoDownloadCoverBtn(tile as HTMLDivElement);
            }
        }
    }

    async onCustomButtonClick(target: HTMLAnchorElement) {
        if (target.closest('header')) {
            return profileOnClicked(target);
        }
        return postOnClicked(target);
    }
}
