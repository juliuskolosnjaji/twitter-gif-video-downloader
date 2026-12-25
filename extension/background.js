import { fetchTweetMedia, bestMp4Url } from "./lib/twitter-api.js";
import { getSettings } from "./lib/settings.js";

let creatingOffscreen = null;
const pendingBlobUrls = new Map();

async function ensureOffscreen() {
  const existing = await chrome.runtime.getContexts?.({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
  });
  if (existing && existing.length > 0) return;

  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  creatingOffscreen = chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: ["BLOBS"],
    justification: "Decode video frames on a canvas to build an animated GIF.",
  });

  try {
    await creatingOffscreen;
  } finally {
    creatingOffscreen = null;
  }
}

async function revokeOffscreenBlobUrl(url) {
  try {
    await chrome.runtime.sendMessage({ type: "REVOKE_BLOB_URL", url });
  } catch {
    // Offscreen document may already be closed, which automatically frees its blob URLs.
  }
}

chrome.downloads.onChanged.addListener((delta) => {
  const url = pendingBlobUrls.get(delta.id);
  if (!url) return;
  if (delta.state?.current === "complete" || delta.state?.current === "interrupted" || delta.error) {
    pendingBlobUrls.delete(delta.id);
    revokeOffscreenBlobUrl(url);
  }
});

function safeFilename(name) {
  return name.replace(/[\\/:*?"<>|]/g, "_").slice(0, 120);
}

function buildBaseName(tweetId, authorHandle, mediaIndex, totalItems) {
  const prefix = authorHandle ? `twitter_${authorHandle}_${tweetId}` : `twitter_${tweetId}`;
  return totalItems > 1 ? `${prefix}_${mediaIndex + 1}` : prefix;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "GIF_PROGRESS" && msg.tabId != null && msg.requestId) {
    chrome.tabs.sendMessage(msg.tabId, {
      type: "DOWNLOAD_PROGRESS",
      requestId: msg.requestId,
      text: msg.text,
    }).catch(() => {});
    return false;
  }

  if (msg?.type === "DOWNLOAD_REQUEST") {
    (async () => {
      try {
        const result = await handleDownload(msg, sender);
        sendResponse(result);
      } catch (err) {
        sendResponse({ ok: false, error: String(err.message || err) });
      }
    })();
    return true; // async response
  }
});

async function handleDownload({ tweetId, authorHandle, directMp4Url, format, mediaIndex = 0, requestId }, sender) {
  const settings = await getSettings();
  let mp4Url;
  let resolvedHandle = authorHandle || null;
  let totalItems = 1;
  let safeIndex = Math.max(0, Number(mediaIndex) || 0);

  if (typeof directMp4Url === "string" && /^https:\/\/[^/]*twimg\.com\//.test(directMp4Url)) {
    mp4Url = directMp4Url;
  } else {
    const mediaItems = await fetchTweetMedia(tweetId);
    totalItems = mediaItems.length;
    safeIndex = Math.max(0, Math.min(safeIndex, mediaItems.length - 1));
    const media = mediaItems[safeIndex];
    mp4Url = bestMp4Url(media);
    resolvedHandle = media.authorHandle || resolvedHandle;
  }

  const baseName = buildBaseName(tweetId, resolvedHandle, safeIndex, totalItems);

  if (format === "mp4") {
    await chrome.downloads.download({
      url: mp4Url,
      filename: `${safeFilename(baseName)}.mp4`,
      saveAs: settings.saveAs,
    });
    return { ok: true };
  }

  if (format === "gif") {
    await ensureOffscreen();
    const resp = await chrome.runtime.sendMessage({
      type: "CONVERT_TO_GIF",
      mp4Url,
      requestId,
      tabId: sender?.tab?.id ?? null,
      gifOptions: {
        maxWidth: settings.gifMaxWidth,
        fps: settings.gifFps,
        maxDurationSec: settings.gifMaxDurationSec,
      },
    });
    if (!resp?.ok || !resp.blobUrl) {
      throw new Error(resp?.error || "GIF conversion failed");
    }

    let downloadId;
    try {
      downloadId = await chrome.downloads.download({
        url: resp.blobUrl,
        filename: `${safeFilename(baseName)}.gif`,
        saveAs: settings.saveAs,
      });
    } catch (err) {
      await revokeOffscreenBlobUrl(resp.blobUrl);
      throw err;
    }

    pendingBlobUrls.set(downloadId, resp.blobUrl);
    const [item] = await chrome.downloads.search({ id: downloadId });
    if (item && (item.state === "complete" || item.state === "interrupted")) {
      pendingBlobUrls.delete(downloadId);
      await revokeOffscreenBlobUrl(resp.blobUrl);
    }
    return { ok: true };
  }

  throw new Error(`Unknown format: ${format}`);
}
