import { fetchTweetMedia, bestMp4Url } from "./lib/twitter-api.js";

let offscreenReady = null;

async function ensureOffscreen() {
  if (offscreenReady) return offscreenReady;
  offscreenReady = (async () => {
    const existing = await chrome.runtime.getContexts?.({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
    });
    if (existing && existing.length > 0) return;
    await chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["BLOBS"],
      justification: "Decode video frames on a canvas to build an animated GIF.",
    });
  })();
  return offscreenReady;
}

function safeFilename(name) {
  return name.replace(/[\\/:*?"<>|]/g, "_").slice(0, 120);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "DOWNLOAD_REQUEST") {
    handleDownload(msg, sender).then(sendResponse).catch((err) => {
      sendResponse({ ok: false, error: String(err.message || err) });
    });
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
    if (!resp?.ok) throw new Error(resp?.error || "GIF conversion failed");

    await chrome.downloads.download({
      url: resp.dataUrl,
      filename: `${safeFilename(baseName)}.gif`,
      saveAs: false,
    });
    return { ok: true };
  }

  throw new Error(`Unknown format: ${format}`);
}
