// Resolves a tweet ID to its real media URLs (MP4 variants) using Twitter's
// public, unauthenticated syndication endpoint (the same one used to render
// tweet embeds around the web). No login/cookies required.

function computeToken(tweetId) {
  // Same derivation Twitter's own embed widget uses to compute the
  // "token" query param from the numeric tweet id.
  const n = Number(tweetId) / 1e15;
  return (n * Math.PI).toString(36).replace(/(0+|\.)/g, "");
}

function extractItemsFromTweet(data) {
  if (!data || typeof data !== "object") return [];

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
        width: data.video.aspectRatio?.[0] || null,
        height: data.video.aspectRatio?.[1] || null,
        variants,
      });
    }
  }

  return items;
}

export async function fetchTweetMedia(tweetId) {
  if (!/^\d+$/.test(String(tweetId))) {
    throw new Error("Invalid tweet ID.");
  }

  const token = computeToken(tweetId);
  const url = `https://cdn.syndication.twimg.com/tweet-result?id=${tweetId}&token=${token}`;
  const res = await fetch(url, { credentials: "omit" });
  if (!res.ok) {
    throw new Error(`Twitter syndication API returned ${res.status}`);
  }
  const data = await res.json();

  let items = extractItemsFromTweet(data);
  if (!items.length && data?.quoted_tweet) {
    items = extractItemsFromTweet(data.quoted_tweet);
  }

  if (!items.length) {
    throw new Error("No video/GIF media found on this tweet.");
  }
  return items;
}

export function bestMp4Url(mediaItem) {
  if (!mediaItem?.variants?.length) {
    throw new Error("No MP4 variant available for this media item.");
  }
  return mediaItem.variants[0].url;
}
