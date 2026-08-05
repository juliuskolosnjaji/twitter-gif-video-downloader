const RUNTIME = typeof browser !== "undefined" ? browser : chrome;
const PROCESSED_ATTR = "data-tvgd-processed";

function extractTweetId(article) {
  const timeLink = article.querySelector('a[href*="/status/"] time')?.closest("a");
  if (!timeLink) return null;
  const match = timeLink.getAttribute("href")?.match(/status\/(\d+)/);
  return match ? match[1] : null;
}

function hasVideoMedia(article) {
  return !!article.querySelector('[data-testid="videoPlayer"], video, [data-testid="videoComponent"]');
}

function createButton() {
  const wrap = document.createElement("div");
  wrap.className = "tvgd-button-wrap";
  wrap.innerHTML = `
    <button class="tvgd-main-btn" type="button" title="Download video/GIF">⬇</button>
    <div class="tvgd-menu">
      <button class="tvgd-option" data-format="mp4">Download MP4</button>
      <button class="tvgd-option" data-format="gif">Download GIF</button>
    </div>
  `;
  return wrap;
}

function showToast(container, text, isError) {
  const toast = document.createElement("div");
  toast.className = "tvgd-toast" + (isError ? " tvgd-toast-error" : "");
  toast.textContent = text;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), isError ? 5000 : 3000);
}

function attachButton(article) {
  if (article.getAttribute(PROCESSED_ATTR)) return;
  if (!hasVideoMedia(article)) return;

  const tweetId = extractTweetId(article);
  if (!tweetId) return;

  const mediaContainer = article.querySelector('[data-testid="videoPlayer"], video')?.closest(
    'div[aria-labelledby], div[data-testid="videoPlayer"]'
  ) || article.querySelector('[data-testid="videoPlayer"]')?.parentElement;

  const anchor = mediaContainer || article;
  if (getComputedStyle(anchor).position === "static") {
    anchor.style.position = "relative";
  }

  article.setAttribute(PROCESSED_ATTR, "1");

  const btn = createButton();
  anchor.appendChild(btn);

  const mainBtn = btn.querySelector(".tvgd-main-btn");
  const menu = btn.querySelector(".tvgd-menu");

  mainBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    menu.classList.toggle("tvgd-open");
  });

  btn.querySelectorAll(".tvgd-option").forEach((opt) => {
    opt.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      menu.classList.remove("tvgd-open");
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
      }
    });
  });

  document.addEventListener("click", () => menu.classList.remove("tvgd-open"));
}

function scan() {
  document.querySelectorAll('article[data-testid="tweet"]').forEach(attachButton);
}

const observer = new MutationObserver(() => scan());
observer.observe(document.body, { childList: true, subtree: true });
scan();
