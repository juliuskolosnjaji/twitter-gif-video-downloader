// Resolves a tweet ID to its real media URLs (MP4 variants) using Twitter's
// public, unauthenticated syndication endpoint (the same one used to render
// tweet embeds around the web). No login/cookies required.

function computeToken(tweetId) {
  // Same derivation Twitter's own embed widget uses to compute the
  // "token" query param from the numeric tweet id.
  const n = Number(tweetId) / 1e15;
  return (n * Math.PI).toString(36).replace(/(0+|\.)/g, "");
}

function pickMediaList(data) {
  const list = [];
  if (Array.isArray(data?.mediaDetails)) list.push(...data.mediaDetails);
  if (data?.video) list.push(data.video);
  if (data?.mediaDetails === undefined && data?.photos) {
    // photo-only tweet, nothing video/gif to grab
  }
  return list;
}

export async function fetchTweetMedia(tweetId) {
  const token = computeToken(tweetId);
  const url = `https://cdn.syndication.twimg.com/tweet-result?id=${tweetId}&token=${token}`;
  const res = await fetch(url, { credentials: "omit" });
  if (!res.ok) {
    throw new Error(`Twitter syndication API returned ${res.status}`);
  }
  const data = await res.json();
  const mediaList = pickMediaList(data);

  const items = [];
  for (const media of mediaList) {
    const type = media.type || media.video_info?.type;
    if (type !== "video" && type !== "animated_gif" && !media.video_info) continue;

    const variants = (media.video_info?.variants || [])
      .filter((v) => v.content_type === "video/mp4" && v.url)
      .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

    if (!variants.length) continue;

    items.push({
      isGif: type === "animated_gif",
      width: media.original_info?.width || media.video_info?.aspect_ratio?.[0] || null,
      height: media.original_info?.height || media.video_info?.aspect_ratio?.[1] || null,
      variants: variants.map((v) => ({ url: v.url, bitrate: v.bitrate || 0 })),
    });
  }

  if (!items.length) {
    throw new Error("No video/GIF media found on this tweet.");
  }
  return items;
}

export function bestMp4Url(mediaItem) {
  return mediaItem.variants[0].url;
}
