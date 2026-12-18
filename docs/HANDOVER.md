# Handover: IG Downloader (personal build)

Written 2026-12-17, when everything worked. Read this first if Instagram changes and a download or button stops working.

## What this is
A personal, Firefox only fork of `TheKonka/instagram-download-browser-extension` (MIT). It adds Download, Open in new tab and (desktop only) ZIP buttons to Instagram's mobile web layout and to Threads. It runs on the owner's Firefox for Android (Release 162) and is installed from a signed, unlisted `.xpi`. It is not published anywhere.

- Add-on id: `{60a5efa8-7172-4776-a828-fb5cb6e1c628}`. Name: "IG Downloader (personal build)". Needs Firefox 128 or later.
- Version 3.0.0 is signed and installed. 3.0.1 (carries the update link, see "Self update" below) is built but not yet signed. Mozilla refuses the same version twice, so raise `version` in `package.json` before each signing.
- Signed file: `E:\Insta\private\signed\b397d224ec2e4305aba7-3.0.0.xpi`.
- Owner result: every download type was tested on the phone and works.

## How it works (one paragraph)
`src/page-hook.ts` runs in the page's own world (manifest `world: "MAIN"`, document_start) and wraps `fetch` and `XMLHttpRequest`. It posts a copy of watched responses with `window.postMessage`. `src/capture-receiver.ts` (document_start content script) forwards them to the background page. The background (`src/background/firefox.ts`) parses them (`src/shared/capture.ts`, by response shape, never throws) and merges them into `chrome.storage.local` through one serialising queue (`src/shared/save.ts`). On a click, `src/content/utils/fn.ts` finds the media: captured data first, then `GET /api/v1/media/<id>/info/` on the page origin (`resolve.ts`), then DOM fallbacks. Buttons are attached by structure, not by icon shape (`src/content/utils/anchors.ts`), and a debounced MutationObserver (`scheduler.ts`) replaced the old 2 second poll.

## Day to day commands (always `node ...`, not `pnpm exec`, which trips on ignored build scripts)
- Tests: `node scripts/test.mjs` (esbuild bundles `tests/**/*.test.ts`, then `node:test`). 147 tests.
- Types: `node node_modules/typescript/bin/tsc --noEmit`. Lint: `node node_modules/eslint/bin/eslint.js src` (0 errors, 5 known warnings) and `node node_modules/web-ext/bin/web-ext.js lint --self-hosted --source-dir dist/firefox` (0 errors).
- Build: `node esbuild.config.mjs firefox` (one shot, `--watch` to follow). Output in `dist/firefox`.
- Do not run `pnpm add` casually: it recreates a junk `pnpm-workspace.yaml`; delete it afterwards.

