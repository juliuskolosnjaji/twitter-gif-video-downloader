# Installing Twitter/X Video & GIF Downloader

This extension isn't published on the Chrome Web Store or Firefox Add-ons
(AMO), so it's installed manually from the release zip. That's normal for a
personal/open-source extension — it just means a couple of extra clicks.

Grab the latest zips from the [Releases page](../../releases/latest):
- `twitter-video-gif-downloader-chrome-vX.Y.Z.zip`
- `twitter-video-gif-downloader-firefox-vX.Y.Z.zip`

## Chrome / Edge / Brave / any Chromium browser

1. Download `twitter-video-gif-downloader-chrome-vX.Y.Z.zip` and unzip it
   somewhere permanent (don't delete the folder afterwards — Chrome loads
   the extension from it every time it starts).
2. Go to `chrome://extensions` (Edge: `edge://extensions`).
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the unzipped folder.
5. The extension icon appears in your toolbar and the ⬇ button will show up
   on tweets with video/GIF on `x.com` / `twitter.com`.

To update later: download the new zip, unzip over the old folder, then click
the refresh icon on the extension's card at `chrome://extensions`.

## Firefox

Firefox only runs *signed* extensions permanently. This build isn't signed
(that requires submitting to Mozilla's AMO review), so it can be loaded as a
**temporary add-on** — fully functional, but it unloads when Firefox closes
and needs to be reloaded each session. This is the standard way to run
unsigned/local Firefox extensions.

1. Download `twitter-video-gif-downloader-firefox-vX.Y.Z.zip` and unzip it
   somewhere.
2. Go to `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…**.
4. Select the `manifest.json` file inside the unzipped folder.
5. Visit `x.com` / `twitter.com` and test the ⬇ button.

Since it unloads on restart, if you want it always available you'd need to
repeat step 2–4 after each Firefox restart, or self-host/sign it via AMO
(a separate, optional step not covered here).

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
