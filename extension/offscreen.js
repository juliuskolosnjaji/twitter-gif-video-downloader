import { convertMp4UrlToGif } from "./lib/video-to-gif.js";

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Failed to read GIF blob"));
    reader.readAsDataURL(blob);
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type !== "CONVERT_TO_GIF") return false;

  (async () => {
    try {
      const blob = await convertMp4UrlToGif(msg.mp4Url);
      const dataUrl = await blobToDataUrl(blob);
      sendResponse({ ok: true, dataUrl });
    } catch (err) {
      sendResponse({ ok: false, error: String(err.message || err) });
    }
  })();

  return true;
});
