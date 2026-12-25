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
  onProgress({ stage: "downloading", percent: 0 });

  // Fetch as a local blob first so <video> is same-origin (avoids CORS
  // canvas tainting) and seeking happens instantaneously from memory.
  const res = await fetch(mp4Url, { credentials: "omit" });
  if (!res.ok) {
    throw new Error(`Failed to fetch video (${res.status})`);
  }
  const videoBlob = await res.blob();
  const objectUrl = URL.createObjectURL(videoBlob);

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";

  try {
    video.src = objectUrl;

    await new Promise((resolve, reject) => {
      function cleanup() {
        video.removeEventListener("loadeddata", onLoaded);
        video.removeEventListener("error", onError);
      }
      function onLoaded() {
        cleanup();
        resolve();
      }
      function onError() {
        cleanup();
        reject(new Error("Failed to load video for GIF conversion"));
      }
      video.addEventListener("loadeddata", onLoaded);
      video.addEventListener("error", onError);
    });

    const rawDuration = Number.isFinite(video.duration) && video.duration > 0
      ? video.duration
      : maxDurationSec;
    const duration = Math.min(rawDuration, maxDurationSec);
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

    let lastPercent = -1;
    for (let i = 0; i < frameCount; i++) {
      const t = Math.min((i / frameCount) * duration, Math.max(0, rawDuration - 0.001));
      await seekTo(video, t);
      ctx.drawImage(video, 0, 0, width, height);
      const imgData = ctx.getImageData(0, 0, width, height);
      frames.push({ data: imgData.data, delayCs });
      const percent = Math.round(((i + 1) / frameCount) * 100);
      if (percent !== lastPercent) {
        lastPercent = percent;
        onProgress({ stage: "extracting", percent });
      }
    }

    onProgress({ stage: "encoding", percent: 100 });
    const gifBytes = encodeGif({ width, height, frames, loop: true });
    return new Blob([gifBytes], { type: "image/gif" });
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

function seekTo(video, time, timeoutMs = 10000) {
  // If already at the target timestamp and frame data is decoded (e.g. t = 0
  // right after loadeddata), setting currentTime may not fire "seeked".
  if (Math.abs(video.currentTime - time) < 0.001 && video.readyState >= 2) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Video seek timed out"));
    }, timeoutMs);

    function cleanup() {
      clearTimeout(timer);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    }
    function onSeeked() {
      cleanup();
      resolve();
    }
    function onError() {
      cleanup();
      reject(new Error("Video seek failed"));
    }
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);
    video.currentTime = time;
  });
}
