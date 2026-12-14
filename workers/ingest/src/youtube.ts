/**
 * Recognizes YouTube recordings by their URL, whatever plugin found them, so
 * the host's caption lookup and transcription reach every body's videos.
 */

/** An 11-character YouTube video ID. */
const VIDEO_ID = /^[\w-]{11}$/u;

/**
 * The video ID of a link to one YouTube video.
 * @param href The link.
 * @returns The ID, or null for anything else (channels, playlists, other sites).
 */
export function youTubeVideoId(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(?:www|m)\./u, "");
  let id: string | null = null;
  if (host === "youtu.be") {
    id = url.pathname.slice(1);
  } else if (host === "youtube.com" && url.pathname === "/watch") {
    id = url.searchParams.get("v");
  } else if (host === "youtube.com") {
    const match = /^\/(?:live|embed|shorts)\/([^/]+)/u.exec(url.pathname);
    id = match?.[1] ?? null;
  }
  return id !== null && VIDEO_ID.test(id) ? id : null;
}

/**
 * Adds the host's `youtubeId` to a recording's extras JSON when its URL is a
 * YouTube video. The caption lookup and Whisper find recordings by it.
 * @param extras The artifact's extras JSON.
 * @param type The artifact's type.
 * @param url The recording's URL.
 * @returns The extras JSON, with `youtubeId` when it applies.
 */
export function withYouTubeId(
  extras: string,
  type: string,
  url: string,
): string {
  if (type !== "video" && type !== "audio") return extras;
  const id = youTubeVideoId(url);
  if (id === null) return extras;
  const parsed = JSON.parse(extras) as Record<string, unknown>;
  if (parsed.youtubeId === id) return extras;
  return JSON.stringify({ ...parsed, youtubeId: id });
}
