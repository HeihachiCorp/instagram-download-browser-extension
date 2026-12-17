# Design: revive the Instagram downloader for Firefox (Android first), personal use

Date: 2026-12-17. Status: **approved by the owner, 2026-12-17.** Implementation plan: `docs/superpowers/plans/2026-12-17-firefox-android-revival.md`.
Background reading: `E:\Insta\instagram-download-extension-code-notes.md` (full code review, bug list, diagnostic checks).
Baseline: this repo at `8032a19` ("version 2.5.0"), a fork of `TheKonka/instagram-download-browser-extension` (MIT).

## 1. Intent

The upstream extension stopped working in late 2026 and the author no longer maintains it. The owner of this repo wants a working copy **for their own use in Firefox on their Android phone**. It is not for publishing, and it will not be listed anywhere.

"Working" means: on Instagram's mobile website, the download button appears and saves the right file with a sensible name for single posts, carousels, reels, stories, highlights and profile pictures.

## 2. Goals, non-goals, anti-goals

**Goals**
- G1. Download works on the **mobile layout** of instagram.com in Firefox: post (image and video), carousel (the *current* slide), reel, story, highlight, profile picture.
- G2. The same build keeps working in desktop Firefox. It is the test bed, and desktop-only features (ZIP) stay.
- G3. Survive the next Instagram DOM change better than today: fewer hard-coded selectors, no 2-second blind poll.
- G4. Failures are visible: a non-blocking message saying *what* failed, instead of a silent log or an `alert()`.
- G5. A signed, permanently installable `.xpi` for the owner's phone, under the owner's own add-on ID.

**Non-goals**
- Chrome support (all Chrome code is deleted).
- A public listing, other users, store review, a privacy policy.
- Bulk or "download all" features, and the feature requests in the upstream tracker.
- Threads: its code stays and shares the new data path, but it gets only a smoke test and is not a success criterion.

**Anti-goals** (failure even if downloads work)
- Breaking Instagram browsing or playback. The video-controls hack is the main suspect (see 5.6).
- Any data leaving the browser to anywhere except Instagram's own hosts. There is none today. Keep it that way: no telemetry, no analytics.
- Extra traffic to Instagram beyond what the extension makes today (the same per-click media-info call). No loops, no prefetching. This runs on the owner's real account.
- Committing credentials, session cookies, API keys or captured private JSON to the repo.

## 3. Constraints

