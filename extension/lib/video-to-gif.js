import { encodeGif } from "./gif-encoder.js";

// Downloads an MP4 and converts it to an animated GIF using a hidden
// <video> + <canvas>. Must run in a context with DOM access (offscreen
// document on Chrome, or the background page itself on Firefox).
export async function convertMp4UrlToGif(mp4Url, {
  maxWidth = 480,
  fps = 10,
  maxDurationSec = 12,
  onProgress = () => {},
} = {}) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = "anonymous";
  video.src = mp4Url;
  video.preload = "auto";

  await new Promise((resolve, reject) => {
    video.addEventListener("loadedmetadata", resolve, { once: true });
    video.addEventListener("error", () => reject(new Error("Failed to load video for GIF conversion")), { once: true });
  });

  const duration = Math.min(video.duration || maxDurationSec, maxDurationSec);
  const scale = Math.min(1, maxWidth / (video.videoWidth || maxWidth));
  const width = Math.max(2, Math.round((video.videoWidth || maxWidth) * scale));
  const height = Math.max(2, Math.round((video.videoHeight || maxWidth) * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  const frameCount = Math.max(1, Math.round(duration * fps));
  const delayCs = Math.round(100 / fps);
  const frames = [];

  for (let i = 0; i < frameCount; i++) {
    const t = (i / frameCount) * duration;
    await seekTo(video, t);
    ctx.drawImage(video, 0, 0, width, height);
    const imgData = ctx.getImageData(0, 0, width, height);
    frames.push({ data: imgData.data, delayCs });
    onProgress((i + 1) / frameCount);
  }

  video.src = "";

  const gifBytes = encodeGif({ width, height, frames, loop: true });
  return new Blob([gifBytes], { type: "image/gif" });
}

function seekTo(video, time) {
  return new Promise((resolve, reject) => {
    function onSeeked() {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      resolve();
    }
    function onError() {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      reject(new Error("Video seek failed"));
    }
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);
    video.currentTime = time;
  });
}