## Test in a real Firefox that looks like the phone
```
node esbuild.config.mjs firefox
node node_modules/web-ext/bin/web-ext.js run --source-dir dist/firefox --firefox-profile E:\Insta\private\ff-profile --profile-create-if-missing --keep-profile-changes --no-input --start-url https://www.instagram.com/ --pref "general.useragent.override=Mozilla/5.0 (Android 14; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0" --pref "widget.windows.window_occlusion_tracking.enabled=false"
```
- The test profile was deleted on purpose (it held a logged in session), so the first run creates a fresh one. Log in to Instagram yourself; the profile then keeps the session. Delete the folder again when you are done.
- Keep the occlusion pref: a covered window reports `document.hidden`, and the scheduler then correctly does nothing (looks like "no buttons").
- Use a real desktop user agent string for the desktop layout. An empty user agent makes Instagram say "unsupported browser".
- `scripts/rdp.mjs` drives that window from a terminal (run JS in the page, navigate, read the extension's storage). The port is in the Firefox command line (`-start-debugger-server <port>`). Examples are at the top of the file.
- Opening a story marks it as seen on the account. Use public pages for tests.

## When something breaks, diagnose in this order
1. **No buttons at all?** Check `document.hidden` first. Then run `scripts/anchors-probe.js` in the page console and compare with `tests/helpers/dom-fixtures.ts` (the structures the anchors expect). Instagram localises every aria-label, so never match on label text.
2. **"post get media failed" or a toast naming a step?** The toast names the step: `app-id`, `post-id`, `media-id`, `info-call`, `parse`, `media`, `download`. Run `scripts/diagnose.js` on a post page: it checks the app id, the media id and the info call with statuses only. In 2026 the break was `i.instagram.com/.../info/` answering 200 with `status: "fail"` while the same path on `www.instagram.com` still worked.
3. **Stories, highlights, reels, profile picture missing?** These come from captured data. Turn on "Debug logging" in the toolbar popup, and check which endpoints and keys arrive with `scripts/capture-dump.js` (copy the result, then `node scripts/sanitise.ts raw.json out.json` before anything goes into the repo). In 2026 Instagram moved nearly everything to `POST /api/graphql`; parsers match on the response keys (`xdt_api__v1__...`) for both `/api/graphql` and `/graphql/query`.
4. **A download is the wrong slide?** `getCarouselIndex` reads the position dots (live) first, then `img_index`.
5. Add a failing test with a sanitised fixture first (`tests/fixtures`), then fix. Real captures hold private data: never commit them raw.

## Signing and installing a new version
1. Raise `version` in `package.json`, build, lint.
2. In your own PowerShell (never in a chat or a file): set `$env:WEB_EXT_API_KEY` (JWT issuer, starts with `user:`) and `$env:WEB_EXT_API_SECRET`, then
   `node node_modules\web-ext\bin\web-ext.js sign --channel=unlisted --source-dir dist\firefox --artifacts-dir E:\Insta\private\signed`
3. Copy the `.xpi` to the phone. Firefox for Android: Settings, About Firefox, tap the logo five times, then Settings, "Install add-on from file".
Credentials come from the add-ons developer hub ("Manage API keys"). Close the terminal afterwards.

## Self update from GitHub Releases (3.0.1 and later)
The manifest has `update_url` = `https://github.com/HeihachiCorp/instagram-download-browser-extension/releases/latest/download/updates.json`. Firefox reads that file on its own (about once a day), and installs a newer signed build when the listed version is higher than the installed one. Signing still needs your AMO key; the update file only points at the signed `.xpi`.

- **First time:** 3.0.0 has no `update_url`, so install the signed 3.0.1 by hand once (steps above). From then on the phone updates itself. Manual check: Firefox menu, Add-ons, the add-on, "Check for updates" (or "Settings > Add-ons" on Android).
- **Every release** (after signing, in your own terminal, from the repo root; `gh` is already logged in as HeihachiCorp):
  1. `node scripts/update-manifest.ts E:\Insta\private\signed\<signed file>.xpi release\updates.json` (reads the version from `package.json`, adds the file's sha256, refuses a file whose name lacks that version).
  2. `gh release create v<version> E:\Insta\private\signed\<signed file>.xpi release\updates.json --title "<version>" --notes "<what changed>"`
  3. Check `https://github.com/HeihachiCorp/instagram-download-browser-extension/releases/latest/download/updates.json` opens (it redirects to the asset).
- Both files must be attached to every release. "latest" skips drafts and pre-releases, so do not mark a release as pre-release.
- Lint a self hosted build with `--self-hosted`: `node node_modules/web-ext/bin/web-ext.js lint --self-hosted --source-dir dist/firefox` (without it the linter flags `update_url` as an error because it assumes a listing on addons.mozilla.org).
- `gh release create` makes the tag `v<version>` on the default branch (`master`) unless it exists. The branch `firefox-android-revival` has not been pushed; push it first and add `--target firefox-android-revival` if you want the tag on the real code.
- Not verified on the phone: Firefox for Android's automatic update check for a side loaded add-on. If 3.0.2 does not arrive within two days, use "Check for updates" and tell me what the add-on page shows.
- Never rotate the repo name or make it private: the link in `update_url` is baked into every installed copy.

## Things that bit us
- Node prints a failing assertion's DOM element in full, which hangs the test run. Assert with `=== null` and `assert.ok`, not `assert.equal(element, ...)`.
- `chrome.storage` read-modify-write from several places loses updates: only the background writes, through the queue.
- Captured items differ from info API items: `video_versions` may be `null`, `carousel_media` may be `null`, the owner is in `user` not `owner`, carousel children may lack `taken_at`. Use `hasCarousel`, `ownerOf`, `hasMedia`.
- Captured media links expire (`oe=` hex timestamp): `isFresh` sends stale items back to the info call.
- The story and highlight menu icon is one svg with three circles, not three icons.
- The finders must stay inside their root: an unbounded climb once put thousands of buttons into one reels list.
- Windows: git warns about CRLF; harmless.

## Known limits and deferred minor items
- Not covered: touch behaviour of the video controls hack (owner verifies on the phone), the Threads feed when signed in, image stories.
- The desktop dialog layout cannot download (no `article` around the buttons); ZIP works on a directly loaded post. The mobile layout is the target.
- Deferred (that is the full list): forged captures could point a download at a non-Instagram host (add a CDN host allowlist, extension allowlist, body size cap); every response is broadcast through `window.postMessage` to Instagram's own listeners (use a private `CustomEvent`, prefilter keys); explore tiles get cover buttons; turning the video setting off needs a page reload; highlights on Android read the page image before captured data; `img_index` beyond the slide count names a file `_99`; storage keeps full items (highlights twice, dash manifests); the hook adds a `load` listener per `open()`; dead `handleZipChrome`; the options/permission page is kept although host permissions read as granted.

## Where things are
- Repo: `E:\Insta\instagram-download-browser-extension`, local branch `firefox-android-revival` (never pushed; remote is the owner's fork of the upstream project).
- Private, never committed: `E:\Insta\private\` (`signed\` the signed file; `ff-profile\` is created by the test window recipe above).
- Background reading in the repo: `docs/superpowers/specs/` (design), `docs/superpowers/plans/` (plan), `docs/superpowers/findings/2026-12-phase0.md` (what Instagram looked like and why it broke), `docs/phone-checklist.md`.
- Older code review: `E:\Insta\instagram-download-extension-code-notes.md`.
- Commit rules for this repo: authored as the owner, no mention of any AI or tool, no en or em dashes, short precise messages.
