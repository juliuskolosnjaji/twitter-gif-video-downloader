import { fetchTweetMedia, bestMp4Url } from "./lib/twitter-api.js";
import { convertMp4UrlToGif } from "./lib/video-to-gif.js";
import { getSettings } from "./lib/settings.js";

// Firefox's MV3 background runs as a page with full DOM access (not a
// service worker), so GIF conversion can happen right here without an
// offscreen document.

const pendingBlobUrls = new Map();

browser.downloads.onChanged.addListener((delta) => {
  const url = pendingBlobUrls.get(delta.id);
  if (!url) return;
  if (delta.state?.current === "complete" || delta.state?.current === "interrupted" || delta.error) {
    pendingBlobUrls.delete(delta.id);
    URL.revokeObjectURL(url);
  }
});

function safeFilename(name) {
  return name.replace(/[\\/:*?"<>|]/g, "_").slice(0, 120);
}

function buildBaseName(tweetId, authorHandle, mediaIndex, totalItems) {
  const prefix = authorHandle ? `twitter_${authorHandle}_${tweetId}` : `twitter_${tweetId}`;
  return totalItems > 1 ? `${prefix}_${mediaIndex + 1}` : prefix;
}

function formatProgress({ stage, percent }) {
  if (stage === "downloading") return "Fetching video…";
  if (stage === "encoding") return "Encoding GIF…";
  return `Converting to GIF… ${percent}%`;
}

browser.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== "DOWNLOAD_REQUEST") return;
  return handleDownload(msg, sender);
});

async function handleDownload({ tweetId, format, mediaIndex = 0, requestId }, sender) {
  try {
    const [mediaItems, settings] = await Promise.all([
      fetchTweetMedia(tweetId),
      getSettings(),
    ]);
    const safeIndex = Math.max(0, Math.min(Number(mediaIndex) || 0, mediaItems.length - 1));
    const media = mediaItems[safeIndex];
    const mp4Url = bestMp4Url(media);
    const baseName = buildBaseName(tweetId, media.authorHandle, safeIndex, mediaItems.length);

    if (format === "mp4") {
      await browser.downloads.download({
        url: mp4Url,
        filename: `${safeFilename(baseName)}.mp4`,
        saveAs: settings.saveAs,
      });
      return { ok: true };
    }

    if (format === "gif") {
      const tabId = sender?.tab?.id ?? null;
      const blob = await convertMp4UrlToGif(mp4Url, {
        maxWidth: settings.gifMaxWidth,
        fps: settings.gifFps,
        maxDurationSec: settings.gifMaxDurationSec,
        onProgress: (info) => {
          if (requestId && tabId != null) {
            browser.tabs.sendMessage(tabId, {
              type: "DOWNLOAD_PROGRESS",
              requestId,
              text: formatProgress(info),
            }).catch(() => {});
          }
        },
      });
      const url = URL.createObjectURL(blob);
      let downloadId;
      try {
        downloadId = await browser.downloads.download({
          url,
          filename: `${safeFilename(baseName)}.gif`,
          saveAs: settings.saveAs,
        });
      } catch (err) {
        URL.revokeObjectURL(url);
        throw err;
      }

      pendingBlobUrls.set(downloadId, url);
      const [item] = await browser.downloads.search({ id: downloadId });
      if (item && (item.state === "complete" || item.state === "interrupted")) {
        pendingBlobUrls.delete(downloadId);
        URL.revokeObjectURL(url);
      }
      return { ok: true };
    }

    throw new Error(`Unknown format: ${format}`);
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
}