- **Cannot test on the phone.** No `adb`, no USB link. Testing is desktop Firefox with an Android user-agent (Instagram then serves its mobile site, and `checkType()` returns `'android'`). This does not cover touch input, Android download handling, the Android popup UI or the install route. The owner runs a short checklist on the phone at the end (section 8).
- **Instagram needs a login.** The owner logs in by hand in a dedicated Firefox profile. The assistant never types credentials. Captured responses contain private data: they stay local, are sanitised if ever kept as fixtures, and are never committed unsanitised.
- **Firefox ≥ 128** is required, for `world: "MAIN"` content scripts. Today's `strict_min_version` of `120.0a1` must be raised.
- **New add-on identity.** The existing gecko ID `1094918@gmail.com` belongs to the original author, and signing under it will be refused. A new ID and name are needed. The MIT notice and credit to konka stay.
- **Signing path:** AMO "unlisted" automatic signing (free, needs the owner's AMO account and API key, which are supplied by the owner and kept out of the repo). Android Release accepts a signed `.xpi` through its hidden debug menu ("Install add-on from file"). Which versions expose that menu is unverified; this is flagged as a risk (section 9).
- Windows host, Node 24, pnpm. `esbuild` and `web-ext` are already dev dependencies.
- There are no tests today.

## 4. Approaches considered

**Fix depth** (the owner chose 2):
1. *Targeted repair.* Diagnose, fix the broken link and the known bugs. Smallest, but leaves the fragility.
2. *Repair plus Firefox-only hardening.* **Chosen.** Everything in 1, plus removing Chrome code, replacing the blind poll with an observer, de-fragilising selectors.
3. *Rebuild around captured data only.* Most durable, but close to a rewrite. Kept in reserve: used only if phase 0 shows the info-API chain is dead and cannot be repaired.

**Data capture** (the owner chose B):
- A. Keep `webRequest.filterResponseData`: works on desktop, **unconfirmed on Android**.
- **B. Hook `fetch` and `XMLHttpRequest` in the page's own context.** **Chosen.** One mechanism for desktop and Android, so desktop testing predicts the phone. It needs no `webRequest` permissions and no extension-ID messaging. The cost is depending on Instagram's use of `fetch`/XHR.
- C. Both, with fallback: rejected as double the interception code for a single user.

**Install route:** self-signed unlisted `.xpi` (chosen, for daily use). Temporary add-on and Developer Edition/Nightly are used only during development, or if signing is blocked.

## 5. The design

### 5.1 Firefox-only cut and new identity (phase 1)
- Delete: `src/inject.ts`, `src/xhr.ts`, `src/background/chrome.ts`, `src/manifest.chrome.json`, the `chrome` target in `esbuild.config.mjs`, the `EXTENSION_ID` constant, and `externally_connectable`.
- Manifest: new `gecko.id` (generated by the builder, a GUID in braces or an email-shaped local string), new `name`, `strict_min_version: "128.0"` for both desktop and `gecko_android`. Drop `webRequest`, `webRequestBlocking`, `webRequestFilterResponse`. Keep `storage` and `unlimitedStorage`. Keep `host_permissions`.
- On Firefox ≥ 127 an MV3 extension's host permissions are meant to be granted at install. **Verify this** when loading the build. If confirmed, delete the options page and the permission-request flow. If not, keep them.
- Build script becomes one-shot (`rebuild` then `dispose`) with an optional `--watch` flag.

### 5.2 Page-context data capture (phase 2)
- New file `src/page-hook.ts`, registered in the manifest as a content script with `"world": "MAIN"`, `"run_at": "document_start"`, for `https://www.instagram.com/*` and `https://www.threads.com/*`.
- It wraps `window.fetch` and `XMLHttpRequest.prototype.open/send`. For responses whose URL is on the watch list it reads a **clone** (`response.clone().text()` for fetch, `responseText` on `load` for XHR). It never alters the response or the request, and swallows its own errors so that it cannot break the page.
- Watch list = today's list (stories tray `reels_media`, `graphql/query`, `api/graphql`, `bulk-route-definitions`, the Threads endpoints) **plus** whatever phase 0 shows Instagram now uses for media and profile data. The list lives in one constants file.
- It sends matches to the isolated content script with `window.postMessage({ source: '<extension-specific tag>', url, body })`. The receiver checks `event.source === window` and the tag, validates the shape, and treats the data as untrusted: it can only influence what the extension offers to download.
- The isolated content script calls the existing `save*` functions (moved from `background/fn.ts` into `src/shared/`), which write to `browser.storage.local`. Storage writes are **read-modify-write on shared keys, now from several tabs**, so they go through a single serialising queue.
- Fallback if `world: "MAIN"` proves unavailable on Android: inject the same script as a `<script src>` web-accessible resource, as the old Chrome path did.
- The background page shrinks to: write default settings on install/update, open-in-new-tab, build-ZIP.

### 5.3 Media resolution (phase 3, shaped by phase 0)
Today a click runs: scrape app-id → fetch post HTML to scrape media id → call `i.instagram.com/api/v1/media/<id>/info/`. One failed step returns `null`. The new order is:

1. **Captured data first:** look up the shortcode or media id in the caches filled by 5.2.
2. **Info API**, with the media id taken from captured data or the page's embedded JSON rather than a regex over fetched HTML. The app-id source is whatever phase 0 shows to be stable.
3. **DOM fallback** (kept, last resort).
4. **Visible failure** with the step that failed (5.7).

Phase 0 decides which link is actually broken. If the info API itself is dead and cannot be repaired, switch to approach 3 of section 4 (captured-data-only) and say so.

### 5.4 Selectors and observation (phase 4)
- Replace the `setInterval(2000)` poll with a `MutationObserver` on `document.body`, debounced (`requestAnimationFrame` or `requestIdleCallback`), skipping hidden tabs. Run once at start and on URL change.
- Replace `path[d=…]` and `parentNode`×6–8 chains with anchors derived **from the live mobile DOM in phase 0**. Caveat: `aria-label` text is localised, so it is not a safe anchor if the owner's Instagram language differs. The builder must choose anchors that hold in the owner's language (roles, structure, `data-*`) and may keep the SVG path as a secondary fallback.
- Carousel slide detection must not depend on positional `:nth-child` chains; prefer the `img_index` URL parameter, `aria-current` or `scroll`-position arithmetic on the real slide list.

### 5.5 Known bugs to fix (phase 5)
From the code review notes, section 5:
- Profile picture: capture the endpoint that carries the HD picture and write `user_profile_pic_url`, or remove the dead read.
- Firefox ZIP: delay `revokeObjectURL`.
- Highlight username (`hrefArr[1]` after a `length === 1` test).
- Wrong poster on tagged posts: never take "first `<a>` in the article" as the author.
- Threads carousels: pass the index.
- `downloadResource`: report failures; derive the extension from the URL when the content type is `application/octet-stream`; strip characters illegal in filenames.
- Remove the dead "explore clickthrough" setting; drop the stray `console.log` of every message.

### 5.6 Video-controls hack: **kept** (owner decision)
`video.ts` (about 740 lines) and `mute-lock.ts` force native `<video controls>` onto Instagram's players. It is unrelated to downloading and is the likeliest source of playback and layout complaints upstream, but **the owner finds it very useful on the phone, so it stays and stays enabled by default, as today.**
- It is not rewritten. Work on it is limited to: (a) it must keep working through the Firefox-only cut and the observer change (5.4), since it is driven by the same page handlers; (b) it must stay inert when the setting is off (no listeners, no injected `mute-lock.js`), so the owner can switch it off if Instagram breaks it; (c) it gets its own live checks on the mobile layout (section 8, item 10).
- **Limit of what can be tested here:** the hack is mostly touch behaviour (taps, swipes, the bottom inset above Instagram's nav bar). Desktop Firefox with an Android user-agent will not exercise real touch, so this part is verified on the phone by the owner, not by us.
- Out of scope: fixing upstream's reports against it (#133, #126, #94, #92) unless the owner sees them too.
- The dead "explore clickthrough" setting is separate from this: `handleVideo()` is never called, so the setting does nothing. Assistant's call: remove the setting, unless the owner wants it wired up.

### 5.7 Failure messages (G4)
One small helper that shows a short, auto-dismissing, non-blocking message in the page (not `alert()`), naming the step: "no app id", "no media id", "info call returned 4xx", "media URL fetch blocked".

## 6. Phases

| Phase | Content | Output |
|---|---|---|
| 0 | **Diagnose** in desktop Firefox with Android UA, logged-in dedicated profile: run the three API-chain checks; record which selectors still match; list which endpoints/shapes carry media, stories, highlights, profile data. | A short findings file. The decision rule for 5.3. |
| 1 | Firefox-only cut, new identity, one-shot build, loads cleanly in `web-ext run`. | A build that loads with no Chrome code. |
| 2 | `page-hook` capture, shared storage module, serialised writes, unit tests for parsers. | Caches fill on desktop with mobile UA. |
| 3 | New media-resolution order, visible failures. | Posts, carousels, reels, stories, highlights download. |
| 4 | MutationObserver, hardened selectors. | No poll. Buttons appear promptly. |
| 5 | Known-bug fixes; confirm the kept video-controls hack still works and is inert when off. | The bug list closed. |
| 6 | Package, lint, sign (unlisted), phone checklist. | A signed `.xpi` and a one-page phone checklist. |

Each phase ends with a build, `tsc --noEmit`, the unit tests, and the live checks for what changed.

### 6.1 Calls made after the builder review (assistant's calls, open to correction)
- **Who runs what.** The assistant builds, writes tests and runs everything that does not need the owner's login (build, `tsc`, unit tests, `web-ext lint`). The owner runs `web-ext run` with the dedicated profile, logs in, works through the live checklist and pastes back results. To make that cheap, the extension has a **debug flag** (a stored setting, off by default) that logs one compact line per capture, resolution step and failure, which the owner can copy from the console. Phases are sized so each needs one hand-off at most, and as much as possible is verified offline with fixtures first.
- **When "the info API is dead" (switch to approach 3 of section 4).** Dead means: with an app-id and media-id taken from the live page and the same headers the page itself uses, the info call is refused (401/403) or returns a payload with no media URLs, and the same result repeats after one retry (a single 429 or 5xx is transient, not dead). A wrong or missing app-id or media-id is **repairable**, not dead: it is step 1 or 2 of the chain, not the endpoint. The repair is time-boxed to one working session; if the chain is still failing after that, switch.
- **Early signing smoke test.** To de-risk G5 before the work depends on it, phase 1 also produces a minimal signed unlisted `.xpi` of the new identity, to be installed on the phone once the owner has answered the version question. If that install route is closed, phase 6 changes before any other work is wasted.
- **Phase 0 traffic cap.** Phase 0 makes a small, fixed set of requests (a handful of posts, one reel, one story, one highlight, one profile), captures the responses once, and everything after works from sanitised fixtures. It does not re-probe each phase.

## 7. What is left to the builder
- The new gecko ID value and add-on name.
- The postMessage tag, the exact watch-list entries and response-shape parsers (determined in phase 0).
- The test runner (Node's built-in `node:test` is enough; add no framework unless it earns its place).
- The exact selectors, and the exact form of the failure toast.
- Whether to remove the options/permission page (depends on the 5.1 verification).

## 8. Testing

**Automated (phases 2–5):** unit tests for filename building, id/shortcode parsing, response parsers (`save*` against small **sanitised** fixtures), the carousel-index function, the storage write queue. Plus `tsc --noEmit`, `eslint` and `web-ext lint` on the build.

**Live, desktop Firefox with Android UA:** `web-ext run` with a dedicated profile (pref `general.useragent.override` set to an Android Firefox UA), owner logs in once. The checklist, each item recorded pass/fail with the saved filename:
1. single image post; 2. single video post; 3. carousel, slides 1, 2 and the last (the *right* slide each time); 4. a reel in `/reels/` and a direct `/reel/<code>/`; 5. a multi-item story; 6. a highlight; 7. profile picture (full-size, not thumbnail); 8. filename template and index setting; 9. ZIP on desktop layout; 10. browsing Instagram feels normal (no layout breakage), and with "Show Controls Offered By Browser" on, native controls appear and work on feed videos, reels and stories, with the setting off nothing changes; 11. Threads smoke test.

Assistant-driven diagnosis uses Playwright (Firefox, Android UA) for DOM and endpoint checks in a window the owner logs into. Extension-loaded end-to-end runs are done by the owner against the checklist above, since automated extension loading in Firefox is not available.

**On the phone (owner, after install):** items 1–8 above, plus: the download lands in the phone's Downloads folder, the popup opens and the settings stick.

## 9. Risks
- **Instagram may serve different DOM per account or A/B bucket** (the author could not reproduce some upstream bugs). A fix proven on this account may not hold on another. Acceptable for a single-user build.
- **`world: "MAIN"` on Firefox Android** is assumed to match desktop from 128. Fallback is in 5.2.
- **Install menu availability** on the phone's Firefox version is unverified. Fallbacks: Beta/Nightly, or temporary install via `web-ext` once a USB link exists.
- **Account risk:** the extension calls Instagram's private media-info endpoint with the owner's session. The design adds no new request types and no loops, but the endpoint is private and may change or be rate-limited.
- **Phase 0 might show the info API is dead.** Then phases 3–4 grow, because approach 3 (captured-data-only) takes over.

## 10. Decisions for the owner
1. Video-controls hack: keep but default off (proposed), or delete? Do you use "Show Controls Offered By Browser" on the phone today?
2. What Firefox (channel and version) is on the phone? Raising the minimum to 128 depends on it, and so does the install route.
3. Is probing your real Instagram account in phase 0 acceptable (small fixed set of requests, section 6.1), or is there a throwaway account?
4. Do you have an AMO account (free) for the unlisted signing, and will you provide the API key yourself when we reach phase 6?

*Answers so far:*
- **Q2 (phone Firefox): 162.0.1, build 2016202079.** The version has no `a1` or `b` suffix, so it is a Release build (assistant's reading; channel not stated by the owner). 162 is well above 128, so the minimum can be raised to 128 as designed. Whether this Release build shows "Install add-on from file" is still to be confirmed by the phase-1 signed smoke test.
- **Q1 (video hack): keep it, "very useful".** Section 5.6 is updated: kept, enabled by default as today, not deleted.
- **Q3 (account probing): yes.** The owner will log in to Instagram themselves, on their real account, in the dedicated test profile; the assistant never handles credentials. Phase 0 stays within the small fixed request set of section 6.1.
- Q4 (AMO account): **not yet answered.** It does not block approval or phases 0 to 5. It is needed for the phase-1 signed smoke test, so the owner should have the account and an API key ready by then.
