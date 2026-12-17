// Phase 0 DOM probe. Paste into the DevTools console on a post, feed, story, highlight, reel or profile page.
// Prints element structure only (tag, role, data-*/aria-* attribute names, class counts) and the set of
// svg aria-labels on the page. No usernames, captions or ids. Glance at the output before pasting it back.
(() => {
   const sig = (el) =>
      el
         ? {
              tag: el.tagName.toLowerCase(),
              role: el.getAttribute('role'),
              data: [...el.attributes].filter((a) => a.name.startsWith('data-')).map((a) => a.name),
              aria: [...el.attributes].filter((a) => a.name.startsWith('aria-')).map((a) => a.name),
              classes: el.classList.length,
              children: el.children.length,
           }
         : null;
   const chain = (el, n = 8) => {
      const out = [];
      for (let i = 0; el && i < n; i++, el = el.parentElement) out.push(sig(el));
      return out;
   };
   const labels = {};
   document.querySelectorAll('svg[aria-label]').forEach((s) => {
      const l = s.getAttribute('aria-label');
      labels[l] = (labels[l] || 0) + 1;
   });
   const like = document.querySelector('path[d^="M16.792 3.904"]');
   const circle = document.querySelector('svg circle');
   const video = document.querySelector('video');
   const out = {
      route: location.pathname.replace(/[^/]+/g, (m) => (/^(p|reel|reels|stories|highlights|explore|tagged)$/.test(m) ? m : '*')),
      svgAriaLabels: labels,
      likeIconFound: !!like,
      likeChain: chain(like && like.closest('svg')),
      circleChain: chain(circle && circle.closest('svg')),
      videoChain: chain(video, 6),
      articles: document.querySelectorAll('article').length,
      styledListItems: document.querySelectorAll('li[style]').length,
      ariaCurrent: document.querySelectorAll('[aria-current]').length,
      dialogOpen: !!document.querySelector('div[role=dialog]'),
   };
   console.log(JSON.stringify(out, null, 1));
   return out;
})();
