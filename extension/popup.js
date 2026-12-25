import { getSettings, saveSettings } from "./lib/settings.js";

const RUNTIME = typeof browser !== "undefined" ? browser : chrome;
const REQUIRED_ORIGINS = [
  "https://twitter.com/*",
  "https://x.com/*",
  "https://*.twimg.com/*",
  "https://cdn.syndication.twimg.com/*",
  "https://api.fxtwitter.com/*",
];

const gifMaxWidthEl = document.getElementById("gifMaxWidth");
const gifFpsEl = document.getElementById("gifFps");
const gifMaxDurationEl = document.getElementById("gifMaxDurationSec");
const saveAsEl = document.getElementById("saveAs");
const statusEl = document.getElementById("status");
const permBanner = document.getElementById("permBanner");
const grantPermBtn = document.getElementById("grantPermBtn");

let statusTimer = null;

function flashStatus(msg) {
  statusEl.textContent = msg;
  if (statusTimer) clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    statusEl.textContent = "";
  }, 2000);
}

async function checkPermissions() {
  if (!RUNTIME?.permissions?.contains) return;
  try {
    const hasAll = await RUNTIME.permissions.contains({ origins: REQUIRED_ORIGINS });
    permBanner.classList.toggle("visible", !hasAll);
  } catch {
    // Ignore if browser doesn't expose host permission checks
  }
}

async function init() {
  await checkPermissions();

  grantPermBtn?.addEventListener("click", async () => {
    try {
      const granted = await RUNTIME.permissions.request({ origins: REQUIRED_ORIGINS });
      if (granted) {
        permBanner.classList.remove("visible");
        flashStatus("Permissions granted — reload X tab");
      }
    } catch {
      flashStatus("Open Add-ons → Permissions to enable");
    }
  });

  const settings = await getSettings();
  gifMaxWidthEl.value = String(settings.gifMaxWidth);
  gifFpsEl.value = String(settings.gifFps);
  gifMaxDurationEl.value = String(settings.gifMaxDurationSec);
  saveAsEl.checked = settings.saveAs;

  const onChange = async () => {
    await saveSettings({
      gifMaxWidth: Number(gifMaxWidthEl.value),
      gifFps: Number(gifFpsEl.value),
      gifMaxDurationSec: Number(gifMaxDurationEl.value),
      saveAs: saveAsEl.checked,
    });
    flashStatus("Saved");
  };

  gifMaxWidthEl.addEventListener("change", onChange);
  gifFpsEl.addEventListener("change", onChange);
  gifMaxDurationEl.addEventListener("change", onChange);
  saveAsEl.addEventListener("change", onChange);
}

init();
