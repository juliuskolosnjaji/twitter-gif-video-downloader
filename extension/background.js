import { fetchTweetMedia, bestMp4Url } from "./lib/twitter-api.js";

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

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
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

async function handleDownload({ tweetId, format }, sender) {
  const mediaItems = await fetchTweetMedia(tweetId);
  const media = mediaItems[0];
  const mp4Url = bestMp4Url(media);
  const baseName = `twitter_${tweetId}`;

  if (format === "mp4") {
    await chrome.downloads.download({
      url: mp4Url,
      filename: `${safeFilename(baseName)}.mp4`,
      saveAs: false,
    });
    return { ok: true };
  }

  if (format === "gif") {
    await ensureOffscreen();
    const resp = await chrome.runtime.sendMessage({
      type: "CONVERT_TO_GIF",
      mp4Url,
    });
    if (!resp?.ok || !resp.blobUrl) {
      throw new Error(resp?.error || "GIF conversion failed");
    }

    let downloadId;
    try {
      downloadId = await chrome.downloads.download({
        url: resp.blobUrl,
        filename: `${safeFilename(baseName)}.gif`,
        saveAs: false,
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
