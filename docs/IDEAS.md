# Ideas and open items

For a future agent. Read `HANDOVER.md` first (architecture, commands, test window, signing). Nothing here is started. Rules for this repo: tests first, commits authored as the owner, no mention of any AI or tool, no en or em dashes, short precise messages. Do not push unless asked.

## 1. Capture hardening (recommended first)

An automated review flagged that `src/capture-receiver.ts` forwards any well-formed `igdl-capture-v1` message from the page world, and the background stores whatever media URLs it contains. Page scripts on instagram.com are Instagram's own, so the risk is low for a personal build, but the fix is small.

- In the background, accept a capture only if `sender.tab.url` has an Instagram or Threads origin and it matches the host classified from `data.url`.
- Before storing and again before downloading, require `https:` and a host ending in `cdninstagram.com` or `fbcdn.net`.
- Cap the size of a captured body.
- Optional: replace `window.postMessage` with a private `CustomEvent` between `page-hook.ts` and `capture-receiver.ts`. The page can still listen to it, so treat it as hygiene only, not a security boundary.
- Tests: extend `tests/` for `parseCapture`/`applyCapture` with a foreign host, an `http:` URL and an oversized body. Watch each fail first.

## 2. Self-hosted auto-update

Signed unlisted builds can update from a URL. Add `browser_specific_settings.gecko.update_url` pointing at an `updates.json` that lists the signed xpi. Then a fix reaches the phone after one signing step, with no manual sideload. Needs a place to host two static files (for example GitHub Pages or a release asset). Check that the xpi hosting URL does not expose personal data. Each release still needs a new version number and a signing run in the owner's own terminal (the API key never goes in chat or files).

## 3. In-extension health check

A small extension page that runs each capture type against the current page or stored data and reports which one fails (post, carousel, reel, story, highlight, profile picture, Threads). The goal is to find the next Instagram breakage in seconds. Reuse the diagnosis order in `HANDOVER.md` and the scripts in `scripts/`.

## 4. Download all stories of a user

Story trays are already captured. Loop over the tray items for one user and write one ZIP using the existing `zip.ts` and `filename.ts`. Reminder: opening a story marks it seen on the owner's account, so only do it when the owner asks.

## 5. Bulk profile download

Download many posts from a profile page. Needs a cap, delays between requests and a stop button, to avoid rate limits (429) on the media info endpoint.

## 6. Filename templates

A setting such as `{username}_{date}_{index}` with the existing `sanitiseFilename` applied after expansion.

## Deferred minor items (from the handover)

- Download buttons on explore-grid tiles (cover buttons).
- The video-controls setting needs a page reload to apply.
- Trim old entries in storage (`MAP_LIMIT` is 200 per map today).

## Not confirmed on the phone

- Signed-in Threads feed.
- Image stories.
- ZIP download (passed on desktop only).
- Touch behaviour of the video-controls hack.

## Known upstream limitation

The desktop dialog layout cannot download (no `article` around the buttons). The mobile layout is the target.
