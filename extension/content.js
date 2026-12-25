const RUNTIME = typeof browser !== "undefined" ? browser : chrome;
const activeProgressHandlers = new Map();
let nextRequestSeq = 1;

RUNTIME.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "DOWNLOAD_PROGRESS" && msg.requestId) {
    const handler = activeProgressHandlers.get(msg.requestId);
    if (handler) handler(msg.text);
  }
});

function extractTweetInfoFromContainer(container) {
  if (!container) return null;
  const timeLink = container.querySelector('a[href*="/status/"] time')?.closest("a");
  const link = timeLink || container.querySelector('a[href*="/status/"]');
  const href = link?.getAttribute("href");
  if (!href) return null;
  const match = href.match(/^\/?([A-Za-z0-9_]{1,30})\/status\/(\d+)/);
  if (match) return { authorHandle: match[1], tweetId: match[2] };
  const idMatch = href.match(/\/status\/(\d+)/);
  return idMatch ? { authorHandle: null, tweetId: idMatch[1] } : null;
}

function extractTweetInfo(article, videoEl) {
  // If the video lives inside an embedded quote tweet, prefer that quote's status link.
  const quoteBox = videoEl?.closest('div[role="link"]');
  if (quoteBox && article.contains(quoteBox)) {
    const quoted = extractTweetInfoFromContainer(quoteBox);
    if (quoted) return quoted;
  }

  const direct = extractTweetInfoFromContainer(article);
  if (direct) return direct;

  // Fallback for focal tweets on status detail pages where <time> may not be wrapped in <a>.
  const pathMatch = window.location.pathname.match(/^\/([A-Za-z0-9_]{1,30})\/status\/(\d+)/);
  if (pathMatch) return { authorHandle: pathMatch[1], tweetId: pathMatch[2] };
  const idMatch = window.location.pathname.match(/\/status\/(\d+)/);
  return idMatch ? { authorHandle: null, tweetId: idMatch[1] } : null;
}

function getDirectMp4Url(videoEl) {
  const candidates = [
    videoEl.currentSrc,
    videoEl.getAttribute("src"),
    videoEl.querySelector("source")?.getAttribute("src"),
  ];
  for (const url of candidates) {
    if (typeof url === "string" && /^https:\/\/[^/]*twimg\.com\/.*\.mp4(\?|$)/i.test(url)) {
      return url;
    }
  }
  return null;
}

function findTweetContainer(videoEl) {
  const semantic = videoEl.closest('article, [role="article"]');
  if (semantic) return semantic;

  // Fallback: walk up to the nearest ancestor that contains a tweet status link.
  for (let el = videoEl.parentElement; el && el !== document.body; el = el.parentElement) {
    if (el.querySelector('a[href*="/status/"]')) return el;
  }
  return null;
}

function findAnchor(videoEl, tweetContainer) {
  const player = videoEl.closest('[data-testid="videoPlayer"], div[role="group"], div[aria-labelledby]');
  if (player && (!tweetContainer || tweetContainer.contains(player))) {
    return player;
  }
  return videoEl.parentElement || tweetContainer;
}

function createButton() {
  const wrap = document.createElement("div");
  wrap.className = "tvgd-button-wrap";
  wrap.innerHTML = `
    <button class="tvgd-main-btn" type="button" title="Download video/GIF">⬇</button>
    <div class="tvgd-menu">
      <button class="tvgd-option" type="button" data-format="mp4">Download MP4</button>
      <button class="tvgd-option" type="button" data-format="gif">Download GIF</button>
    </div>
  `;
  return wrap;
}

function showToast(container, text, { isError = false, persistent = false } = {}) {
  let toast = container.querySelector(".tvgd-toast");
  if (!toast) {
    toast = document.createElement("div");
    container.appendChild(toast);
  }
  if (toast._tvgdTimer) {
    clearTimeout(toast._tvgdTimer);
    toast._tvgdTimer = null;
  }
  toast.className = "tvgd-toast" + (isError ? " tvgd-toast-error" : "");
  toast.textContent = text;
  if (!persistent) {
    toast._tvgdTimer = setTimeout(() => toast.remove(), isError ? 5000 : 3000);
  }
}

function closeAllMenus(exceptMenu = null) {
  document.querySelectorAll(".tvgd-menu.tvgd-open").forEach((m) => {
    if (m !== exceptMenu) m.classList.remove("tvgd-open");
  });
}

function scanVideos() {
  const videos = Array.from(document.querySelectorAll("video"));
  if (videos.length === 0) return;

  const indexByTweetId = new Map();
  const seenAnchors = new Set();

  for (const videoEl of videos) {
    const tweetContainer = findTweetContainer(videoEl);
    const info = extractTweetInfo(tweetContainer || document.body, videoEl);
    if (!info) continue;
    const { tweetId, authorHandle } = info;

    const anchor = findAnchor(videoEl, tweetContainer);
    if (!anchor || seenAnchors.has(anchor)) continue;
    seenAnchors.add(anchor);

    const mediaIndex = indexByTweetId.get(tweetId) || 0;
    indexByTweetId.set(tweetId, mediaIndex + 1);

    if (anchor.querySelector(":scope > .tvgd-button-wrap")) continue;

    if (getComputedStyle(anchor).position === "static") {
      anchor.style.position = "relative";
    }

    const btn = createButton();
    anchor.appendChild(btn);

    const mainBtn = btn.querySelector(".tvgd-main-btn");
    const menu = btn.querySelector(".tvgd-menu");
    const options = btn.querySelectorAll(".tvgd-option");
    let busy = false;

    mainBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (busy) return;
      closeAllMenus(menu);
      menu.classList.toggle("tvgd-open");
    });

    options.forEach((opt) => {
      opt.addEventListener("click", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (busy) return;
        menu.classList.remove("tvgd-open");

        busy = true;
        mainBtn.disabled = true;
        options.forEach((o) => { o.disabled = true; });

        const format = opt.getAttribute("data-format");
        const requestId = `tvgd_${Date.now()}_${nextRequestSeq++}`;
        const directMp4Url = getDirectMp4Url(videoEl);
        showToast(btn, format === "gif" ? "Preparing GIF…" : "Downloading…", { persistent: true });

        activeProgressHandlers.set(requestId, (text) => {
          showToast(btn, text, { persistent: true });
        });

        try {
          const resp = await RUNTIME.runtime.sendMessage({
            type: "DOWNLOAD_REQUEST",
            tweetId,
            authorHandle,
            directMp4Url,
            format,
            mediaIndex,
            requestId,
          });
          if (!resp?.ok) throw new Error(resp?.error || "Download failed");
          showToast(btn, "Done!");
        } catch (err) {
          showToast(btn, `Error: ${err.message || err}`, { isError: true });
        } finally {
          activeProgressHandlers.delete(requestId);
          busy = false;
          mainBtn.disabled = false;
          options.forEach((o) => { o.disabled = false; });
        }
      });
    });
  }
}

document.addEventListener("click", () => closeAllMenus());

let scanScheduled = false;
function scheduleScan() {
  if (scanScheduled) return;
  scanScheduled = true;
  requestAnimationFrame(() => {
    scanScheduled = false;
    scanVideos();
  });
}

const observer = new MutationObserver(scheduleScan);
observer.observe(document.body, { childList: true, subtree: true });
scheduleScan();
