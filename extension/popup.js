import { getSettings, saveSettings } from "./lib/settings.js";

const gifMaxWidthEl = document.getElementById("gifMaxWidth");
const gifFpsEl = document.getElementById("gifFps");
const gifMaxDurationEl = document.getElementById("gifMaxDurationSec");
const saveAsEl = document.getElementById("saveAs");
const statusEl = document.getElementById("status");

let statusTimer = null;

function flashSaved() {
  statusEl.textContent = "Saved";
  if (statusTimer) clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    statusEl.textContent = "";
  }, 1500);
}

async function init() {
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
    flashSaved();
  };

  gifMaxWidthEl.addEventListener("change", onChange);
  gifFpsEl.addEventListener("change", onChange);
  gifMaxDurationEl.addEventListener("change", onChange);
  saveAsEl.addEventListener("change", onChange);
}

init();
