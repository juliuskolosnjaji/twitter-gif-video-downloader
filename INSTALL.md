# Installing Twitter/X Video & GIF Downloader

This extension isn't published on the Chrome Web Store or Firefox Add-ons
(AMO), so it's installed manually from the release zip. That's normal for a
personal/open-source extension — it just means a couple of extra clicks.

Grab the latest files from the [Releases page](../../releases/latest):
- `twitter-video-gif-downloader-chrome-vX.Y.Z.zip`
- `twitter-video-gif-downloader-firefox-vX.Y.Z-signed.xpi` (Firefox, permanent install)
- `twitter-video-gif-downloader-firefox-vX.Y.Z.zip` (Firefox, unsigned dev build)

## Chrome / Edge / Brave / any Chromium browser

Chrome's "Load unpacked" (developer mode) always reads the extension live
from a folder on disk — there's no way around keeping that folder, short of
publishing to the Chrome Web Store (which needs a paid developer account).
So: unzip it to a permanent location, not a temp/Downloads folder you'll
clean out later.

1. Download `twitter-video-gif-downloader-chrome-vX.Y.Z.zip`.
2. Unzip it somewhere permanent — e.g. `C:\Users\<you>\Apps\twitter-video-gif-downloader`
   (avoid `Downloads` or any folder you periodically empty).
3. Go to `chrome://extensions` (Edge: `edge://extensions`).
4. Turn on **Developer mode** (top-right toggle).
5. Click **Load unpacked** and select the unzipped folder.
6. The extension icon appears in your toolbar and the ⬇ button will show up
   on tweets with video/GIF on `x.com` / `twitter.com`.

To update later: download the new zip, unzip it **over the same folder**
(replacing the old files), then click the refresh icon on the extension's
card at `chrome://extensions`. Only delete the folder if you're
uninstalling for good — deleting it while the extension is still loaded
will break it.

## Firefox

The `.xpi` file attached to the release is **signed by Mozilla for
self-distribution**. Unlike Chrome, Firefox actually installs this
permanently — once installed, you can delete the downloaded file and the
extension keeps working after restarts, same as any Firefox add-on.

1. Download `twitter-video-gif-downloader-firefox-vX.Y.Z-signed.xpi` from the
   release.
2. Open Firefox, go to `about:addons`, click the gear icon → **Install
   Add-on From File…**, and select the downloaded `.xpi`.
   (Or just drag the `.xpi` file into a Firefox window.)
3. Confirm the install prompt.
4. Visit `x.com` / `twitter.com` and test the ⬇ button.

If you'd rather test an unsigned/dev build instead of the signed release
(e.g. after editing the source), use the `.zip` build as a **temporary
add-on** via `about:debugging#/runtime/this-firefox` → **Load Temporary
Add-on…** → select the `manifest.json` inside it. Temporary add-ons unload
on Firefox restart, which is why the signed `.xpi` is the recommended path
for normal use.

## Using it

Hover over any tweet containing a video or GIF — a small circular **⬇**
button appears in the top-right corner of the media. Click it, then choose:
- **Download MP4** — saves the original video file as-is.
- **Download GIF** — converts it to a real animated `.gif` locally in your
  browser (can take a few seconds for longer clips) and saves it.

Downloaded files land in your browser's normal Downloads folder.

## Troubleshooting

- **No ⬇ button appears**: reload the X/Twitter tab. If it still doesn't
  show, X may have changed their page markup — open an issue.
- **Download fails with an error toast**: open the browser console
  (see the main [README](README.md#development-install) for where to find
  background-script logs) and check the error message; it's usually the
  syndication API returning nothing for a protected/deleted tweet.
