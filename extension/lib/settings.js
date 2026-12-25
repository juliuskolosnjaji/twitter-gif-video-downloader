export const DEFAULT_SETTINGS = Object.freeze({
  gifMaxWidth: 480,
  gifFps: 10,
  gifMaxDurationSec: 12,
  saveAs: false,
});

const STORAGE_KEY = "tvgdSettings";

function getStorageArea() {
  const api = typeof browser !== "undefined" ? browser : chrome;
  return api?.storage?.local || null;
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function normalizeSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    gifMaxWidth: clampInt(src.gifMaxWidth, 160, 1280, DEFAULT_SETTINGS.gifMaxWidth),
    gifFps: clampInt(src.gifFps, 4, 24, DEFAULT_SETTINGS.gifFps),
    gifMaxDurationSec: clampInt(src.gifMaxDurationSec, 2, 60, DEFAULT_SETTINGS.gifMaxDurationSec),
    saveAs: typeof src.saveAs === "boolean" ? src.saveAs : DEFAULT_SETTINGS.saveAs,
  };
}

export async function getSettings() {
  const storage = getStorageArea();
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const res = await storage.get(STORAGE_KEY);
    return normalizeSettings(res?.[STORAGE_KEY]);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(partial) {
  const current = await getSettings();
  const next = normalizeSettings({ ...current, ...partial });
  const storage = getStorageArea();
  if (storage) {
    await storage.set({ [STORAGE_KEY]: next });
  }
  return next;
}
