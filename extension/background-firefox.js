import { fetchTweetMedia, bestMp4Url } from "./lib/twitter-api.js";
import { convertMp4UrlToGif } from "./lib/video-to-gif.js";

// Firefox's MV3 background runs as a page with full DOM access (not a
// service worker), so GIF conversion can happen right here without an
// offscreen document.

function safeFilename(name) {
  return name.replace(/[\\/:*?"<>|]/g, "_").slice(0, 120);
}

browser.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type !== "DOWNLOAD_REQUEST") return;
  return handleDownload(msg);
});

async function handleDownload({ tweetId, format }) {
  try {
    const mediaItems = await fetchTweetMedia(tweetId);
    const media = mediaItems[0];
    const mp4Url = bestMp4Url(media);
    const baseName = `twitter_${tweetId}`;

    if (format === "mp4") {
      await browser.downloads.download({
        url: mp4Url,
        filename: `${safeFilename(baseName)}.mp4`,
        saveAs: false,
      });
      return { ok: true };
    }

    if (format === "gif") {
      const blob = await convertMp4UrlToGif(mp4Url);
      const url = URL.createObjectURL(blob);
      const downloadId = await browser.downloads.download({
        url,
        filename: `${safeFilename(baseName)}.gif`,
        saveAs: false,
      });
      const listener = (delta) => {
        if (delta.id === downloadId && (delta.state?.current === "complete" || delta.error)) {
          browser.downloads.onChanged.removeListener(listener);
          URL.revokeObjectURL(url);
        }
      };
      browser.downloads.onChanged.addListener(listener);
      return { ok: true };
    }

    throw new Error(`Unknown format: ${format}`);
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
}
