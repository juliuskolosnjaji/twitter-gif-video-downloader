# Twitter/X Video & GIF Downloader

> **Just want to install it?** See [INSTALL.md](INSTALL.md) for the
> point-and-click instructions using the latest [release](../../releases/latest).

A Chrome/Firefox extension that adds a small ⬇ button to any tweet with a
video or GIF, letting you download it as either:

- **MP4** — the original file, downloaded directly (no re-encoding).
- **GIF** — the video is converted in-browser to a real animated `.gif`.
  (Twitter "GIFs" are actually silent looping MP4s under the hood, so this
  does the MP4→GIF conversion locally via canvas frame capture and a
  hand-written GIF encoder — no external services, nothing uploaded
  anywhere.)

## How it finds the video

Twitter/X doesn't expose a plain video URL in the page DOM. The extension
reads the tweet ID and calls Twitter's own public, unauthenticated
syndication endpoint (`cdn.syndication.twimg.com`) — the same one used to
render embedded tweets around the web — to get the real MP4 variant URLs.
No login or API key required. Only works for publicly viewable tweets (not
protected/locked accounts).

## Project layout

```
extension/            Source (load this folder directly for development)
  manifest.json        Chrome/Chromium manifest (MV3, offscreen doc for GIF conversion)
  manifest-firefox.json Firefox manifest (MV3, background page does conversion directly)
  background.js         Chrome background service worker
  background-firefox.js Firefox background script
  offscreen.html/js     Chrome-only offscreen document (DOM access for canvas)
  content.js/css        Injects the download button into tweets
  lib/twitter-api.js     Resolves tweet ID -> MP4 URLs via syndication API
  lib/gif-encoder.js     Self-contained GIF89a encoder (median-cut palette + LZW)
  lib/video-to-gif.js    Canvas-based frame extraction -> GIF
scripts/package.ps1   Builds dist/ .zip packages for both browsers
dist/                 Build output (git-ignored)
```

## Development install

**Chrome / Edge / any Chromium browser**
1. `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `extension/`.
2. Visit `x.com` or `twitter.com`, hover a tweet with video/GIF, click the ⬇ button.

**Firefox**
1. `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → select `extension/manifest-firefox.json`.
   (Firefox will use that file directly — no need to overwrite `manifest.json`.)
2. Visit `x.com` or `twitter.com` and test the same way.

Temporary Firefox add-ons unload on browser restart; that's expected for local testing.

## Building release packages

```powershell
powershell -ExecutionPolicy Bypass -File scripts\package.ps1
```

Produces `dist/twitter-video-gif-downloader-chrome-v<version>.zip` and
`dist/twitter-video-gif-downloader-firefox-v<version>.zip`, ready to upload
to the Chrome Web Store / Firefox Add-ons (AMO) developer dashboards, or to
attach to a GitHub release.

## Limitations

- GIF output is capped at 480px wide / 10fps / 12s by default (tunable in
  `lib/video-to-gif.js`) to keep conversion fast and file size reasonable.
- X's DOM/`data-testid` attributes change periodically; if the ⬇ button
  stops appearing, `content.js`'s selectors are the first thing to check.
- Nothing here bypasses login walls, protected accounts, or DRM — only
  publicly viewable tweets work.

## License

MIT — see [LICENSE](LICENSE).
