// Phase 0 capture. Paste into the DevTools console, then browse (single-page navigation), then run:
//   copy(JSON.stringify(window.__dump))
// and save the clipboard to E:\Insta\private\raw\<name>.json (outside the repo: it holds private data).
(() => {
   if (window.__dump) return console.log('already hooked; entries so far:', window.__dump.length);
   window.__dump = [];
   const WATCH = /graphql|\/api\/v1\/|\/ajax\/(bulk-)?route/;
   const keep = (method, url, status, body) => {
      try {
         const u = new URL(url, location.href);
         if (!WATCH.test(u.pathname)) return;
         const tray = u.pathname.includes('reels_media') && u.search.includes('reel_ids') ? '?reel_ids=' : '';
         window.__dump.push({ method: String(method).toUpperCase(), pathname: u.pathname + tray, status, body });
      } catch (e) {}
   };
   const realFetch = window.fetch;
   window.fetch = async function (input, init) {
      const res = await realFetch.apply(this, arguments);
      try {
         const method = (init && init.method) || (input instanceof Request ? input.method : 'GET');
         const url = input instanceof Request ? input.url : String(input);
         res.clone().text().then((b) => keep(method, url, res.status, b)).catch(() => {});
      } catch (e) {}
      return res;
   };
   const realOpen = XMLHttpRequest.prototype.open;
   XMLHttpRequest.prototype.open = function (method, url) {
      this.addEventListener('load', () => keep(method, String(url), this.status, this.responseText));
      return realOpen.apply(this, arguments);
   };
   console.log('hooked. Browse, then run: copy(JSON.stringify(window.__dump))');
})();
