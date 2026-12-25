// Resolves a tweet ID to its real media URLs (MP4 variants) using Twitter's
// public, unauthenticated syndication endpoint (the same one used to render
// tweet embeds around the web). No login/cookies required.

function computeToken(tweetId) {
  // Same derivation Twitter's own embed widget uses to compute the
  // "token" query param from the numeric tweet id.
  const n = Number(tweetId) / 1e15;
  return (n * Math.PI).toString(36).replace(/(0+|\.)/g, "");
}

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url, maxRetries = 2) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, { credentials: "omit" });
      if (res.ok || !RETRYABLE_STATUSES.has(res.status) || attempt === maxRetries) {
        return res;
      }
    } catch (err) {
      lastError = err;
      if (attempt === maxRetries) throw err;
    }
    await delay(400 * (attempt + 1));
  }
  throw lastError || new Error("Network error contacting Twitter syndication API.");
}

function formatApiError(status) {
  if (status === 404) return "Tweet not found (deleted or from a protected account).";
  if (status === 429) return "Twitter rate-limited the request. Wait a moment and try again.";
  if (status === 401 || status === 403) return "This tweet is private or requires login.";
  return `Twitter syndication API returned ${status}.`;
}

function extractAuthorHandle(data) {
  const handle = data?.user?.screen_name;
  return typeof handle === "string" && /^[A-Za-z0-9_]{1,30}$/.test(handle) ? handle : null;
}

function extractItemsFromTweet(data) {
  if (!data || typeof data !== "object") return [];

  const authorHandle = extractAuthorHandle(data);
  const items = [];
  const seenUrls = new Set();

  if (Array.isArray(data.mediaDetails)) {
    for (const media of data.mediaDetails) {
      const type = media.type || media.video_info?.type;
      if (type !== "video" && type !== "animated_gif" && !media.video_info) continue;

      const variants = (media.video_info?.variants || [])
        .filter((v) => v.content_type === "video/mp4" && v.url)
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))
        .map((v) => ({ url: v.url, bitrate: v.bitrate || 0 }));

      if (!variants.length || seenUrls.has(variants[0].url)) continue;
      seenUrls.add(variants[0].url);

      items.push({
        isGif: type === "animated_gif",
        authorHandle,
        width: media.original_info?.width || media.video_info?.aspect_ratio?.[0] || null,
        height: media.original_info?.height || media.video_info?.aspect_ratio?.[1] || null,
        variants,
      });
    }
  }

  // Fallback for syndication's top-level `data.video` shape, where variants
  // use `{ type: "video/mp4", src: "..." }` instead of `video_info.variants`.
  if (data.video && Array.isArray(data.video.variants)) {
    const variants = data.video.variants
      .filter((v) => (v.type === "video/mp4" || v.content_type === "video/mp4") && (v.src || v.url))
      .map((v) => ({ url: v.src || v.url, bitrate: v.bitrate || 0 }))
      .sort((a, b) => b.bitrate - a.bitrate);

    if (variants.length && !seenUrls.has(variants[0].url)) {
      seenUrls.add(variants[0].url);
      items.push({
        isGif: data.video.contentType === "gif" || data.video.type === "animated_gif",
        authorHandle,
        width: data.video.aspectRatio?.[0] || null,
        height: data.video.aspectRatio?.[1] || null,
        variants,
      });
    }
  }

  return items;
}

function extractItemsFromFxTweet(tweet) {
  if (!tweet || typeof tweet !== "object") return [];
  const handle = tweet.author?.screen_name;
  const authorHandle = typeof handle === "string" && /^[A-Za-z0-9_]{1,30}$/.test(handle) ? handle : null;
  const rawVideos = Array.isArray(tweet.media?.videos)
    ? tweet.media.videos
    : (Array.isArray(tweet.media?.all)
        ? tweet.media.all.filter((m) => m.type === "video" || m.type === "gif")
        : []);

  const items = [];
  const seenUrls = new Set();

  for (const v of rawVideos) {
    const variants = [];
    if (Array.isArray(v.variants)) {
      for (const vr of v.variants) {
        if ((vr.content_type === "video/mp4" || !vr.content_type) && vr.url && vr.url.includes(".mp4")) {
          variants.push({ url: vr.url, bitrate: vr.bitrate || 0 });
        }
      }
    }
    if (v.url && !variants.some((vr) => vr.url === v.url)) {
      variants.push({ url: v.url, bitrate: 0 });
    }
    variants.sort((a, b) => b.bitrate - a.bitrate);

    if (!variants.length || seenUrls.has(variants[0].url)) continue;
    seenUrls.add(variants[0].url);

    items.push({
      isGif: v.type === "gif" || v.type === "animated_gif",
      authorHandle,
      width: v.width || null,
      height: v.height || null,
      variants,
    });
  }

  return items;
}

async function fetchFromFxTwitter(tweetId) {
  const url = `https://api.fxtwitter.com/status/${tweetId}`;
  const res = await fetchWithRetry(url);
  if (!res.ok) {
    throw new Error(formatApiError(res.status));
  }
  const data = await res.json();
  if (data?.code && data.code !== 200) {
    throw new Error(formatApiError(data.code));
  }
  const tweet = data?.tweet;
  let items = extractItemsFromFxTweet(tweet);
  if (!items.length && tweet?.quote) {
    items = extractItemsFromFxTweet(tweet.quote);
  }
  if (!items.length) {
    throw new Error("No video or GIF found on this tweet.");
  }
  return items;
}

async function fetchFromSyndication(tweetId) {
  const token = computeToken(tweetId);
  const url = `https://cdn.syndication.twimg.com/tweet-result?id=${tweetId}&token=${token}`;
  const res = await fetchWithRetry(url);
  if (!res.ok) {
    throw new Error(formatApiError(res.status));
  }
  const data = await res.json();

  if (data?.__typename === "TweetTombstone" || data?.tombstone) {
    throw new Error("This tweet is unavailable or from a protected account.");
  }

  let items = extractItemsFromTweet(data);
  if (!items.length && data?.quoted_tweet) {
    items = extractItemsFromTweet(data.quoted_tweet);
  }

  if (!items.length) {
    throw new Error("No video or GIF found on this tweet.");
  }
  return items;
}

export async function fetchTweetMedia(tweetId) {
  if (!/^\d+$/.test(String(tweetId))) {
    throw new Error("Invalid tweet ID.");
  }

  let fxError = null;
  try {
    return await fetchFromFxTwitter(tweetId);
  } catch (err) {
    fxError = err;
  }

  try {
    return await fetchFromSyndication(tweetId);
  } catch {
    throw fxError;
  }
}

export function bestMp4Url(mediaItem) {
  if (!mediaItem?.variants?.length) {
    throw new Error("No MP4 variant available for this media item.");
  }
  return mediaItem.variants[0].url;
}
