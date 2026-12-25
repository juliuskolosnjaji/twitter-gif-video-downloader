import { convertMp4UrlToGif } from "./lib/video-to-gif.js";

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "REVOKE_BLOB_URL") {
    if (typeof msg.url === "string") {
      URL.revokeObjectURL(msg.url);
    }
    sendResponse({ ok: true });
    return false;
  }

  if (msg?.type !== "CONVERT_TO_GIF") return false;

  (async () => {
    try {
      const blob = await convertMp4UrlToGif(msg.mp4Url);
      const blobUrl = URL.createObjectURL(blob);
      sendResponse({ ok: true, blobUrl });
    } catch (err) {
      sendResponse({ ok: false, error: String(err.message || err) });
    }
  })();

  return true;
});
