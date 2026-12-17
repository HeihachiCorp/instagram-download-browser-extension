# Phone checklist

Results of each check. "Test profile" means desktop Firefox 162 with an Android user-agent, signed in to Instagram, which is the closest this project can get to the phone. The phone column is for the person holding the phone.

| # | Check | Test profile | Phone |
|---|---|---|---|
| 1 | Single image post downloads, named `username-id-date` | pass | pass (owner, signed install) |
| 2 | Video downloads (reel and post video) | pass (reel, 16 MB mp4) | pass (owner, signed install) |
| 3 | Carousel: current slide downloads, name carries `_N` | pass (slide 1, slide 3) | pass (owner, signed install) |
| 4 | Reel in the reels feed and on its own page | pass (both) | pass (owner, signed install) |
| 5 | Story with several items | pass for one story from the home tray (item 3 downloaded as `account-id_3-date.mp4`); other items and image stories not tried | pass (owner, signed install) |
| 6 | Highlight, including a video highlight | pass (7 MB mp4) | pass (owner, signed install) |
| 7 | Profile picture is full size | pass (1080x1080) | pass (owner, signed install) |
| 8 | Filename template and index setting | pass | pass (owner, signed install) |
| 9 | ZIP of a carousel (desktop layout only, the button is hidden on mobile) | pass on a directly loaded post, 11 files plus `caption.txt`; fails inside the desktop dialog (upstream layout) | n/a |
| 10 | Browsing feels normal; video controls work when on and change nothing when off | pass | |
| 11 | Threads smoke test | pass signed out: a video on the public `@instagram` profile downloaded; the signed in feed was not tried because this profile has no Threads login | |

Owner report, 2026-12-17: the signed build is installed on the phone and every download type works. Rows 9 to 11 were not individually confirmed on the phone.

On the phone, also confirm: the file lands in the Downloads folder, the toolbar popup opens, a changed setting is still there after restarting Firefox, and a failed download shows a short message at the bottom of the page instead of nothing.

## Signing and installing

1. Create an add-ons account and an API key (Developer Hub, "Manage API keys"). Keep the key and secret out of files and chat.
2. In your own terminal: set `WEB_EXT_API_KEY` and `WEB_EXT_API_SECRET`, then from the repo run
   `node esbuild.config.mjs firefox` and
   `node node_modules/web-ext/bin/web-ext.js sign --channel=unlisted --source-dir dist/firefox --artifacts-dir <folder outside the repo>`.
   Raise `version` in `package.json` before each signing.
3. Copy the signed `.xpi` to the phone.
4. Firefox for Android: Settings, About Firefox, tap the logo five times, then Settings, "Install add-on from file".
5. If that menu is missing in your version, use Firefox Beta or Nightly.
