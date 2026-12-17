# Firefox (Android first) Instagram downloader revival: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Firefox-only build of this extension that downloads posts, carousels, reels, stories, highlights and profile pictures on Instagram's mobile layout, signed unlisted and installed on the owner's Android phone (Firefox 162.0.1).

**Architecture:** A script in the page's own context (`world: "MAIN"`) hooks `fetch` and `XMLHttpRequest` and `postMessage`s matching responses to a document-start content script, which forwards them to the background page. The background is the single writer: it parses each capture and merges it into `chrome.storage.local` through a serialising queue. Handlers resolve media captured-first, then through the info API, then the DOM, and report failures with a toast instead of `alert()`.

**Tech Stack:** TypeScript, esbuild, Preact, zip.js, dayjs, `node:test` (bundled by esbuild), `linkedom` (DOM fixtures), `web-ext`.

**Spec:** `docs/superpowers/specs/2026-12-17-firefox-android-revival-design.md` (approved). Background: `E:\Insta\instagram-download-extension-code-notes.md`.

## Global Constraints

- Firefox only; **`strict_min_version` "128.0"** for both `gecko` and `gecko_android` (needed for `world: "MAIN"`). Manifest V3.
- New add-on identity: a **generated GUID id** (never the author's `1094918@gmail.com`, never the owner's email or name: the id is sent to Mozilla at signing). Name: "IG Downloader (personal build)".
- MIT licence notice and credit to konka stay in `LICENSE`/README.
- No data leaves the browser except to `instagram.com`, `i.instagram.com`, `threads.com` and the Instagram CDN. No telemetry.
- No extra request types and no loops against Instagram; phase 0 uses the fixed small request set (Task 2).
- Never commit credentials, API keys, cookies or unsanitised captured JSON. Raw captures live in `E:\Insta\private\` (outside the repo).
- The video-controls hack **stays enabled by default**; when its setting is off it must be inert.
- Settings keys keep their `setting_*` names; every default is `true` except the two format strings and the new `setting_debug` (`false`).
- Run tools as `node node_modules/<pkg>/bin/...` (not `pnpm exec`, which fails on the ignored-builds check). Commits are authored as the repo owner (the configured git identity), with no attribution trailer. Messages are short and precise, plain hyphens only (no en or em dashes), and never refer to who asked for or said anything.
- Steps marked **[OWNER]** need the owner at the keyboard (login, live runs, phone). The assistant never types credentials.
- If Task 2 finds the info API dead (spec 6.1), **stop** and re-plan with the owner before Task 9.

## Review Focus

1. Captured bodies that are not what we expect (HTML error page, empty, 204, huge, non-JSON) must never throw in the page or the background → Tasks 7, 8.
2. Two tabs capturing at once must not lose updates → Task 6.
3. Instagram in a non-English language: anchors must not depend on localised text → Task 12.
4. Carousel edges: first slide, last slide, `img_index` beyond the slide count → Tasks 9, 13.
5. Filenames: odd characters in usernames, very long ids, missing username, a video served as `application/octet-stream` → Task 10.

## File Structure

```
scripts/test.mjs, diagnose.js, capture-dump.js, anchors-probe.js, sanitise.ts   (dev tooling, not shipped)
tests/                      *.test.ts, helpers/fake-chrome.ts, fixtures/ (sanitised JSON), fixtures/dom/ (handwritten HTML)
src/shared/                 queue.ts, save.ts, capture.ts, debug.ts           (pure/storage logic, unit-tested)
src/page-hook.ts            MAIN-world fetch/XHR hook   (classic script, iife)
src/capture-receiver.ts     document-start isolated forwarder (classic script, iife)
src/content/utils/          resolve.ts, scheduler.ts, anchors.ts, notify.ts (new); fn.ts, filename.ts (changed)
docs/superpowers/findings/  2026-12-phase0.md
docs/phone-checklist.md
```
Deleted: `src/inject.ts`, `src/xhr.ts`, `src/background/chrome.ts`, `src/background/fn.ts`, `src/manifest.chrome.json`.

---

### Task 1: Test harness and branch

**Files:** Create `scripts/test.mjs`, `tests/helpers/fake-chrome.ts`, `tests/filename.test.ts`; Modify `package.json` (`"test": "node scripts/test.mjs"`), `.gitignore` (add `.test-out`), `tsconfig.json` (include `tests`, `scripts`); Delete untracked `pnpm-workspace.yaml`.

**Interfaces:**
- Produces: `installFakeChrome(seed?: Record<string, unknown>): { local: Record<string, unknown>; sync: Record<string, unknown>; sent: unknown[] }` sets `globalThis.chrome` with promise-style `storage.local/sync.get(keys)/set(obj)` over those objects and `runtime.sendMessage(m)` pushing to `sent`. Optional `delayMs` on the returned object makes get/set resolve after that delay (used by Task 6).
- Produces: `node scripts/test.mjs` bundles `tests/**/*.test.ts` with esbuild (`platform:'node'`, ESM, to `.test-out/`) then runs `node --test .test-out`.

- [ ] **Step 1:** `git switch -c firefox-android-revival`; delete `pnpm-workspace.yaml`.
- [ ] **Step 2: Write failing test** `tests/filename.test.ts` (characterises today's behaviour): `getFilenameFromUrl({url:'https://x/y/123_n.jpg', username:'alice', id:'42', datetime: dayjs.unix(1700000000)})` → `'alice-42-1700000000'`; without username → `'42'`; with `index: 3` → `'42_3'`; id of 41 chars → all-digit string (hashed); no id → `'123_n'`.
- [ ] **Step 3:** Run `node scripts/test.mjs`. Expected: FAIL (`scripts/test.mjs` missing).
- [ ] **Step 4:** Implement `scripts/test.mjs` and `fake-chrome.ts`.
- [ ] **Step 5:** Run `node scripts/test.mjs`. Expected: PASS (5 tests).
- [ ] **Step 6:** Commit `chore: add node:test harness (esbuild-bundled) and fake chrome storage`.

### Task 2: Phase 0, diagnose (live, with the owner)

**Files:** Create `scripts/sanitise.ts`, `tests/sanitise.test.ts`, `scripts/diagnose.js`, `scripts/capture-dump.js`, `scripts/anchors-probe.js`, `docs/superpowers/findings/2026-12-phase0.md`, `tests/fixtures/*.json`.

**Interfaces:**
- Produces: `sanitise(value: unknown): unknown` (default export of `scripts/sanitise.ts`, no relative imports so `node scripts/sanitise.ts in.json out.json` runs under Node 24). Keeps all keys and structure; maps every `username`, `full_name`, caption `text`, `biography` and every numeric-string id (`pk`, `id`, `user.id`, `*_id`) to a stable fake (same input → same output everywhere); rewrites every URL to `https://scontent.invalid/<last path segment>` (query stripped).
- Findings produced (referenced by later tasks): **F1** where the app id is found; **F2** where the media id comes from; **F3** info-call status and payload shape (and the dead/repairable verdict per spec 6.1); **F4** which responses carry post media, stories, highlights, profile data (URL + JSON path, one sanitised fixture each); **F5** stable DOM anchors on the mobile layout per page type (post, feed, story, highlight, reel, profile, profile reel), language-independent; **F6** baseline: which buttons the old build still shows.

- [ ] **Step 1: Write failing tests** `tests/sanitise.test.ts`: output JSON string contains none of the original usernames/ids/hosts; key sets identical before/after; the same id in `pk` and `user.pk` maps to the same output; a URL's last path segment survives and its host and query do not.
- [ ] **Step 2:** Run `node scripts/test.mjs`. Expected: FAIL. **Step 3:** implement `sanitise`. **Step 4:** run; expected PASS.
- [ ] **Step 5:** Write `scripts/diagnose.js` (a console-paste script, ~30 lines). On an open post/reel tab it prints one JSON object and no private data: whether `"X-IG-App-ID":"<digits>"` exists in `body > script` text (and whether any other script mentions an app id); whether the shortcode is in the URL; whether fetching `/p/<code>/` yields a media id by the old regex and which alternative markers (`"pk":"`, `"media_id"`, `"id":"`) appear; the status of `GET https://i.instagram.com/api/v1/media/<id>/info/` with `X-IG-App-ID` and `credentials:'include'`, and booleans for `items[0]`, `video_versions`, `image_versions2`, `carousel_media`. Two requests per run.
- [ ] **Step 6:** Write `scripts/capture-dump.js` (console-paste): wraps `fetch` and XHR, stores `{method, pathname, status, body}` for URLs matching `/graphql|\/api\/v1\/|\/ajax\/(bulk-)?route/` in `window.__dump`; `copy(JSON.stringify(window.__dump))` exports it. Write `scripts/anchors-probe.js`: for the like-icon path, every `svg[aria-label]` label seen, and the story/profile menu `svg circle`, prints the tag/role/`data-*` names/class-count of the element and its 8 ancestors, no page text.
- [ ] **Step 7: [OWNER]** `node esbuild.config.mjs firefox` (stop with Ctrl+C once it prints "manifest copied"), then `node node_modules/web-ext/bin/web-ext.js run --source-dir dist/firefox --firefox-profile E:\Insta\private\ff-profile --profile-create-if-missing --keep-profile-changes --pref general.useragent.override="Mozilla/5.0 (Android 14; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0"`. In that window open responsive design mode (Ctrl+Shift+M, 412×915) and log in to Instagram. Grant the extension's site permissions if the options page opens.
- [ ] **Step 8: [OWNER]** Fixed request set: run `diagnose.js` on 5 posts (single image, single video, carousel, a post with a tagged account, an older post) and 1 reel; run `capture-dump.js` once each on a post, a reel, a story, a highlight, a profile; run `anchors-probe.js` on one of each page type. Save raw dumps to `E:\Insta\private\raw\` and paste the `diagnose`/`probe` output into the chat. Note which download buttons the old build shows (F6).
- [ ] **Step 9:** Run `node scripts/sanitise.ts E:\Insta\private\raw\<name>.json tests/fixtures/<name>.json` for each dump; open each output and confirm no real handle or id remains (grep for the owner's own handle).
- [ ] **Step 10:** Write `docs/superpowers/findings/2026-12-phase0.md` answering F1–F6 and the F3 verdict. If **dead**: stop, tell the owner, re-plan. Commit `docs: phase 0 findings and sanitised fixtures`.

### Task 3: Firefox-only cut, new identity, one-shot build

**Files:** Delete `src/inject.ts`, `src/xhr.ts`, `src/background/chrome.ts`, `src/manifest.chrome.json`; Modify `esbuild.config.mjs`, `src/constants.ts` (remove `EXTENSION_ID`), `src/manifest.firefox.json`, `package.json`, `README.md`.

**Interfaces:** Produces `node esbuild.config.mjs firefox [--watch]`: one-shot by default (`await ctx.rebuild(); await ctx.dispose()`), watches only with `--watch`; any platform other than `firefox` exits 1. `package.json` scripts: `build:ff`, `build:ff:watch`; remove `build:chrome` and the hard-coded-device `android` script.

- [ ] **Step 1:** Generate the id: `node -e "console.log('{'+crypto.randomUUID()+'}')"`; set it as `browser_specific_settings.gecko.id`; set `name` to "IG Downloader (personal build)", `version` `3.0.0` (in `package.json`, substituted into the manifest), `strict_min_version` "128.0" under both `gecko` and `gecko_android`, add `data_collection_permissions: { "required": ["none"] }`. Keep `webRequest*` permissions for now (removed in Task 8).
- [ ] **Step 2:** Make the esbuild config one-shot as above. Add a fork notice to the README.
- [ ] **Step 3: Verify.** `node esbuild.config.mjs firefox` exits 0 by itself; `node node_modules/typescript/bin/tsc --noEmit` exits 0; `node node_modules/web-ext/bin/web-ext.js lint --source-dir dist/firefox` reports 0 errors; `grep -rn "EXTENSION_ID\|externally_connectable" src` prints nothing; `node scripts/test.mjs` passes.
- [ ] **Step 4:** Commit `refactor: Firefox-only build, new identity, one-shot esbuild`.

### Task 4: Signed smoke build and phone install test

**Files:** Modify `docs/superpowers/findings/2026-12-phase0.md` (add **F7**).

- [ ] **Step 1: [OWNER]** In your own PowerShell set `$env:WEB_EXT_API_KEY` and `$env:WEB_EXT_API_SECRET` (values from the AMO credentials page; never in the chat or a file).
- [ ] **Step 2:** `node node_modules/web-ext/bin/web-ext.js sign --channel=unlisted --source-dir dist/firefox --artifacts-dir E:\Insta\private\signed`. Expected: a signed `.xpi` in that folder. If AMO rejects the manifest, fix it per the message and repeat.
- [ ] **Step 3: [OWNER]** Copy the `.xpi` to the phone. In Firefox 162: Settings → About Firefox → tap the logo 5 times, then Settings → "Install add-on from file", pick the `.xpi`. Record in F7: menu found yes/no, install ok yes/no, extension visible in the add-ons list yes/no.
- [ ] **Step 4:** If the install route is closed, **stop** and agree an alternative with the owner (Beta/Nightly, USB). Otherwise commit `docs: record phone install smoke test`.

### Task 5: Settings defaults, debug flag, failure toast

**Files:** Create `src/shared/debug.ts`, `src/content/utils/notify.ts`, `tests/settings.test.ts`, `tests/debug.test.ts`, `tests/notify.test.ts`; Modify `src/constants.ts`, `src/background/firefox.ts` (onInstalled), `src/content/utils/storage.ts`, `src/popup/index.tsx`; add dev dependency `linkedom`.

**Interfaces:**
- Produces: `DEFAULT_SETTINGS: Record<string, boolean | string>` (constants.ts; every `CONFIG_LIST` key present, `setting_debug: false`).
- Produces: `fillDefaults(existing: Record<string, unknown>): Record<string, unknown>` (constants.ts) returns only keys missing from `existing`, never overwriting a stored value including `false`.
- Produces: `createDebugLogger(isOn: () => boolean): (tag: string, ...args: unknown[]) => void`; content code uses `debugLog = createDebugLogger(() => !!storageCache.settings.setting_debug)`.
- Produces: `showFailure(step: string, detail?: string, doc?: Document, ttlMs?: number): void` creates a fixed-position `#igdl-toast` (replacing any existing one) showing `step` and `detail`, removed after `ttlMs` (default 5000). Never throws.

- [ ] **Step 1: Write failing tests:** `DEFAULT_SETTINGS.setting_debug === false` and all other boolean keys `true`; `fillDefaults({setting_enable_threads:false})` has no `setting_enable_threads` key and has every other key; logger prints only when `isOn()` is true; `showFailure('media-id','HTTP 401', doc)` leaves exactly one `#igdl-toast` containing both strings, a second call still leaves exactly one, and after `ttlMs` (node `mock.timers`) none; a `doc` whose `body` is null does not throw.
- [ ] **Step 2:** Run; expected FAIL. **Step 3:** Implement; onInstalled calls `fillDefaults`; add the "Debug logging" toggle to the popup. **Step 4:** Run; expected PASS. **Step 5:** `tsc --noEmit` clean; commit `feat: debug flag, default-settings helper, failure toast`.

### Task 6: Serialising queue and storage merge logic

**Files:** Create `src/shared/queue.ts`, `src/shared/save.ts`, `tests/queue.test.ts`, `tests/save.test.ts`. (`src/background/fn.ts` stays until Task 8.)

**Interfaces:**
- Produces `createQueue(): <T>(task: () => Promise<T>) => Promise<T>`: runs tasks one at a time in submission order; a rejected task rejects only its own promise.
- Produces (save.ts): `type MapStoreKey = 'highlights_data' | 'reels_edges_data' | 'profile_reels_edges_data' | 'stories_reels_media' | 'threads' | 'posts_data' | 'user_profile_pic_url'`; `const MAP_LIMIT = 200`; `limitMapSize(map: Map<unknown, unknown>, maxSize?: number): void`; `findValueByKey(obj: Record<string, any>, key: string): any`;
  `type ParsedCapture = { type: 'upsert'; key: MapStoreKey; entries: Array<[string, unknown]> } | { type: 'trayMerge'; reels: Record<string, unknown>; reelsMedia: Array<{ id: string } & Record<string, unknown>> } | { type: 'storyUser'; username: string; userId: string }`;
  `applyCapture(p: ParsedCapture): Promise<void>` (runs inside one module-level queue).
- Storage format is unchanged: Maps stored as `[key, value][]`.

- [ ] **Step 1: Write failing tests** (fake chrome): queue runs `[A(50ms), B(0ms)]` in order A, B; a throwing task does not stop the next; `upsert` of an existing key moves it to the end; inserting 205 entries leaves 200 and drops the first 5; `trayMerge` replaces a `reels_media` item with the same id and merges `reels` objects (regression for the old Chrome bug that used a string); `storyUser` sets both `stories_user_ids` and `id_to_username_map`; **20 concurrent `applyCapture` upserts to the same key with `delayMs: 10` on the fake store all end up present** (cross-call race).
- [ ] **Step 2:** Run; expected FAIL. **Step 3:** Implement (port logic from `background/fn.ts` and `background/firefox.ts`, apply `limitMapSize` to every Map store). **Step 4:** Run; expected PASS. **Step 5:** Commit `feat: serialised storage merge layer`.

### Task 7: Capture protocol and parsers

**Files:** Create `src/shared/capture.ts`, `tests/capture.test.ts`; Modify `src/constants.ts` (add `MESSAGE_CAPTURE = 'capture'`).

**Interfaces:**
- Produces: `CAPTURE_TAG = 'igdl-capture-v1'`; `interface CaptureMessage { tag: typeof CAPTURE_TAG; method: string; url: string; body: string }`; `type CaptureKind = 'tray' | 'graphql' | 'api-graphql' | 'route-definitions' | 'threads-graphql' | 'threads-route' | 'profile' | 'post-info'`.
- Produces: `classifyRequest(method: string, url: string, base: string): CaptureKind | null` (resolves `url` against `base`, matches origin + pathname, ignores the query except for `reel_ids=` on the tray; adds the `profile` and `post-info` endpoints found in F4).
- Produces: `isCaptureMessage(x: unknown): x is CaptureMessage`; `parseCapture(msg: CaptureMessage): ParsedCapture[]` (**never throws**, returns `[]` for anything unparseable).

- [ ] **Step 1: Write failing tests:** classify table: `POST /graphql/query` (relative and absolute, with `?x=1`) → `'graphql'`; `GET /api/v1/feed/reels_media/?reel_ids=1` → `'tray'`; `GET /api/v1/other/` → `null`; `POST https://www.threads.com/graphql/query` → `'threads-graphql'`; `isCaptureMessage` rejects a wrong tag, a missing field and a non-object. Parse tests: a `bulk-route-definitions` body beginning `for (;;);` with a `/stories/alice/` payload gives one `storyUser`; a graphql body with `xdt_api__v1__feed__reels_media__connection` gives upserts to **both** `highlights_data` and `stories_reels_media` with identical ids; reels-home → `reels_edges_data` keyed by `media.code`; profile-reels → `profile_reels_edges_data`; each of the six Threads edge shapes from the old `xhr.ts` → `threads` keyed by `item.post?.code || item.code`; profile and post-info fixtures from F4 → `user_profile_pic_url` / `posts_data`; bodies `'<html>'`, `''`, `'null'`, `'{"data":null}'` and a 5 MB string of `'x'` all return `[]` without throwing.
- [ ] **Step 2:** Run; expected FAIL. **Step 3:** Implement. **Step 4:** Run; expected PASS. **Step 5:** Commit `feat: capture protocol and response parsers`.

### Task 8: Page hook, receiver, manifest and background wiring

**Files:** Create `src/page-hook.ts`, `src/capture-receiver.ts`, `tests/page-hook.test.ts`, `tests/receiver.test.ts`; Modify `esbuild.config.mjs`, `src/manifest.firefox.json`, `src/background/firefox.ts`; Delete `src/background/fn.ts`.

**Interfaces:**
- Produces: `interface HookWindow { location: { origin: string }; fetch: typeof fetch; XMLHttpRequest: typeof XMLHttpRequest; postMessage(m: unknown, target: string): void }`; `installHooks(win: HookWindow, classify?: typeof classifyRequest): void` (idempotent per window, via a symbol property).
- Produces: `handleWindowMessage(e: { source: unknown; data: unknown }, win: unknown, send: (m: unknown) => Promise<unknown>): void` forwards `{ type: MESSAGE_CAPTURE, data }` once when `e.source === win && isCaptureMessage(e.data)`.
- Consumes: Tasks 6, 7.

- [ ] **Step 1: Write failing tests** (fake window): a watched `fetch` posts exactly one message `{tag, method, url, body}` and the caller can still read the original response body; an unwatched URL posts nothing; a response whose `clone().text()` rejects still returns the response and leaves no unhandled rejection; a non-OK response posts nothing; a watched XHR posts on `load`; relative URLs are resolved; calling `installHooks` twice does not double-post. Receiver: foreign `source` ignored, wrong tag ignored, valid message forwarded once.
- [ ] **Step 2:** Run; expected FAIL. **Step 3:** Implement. Classic-script build: add a second esbuild build with `format:'iife'`, `bundle:true`, no splitting, entries `src/page-hook.ts` and `src/capture-receiver.ts` (they must not produce `import` statements).
- [ ] **Step 4:** Manifest: `content_scripts` = (1) `page-hook.js`, `run_at: document_start`, `world: "MAIN"`; (2) `capture-receiver.js`, `run_at: document_start`; (3) `content/loader.js`. All three for `https://www.instagram.com/*` and `https://www.threads.com/*`. Add `page-hook.js` to `web_accessible_resources`. Remove permissions `webRequest`, `webRequestBlocking`, `webRequestFilterResponse`.
- [ ] **Step 5:** `background/firefox.ts`: delete the `webRequest` listener and its helpers; on `MESSAGE_CAPTURE` run `for (const p of parseCapture(data)) await applyCapture(p)` inside try/catch, logging through a background-side `createDebugLogger` that reads `setting_debug` from `chrome.storage.sync`; delete `background/fn.ts`. Keep open-tab and ZIP handlers.
- [ ] **Step 6: Verify offline.** `node scripts/test.mjs` passes; `tsc --noEmit` clean; `grep -nE "^(import|export) " dist/firefox/page-hook.js dist/firefox/capture-receiver.js` prints nothing; `web-ext lint` has 0 errors.
- [ ] **Step 7: [OWNER] Verify live** (Task 2's `web-ext run` command, `setting_debug` on): browse home, a profile, a story, a highlight and a reel; the background console (about:debugging → Inspect) logs one capture line per watched response and `chrome.storage.local` gains `stories_reels_media`, `highlights_data`, `reels_edges_data`. Also check whether `browser.permissions.contains({origins:[…]})` is already true without visiting the options page (Firefox 127+ grants MV3 host permissions at install).
- [ ] **Step 8:** If it is true, delete the options page and flow (`src/options/`, `public/options/`, `options_ui`, `openOptionsPage` in onInstalled, the esbuild entry); otherwise keep them. If the page hook never fires (`world:"MAIN"` ignored), have the receiver inject `<script src=runtime.getURL('page-hook.js')>` instead and re-verify.
- [ ] **Step 9:** Commit `feat: page-context capture replaces webRequest interception`.

### Task 9: Media resolver, captured-first, visible failures

**Files:** Create `src/content/utils/resolve.ts`, `tests/resolve.test.ts`; Modify `src/content/utils/fn.ts` (`getDataFromAPI`, `getUrlFromInfoApi`), and replace every `alert(...)` in `src/content/*.ts` with `reportFailure`.

**Interfaces:**
- Produces: `type FailureStep = 'app-id' | 'post-id' | 'media-id' | 'info-call' | 'parse'`; `interface Failure { step: FailureStep; detail: string }`; `type Result<T> = { ok: true; value: T } | { ok: false; failure: Failure }`.
- Produces: `extractAppId(scriptTexts: string[]): string | null`; `findShortcode(pathname: string, hrefs: string[]): string | null` (today's `findPostId` as a pure function); `extractMediaId(html: string): string | null`; `mediaIdFromEmbedded(scriptTexts: string[], shortcode: string): string | null`; `fetchMediaInfo(ids: { appId: string; mediaId: string }, fetchImpl?: typeof fetch): Promise<Result<Record<string, any>>>` (retries once on 429 or 5xx); `lookupCaptured(shortcodeOrId: string): Promise<Record<string, any> | null>` (reads `posts_data`); `pickCarouselItem<T>(items: T[], idx: number): T` (clamps to `[0, items.length-1]`).
- Produces: `reportFailure(f: Failure): void` (`debugLog` plus `showFailure(f.step, f.detail)`).
- The extractors follow F1–F2; the old regex shapes stay as secondary matches.

- [ ] **Step 1: Write failing tests:** `findShortcode('/p/ABC/', [])`→`'ABC'`; `'/reels/ABC/'`, `'/reel/ABC/'`→`'ABC'`; `'/u/p/ABC/'` via hrefs→`'ABC'`; `'/stories/u/123/'`→`'123'`; no match→`null`. `extractAppId`/`extractMediaId`/`mediaIdFromEmbedded`: one test on the old shape and one on the F1/F2 shape from the fixtures. `fetchMediaInfo` with a fake `fetch`: 200 with `{items:[x]}`→ok; 401→`info-call` with `401` in `detail`; 429 then 200→ok after one retry; 429, 429→failure; 200 with `{items:[]}`→`parse`. `pickCarouselItem([a,b,c], 99)`→`c`, `(…, -1)`→`a`.
- [ ] **Step 2:** Run; expected FAIL. **Step 3:** Implement; `getDataFromAPI` order: `lookupCaptured` → ids (page, then embedded JSON, then fetched HTML) → `fetchMediaInfo` → `null` after `reportFailure`. `getUrlFromInfoApi` uses `pickCarouselItem`. **Step 4:** Run; expected PASS; `tsc` clean.
- [ ] **Step 5: [OWNER]** live: single post, video post and a carousel download from the feed and a detail page; on a forced failure (offline) the toast names the step. **Step 6:** Commit `feat: captured-first media resolution with visible failures`.

### Task 10: Download hardening and ZIP fix

**Files:** Modify `src/content/utils/fn.ts` (`downloadResource`, `forceDownload`; drop the `Origin` header lines), `src/content/utils/filename.ts`, `src/content/utils/zip.ts`, `src/background/firefox.ts` (ZIP download), `tests/download.test.ts`.

**Interfaces:** Produces `sanitiseFilename(name: string): string` (replaces `/ \ : * ? " < > |` and control characters with `_`, trims leading/trailing dots and spaces, never returns `''`, falls back to `'download'`); `extensionFor(contentType: string | null | undefined, url: string): string` (`image/jpeg`→`jpeg`, `video/mp4`→`mp4`; `application/octet-stream` or missing → the extension in the URL path; else `jpg`); `triggerDownload(doc: Document, href: string, filename: string, revokeAfterMs?: number, revoke?: (u: string) => void): void` (default 10 000 ms; the link is removed immediately, the blob URL revoked only after the delay); `downloadResource(params, deps?: { fetchImpl?: typeof fetch; doc?: Document }): Promise<void>` shows `showFailure('download', …)` on a non-OK response or a thrown error.

- [ ] **Step 1: Write failing tests:** `sanitiseFilename('a/b:c')`→`'a_b_c'`; `'...'`→`'download'`; accented text kept; `getFilenameFromUrl({username:'a/b', …})` contains no `/`; `extensionFor('application/octet-stream','https://x/y/z.mp4?e=1')`→`'mp4'`, `(null,'https://x/y/z')`→`'jpg'`; `triggerDownload` does not call `revoke` synchronously and does after the delay (mock timers); `downloadResource` with a 403 fake fetch shows a `#igdl-toast` and does not create a link.
- [ ] **Step 2:** Run; expected FAIL. **Step 3:** Implement; the Firefox ZIP path and `forceDownload` use `triggerDownload`; the extension comes from `extensionFor`. **Step 4:** Run; expected PASS. **Step 5:** Commit `fix: download errors visible, safe filenames, delayed blob revoke`.

### Task 11: Render scheduler (replaces the 2-second poll)

**Files:** Create `src/content/utils/scheduler.ts`, `tests/scheduler.test.ts`; Modify `src/content/index.ts`.

**Interfaces:** Produces `createScheduler(run: () => void, opts?: { delayMs?: number; maxWaitMs?: number }, deps?: { setTimer(fn: () => void, ms: number): unknown; clearTimer(h: unknown): void; isHidden(): boolean; now(): number }): { notify(): void; dispose(): void }`. Defaults `delayMs` 250, `maxWaitMs` 2000. Semantics: many `notify()` calls coalesce into one `run` after `delayMs` of quiet, but never later than `maxWaitMs` after the first; if hidden when it fires, skip and re-arm on the next `notify`; `dispose` cancels.

- [ ] **Step 1: Write failing tests** (fake deps): 50 `notify()` within 100 ms → `run` once; `notify()` every 100 ms for 5 s → `run` at least 2 times (not starved); hidden → `run` not called; `dispose()` then timers fire → not called.
- [ ] **Step 2:** Run; expected FAIL. **Step 3:** Implement. In `index.ts` remove `setInterval`; create the scheduler with `run = () => requestIdleCallback(processPage)` honouring `shouldDoNothing()`; `new MutationObserver(() => s.notify()).observe(document.body, { childList: true, subtree: true })`; also `notify()` on `visibilitychange`, `popstate` and once at start. `processPage` must stay idempotent (it already checks `CLASS_CUSTOM_BUTTON`).
- [ ] **Step 4:** Run; expected PASS. **Step 5: [OWNER]** live: navigating feed → post → back shows buttons within about a second; the tab idle for a minute shows near-zero CPU in the task manager. **Step 6:** Commit `perf: MutationObserver scheduler replaces polling`.

### Task 12: Anchors module and the Post, Feed and Reel handlers

**Files:** Create `src/content/utils/anchors.ts`, `tests/anchors.test.ts`, `tests/fixtures/dom/*.html` (handwritten minimal structure from F5, no real content); Modify `src/content/post.ts`, `homefeed.ts`, `profile-reel.ts`.

**Interfaces:** Produces, all pure over `ParentNode` and each trying the F5 anchor first, then today's SVG-path selector as fallback:
`findActionRow(root: ParentNode): HTMLElement | null` (container for the like/comment/share row of a post, feed article or detail page); `findReelRail(item: ParentNode): HTMLElement | null`; `findCommentRow(root: ParentNode): HTMLElement | null` (profile reel page). Handlers call these instead of the `parentNode`×N chains and `path[d=…]` queries.

- [ ] **Step 1: Write failing tests** per finder with `linkedom`: finds the container in the fixture; returns `null` on an empty page; **still finds it when one extra wrapper `div` is inserted**; **still finds it when every `aria-label` is replaced by text in another language** (Review Focus 3).
- [ ] **Step 2:** Run; expected FAIL. **Step 3:** Implement; switch the three handlers. **Step 4:** Run; expected PASS. **Step 5: [OWNER]** live: buttons appear on feed, post detail and a reel page. **Step 6:** Commit `refactor: resilient anchors for post, feed and reel handlers`.

### Task 13: Anchors for stories, highlights, reels and profile; carousel index

**Files:** Modify `src/content/utils/anchors.ts`, `tests/anchors.test.ts`, `src/content/stories.ts`, `highlights.ts`, `reels.ts`, `profile.ts`, `post.ts`, `post-detail.ts`, `profile-reel.ts`.

**Interfaces:** Produces `findStoryMenuRow(root: ParentNode): HTMLElement | null`; `findProfileHeaderMenu(doc: ParentNode): HTMLElement | null`; `findProfileTiles(doc: ParentNode, kind: 'posts' | 'reels' | 'tagged'): HTMLElement[]`; `getCarouselIndex(root: Element, search: string): number` (0-based; `img_index` first, then `aria-current` or the slide nearest the viewport centre; never negative, returns 0 when nothing is found).

- [ ] **Step 1: Write failing tests** (same style as Task 12, extra fixtures for each page type): each finder as above; `getCarouselIndex(root,'?img_index=3')`→`2`; with no param and the third slide marked current →`2`; nothing marked →`0`; `?img_index=0`→`0`.
- [ ] **Step 2:** Run; expected FAIL. **Step 3:** Implement; replace the positional `:nth-child` dot chains in `post.ts`, `post-detail.ts` and `profile-reel.ts` with `getCarouselIndex`. **Step 4:** Run; expected PASS. **Step 5: [OWNER]** live: a carousel gives the right slide for slides 1, 2 and the last; story, highlight and profile buttons appear. **Step 6:** Commit `refactor: resilient anchors for stories, highlights, profile; carousel index`.

### Task 14: Known bugs and the video-hack guard

**Files:** Modify `src/content/profile.ts`, `highlights.ts`, `post.ts`, `post-detail.ts`, `threads/post.ts`, `src/content/utils/video.ts`, `src/constants.ts`, `src/popup/index.tsx`, `src/content/utils/storage.ts`, `src/background/firefox.ts`; Create `tests/bugs.test.ts`.

**Interfaces:** Produces `pickProfilePicUrl(map: Map<string, unknown>, username: string | null | undefined, fallbackSrc: string | null): string | null`; `posterFromLinks(hrefs: Array<string | null>): string` (the single path segment of the first one-segment href, else `'highlights'`); `posterFromArticle(article: Element): string | undefined` (author link inside the article header only; never the first `<a>`; `undefined` if absent); `threadsMediaUrls(post: Record<string, any>): string[]` (extracted from `handleMedia`, same precedence).

- [ ] **Step 1: Write failing tests:** `pickProfilePicUrl` prefers the captured URL, else the fallback, else `null`; `posterFromLinks(['/a/b/', '/alice/'])`→`'alice'`, `([])`→`'highlights'`; `posterFromArticle` returns the header author when a tagged account's link appears earlier in the media area (fixture), `undefined` with no header; `threadsMediaUrls` returns one URL per carousel item in order; with the video-controls setting **off**, calling `handleVideoMaskClip` on a fixture adds no `<script>` to the document and sets no `dataset.customVolumeAttached`.
- [ ] **Step 2:** Run; expected FAIL. **Step 3:** Implement and wire: `profile.ts` uses `pickProfilePicUrl`; `highlights.ts` uses `posterFromLinks`; `post*.ts` drop the first-`<a>` fallback for `posterFromArticle`; `threads/post.ts` passes `index` (`i + 1`) when more than one URL and `setting_format_use_indexing`; add `if (!storageCache.settings.setting_enable_video_controls) return;` at the top of `handleVideoMaskClip`; remove the dead `setting_enable_explore_video_clickthrough` (constants, defaults, popup, `StorageSettings`, `handleVideo`, `attachExploreNavigation`) and the per-message `console.log` in the background.
- [ ] **Step 4:** Run; expected PASS; `tsc` clean. **Step 5: [OWNER]** live: profile picture is full-size; a highlight and a tagged-account post are named after the right account; video controls still work with the setting on and the feed is untouched with it off. **Step 6:** Commit `fix: profile pic, poster names, Threads index, dead setting, inert video hack`.

### Task 15: Package, sign, desktop and phone verification

**Files:** Create `docs/phone-checklist.md`; Modify `docs/superpowers/findings/2026-12-phase0.md` (add **F8** results), `README.md`.

- [ ] **Step 1:** Write `docs/phone-checklist.md`: a results table for the 11 items in spec section 8 (single image, single video, carousel 1/2/last, reel in `/reels/` and `/reel/<code>/`, multi-item story, highlight, full-size profile picture, filename template and index, ZIP (desktop only), normal browsing and video controls on/off, Threads smoke test), columns: desktop-mobile-UA result, phone result, saved filename.
- [ ] **Step 2:** `node scripts/test.mjs`, `node node_modules/typescript/bin/tsc --noEmit`, `node node_modules/eslint/bin/eslint.js src`, `node esbuild.config.mjs firefox`, `node node_modules/web-ext/bin/web-ext.js lint --source-dir dist/firefox`: all pass with 0 errors.
- [ ] **Step 3: [OWNER]** Run the full checklist in the Task 2 `web-ext run` window; paste the table back. Fix anything that fails before continuing.
- [ ] **Step 4:** Raise the version (`3.0.1`), sign with the Task 4 commands, copy the `.xpi` to the phone, install it, replacing the smoke build.
- [ ] **Step 5: [OWNER]** Run checklist items on the phone, plus: the file lands in the phone's Downloads, the popup opens and settings persist. Record in F8.
- [ ] **Step 6:** Commit `docs: phone checklist and results`. Then request a fresh whole-branch review of `firefox-android-revival` against the spec.
