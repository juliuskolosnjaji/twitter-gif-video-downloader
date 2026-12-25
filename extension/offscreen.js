import { convertMp4UrlToGif } from "./lib/video-to-gif.js";

function formatProgress({ stage, percent }) {
  if (stage === "downloading") return "Fetching video…";
  if (stage === "encoding") return "Encoding GIF…";
  return `Converting to GIF… ${percent}%`;
}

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
      const options = {
        maxWidth: msg.gifOptions?.maxWidth,
        fps: msg.gifOptions?.fps,
        maxDurationSec: msg.gifOptions?.maxDurationSec,
        onProgress: (info) => {
          if (msg.requestId && msg.tabId != null) {
            chrome.runtime.sendMessage({
              type: "GIF_PROGRESS",
              requestId: msg.requestId,
              tabId: msg.tabId,
              text: formatProgress(info),
            }).catch(() => {});
          }
        },
      };
      const blob = await convertMp4UrlToGif(msg.mp4Url, options);
      const blobUrl = URL.createObjectURL(blob);
      sendResponse({ ok: true, blobUrl });
    } catch (err) {
      sendResponse({ ok: false, error: String(err.message || err) });
    }
  })();

  return true;
});
