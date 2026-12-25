const RUNTIME = typeof browser !== "undefined" ? browser : chrome;

function extractTweetIdFromContainer(container) {
  if (!container) return null;
  const timeLink = container.querySelector('a[href*="/status/"] time')?.closest("a");
  const link = timeLink || container.querySelector('a[href*="/status/"]');
  const match = link?.getAttribute("href")?.match(/\/status\/(\d+)/);
  return match ? match[1] : null;
}

function extractTweetId(article, videoEl) {
  // If the video lives inside an embedded quote tweet, prefer that quote's status link.
  const quoteBox = videoEl?.closest('div[role="link"]');
  if (quoteBox && article.contains(quoteBox)) {
    const quotedId = extractTweetIdFromContainer(quoteBox);
    if (quotedId) return quotedId;
  }

  const directId = extractTweetIdFromContainer(article);
  if (directId) return directId;

  // Fallback for focal tweets on status detail pages where <time> may not be wrapped in <a>.
  const urlMatch = window.location.pathname.match(/\/status\/(\d+)/);
  return urlMatch ? urlMatch[1] : null;
}

function findVideoElement(article) {
  return article.querySelector('[data-testid="videoPlayer"], video, [data-testid="videoComponent"]');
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

function showToast(container, text, isError) {
  container.querySelectorAll(".tvgd-toast").forEach((el) => el.remove());
  const toast = document.createElement("div");
  toast.className = "tvgd-toast" + (isError ? " tvgd-toast-error" : "");
  toast.textContent = text;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), isError ? 5000 : 3000);
}

function closeAllMenus(exceptMenu = null) {
  document.querySelectorAll(".tvgd-menu.tvgd-open").forEach((m) => {
    if (m !== exceptMenu) m.classList.remove("tvgd-open");
  });
}

function attachButton(article) {
  const videoEl = findVideoElement(article);
  if (!videoEl) return;

  const mediaContainer = videoEl.closest(
    'div[aria-labelledby], div[data-testid="videoPlayer"]'
  ) || article.querySelector('[data-testid="videoPlayer"]')?.parentElement;

  const anchor = mediaContainer || article;
  if (anchor.querySelector(".tvgd-button-wrap")) return;

  const tweetId = extractTweetId(article, videoEl);
  if (!tweetId) return;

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
      showToast(btn, format === "gif" ? "Converting to GIF…" : "Downloading…");
      try {
        const resp = await RUNTIME.runtime.sendMessage({
          type: "DOWNLOAD_REQUEST",
          tweetId,
          format,
        });
        if (!resp?.ok) throw new Error(resp?.error || "Download failed");
        showToast(btn, "Done!");
      } catch (err) {
        showToast(btn, `Error: ${err.message || err}`, true);
      } finally {
        busy = false;
        mainBtn.disabled = false;
        options.forEach((o) => { o.disabled = false; });
      }
    });
  });
}

document.addEventListener("click", () => closeAllMenus());

let scanScheduled = false;
function scheduleScan() {
  if (scanScheduled) return;
  scanScheduled = true;
  requestAnimationFrame(() => {
    scanScheduled = false;
    document.querySelectorAll('article[data-testid="tweet"]').forEach(attachButton);
  });
}

const observer = new MutationObserver(scheduleScan);
observer.observe(document.body, { childList: true, subtree: true });
scheduleScan();
