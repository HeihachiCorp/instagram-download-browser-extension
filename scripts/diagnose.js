// Phase 0 diagnostic. Paste into the DevTools console on an open post or reel tab (logged in).
// Prints one JSON object with statuses and booleans only: no handles, ids or captions.
// Makes at most two requests per run: the post HTML and one media-info call.
(async () => {
   const out = {};
   const scripts = [...document.querySelectorAll('body > script')].map((s) => s.text);
   const appIdMatch = scripts.map((t) => t.match(/"X-IG-App-ID":"(\d+)"/)).find(Boolean);
   out.appId = {
      foundInBodyScripts: !!appIdMatch,
      bodyScriptCount: scripts.length,
      mentionedAnywhere: [...document.scripts].some((s) => /X-IG-App-ID|"app_id"|APP_ID/.test(s.text)),
   };
   const code = (location.pathname.match(/\/(?:p|reel|reels)\/([^/]+)/) || [])[1];
   out.shortcodeInUrl = !!code;
   if (code) {
      const html = await (await fetch(`/p/${code}/`)).text();
      const m = html.match(/instagram:\/\/media\?id=(\d+)|["' ]media_id["' ]:["' ](\d+)["' ]/);
      out.mediaId = {
         htmlLength: html.length,
         foundByOldRegex: !!m,
         markers: Object.fromEntries(['"pk":"', '"media_id"', '"id":"', 'instagram://media'].map((s) => [s, html.includes(s)])),
      };
      const id = m && (m[1] || m[2]);
      if (id && appIdMatch) {
         const r = await fetch(`https://i.instagram.com/api/v1/media/${id}/info/`, {
            headers: { Accept: '*/*', 'X-IG-App-ID': appIdMatch[1] },
            credentials: 'include',
            mode: 'cors',
            referrerPolicy: 'no-referrer',
         });
         out.info = { status: r.status };
         if (r.ok) {
            const item = (await r.json()).items?.[0];
            Object.assign(out.info, {
               hasItem: !!item,
               hasVideo: !!item?.video_versions,
               hasImage: !!item?.image_versions2,
               isCarousel: !!item?.carousel_media,
            });
         }
      } else {
         out.info = { skipped: 'needs both an app id and a media id' };
      }
   }
   console.log(JSON.stringify(out, null, 1));
   return out;
})();
