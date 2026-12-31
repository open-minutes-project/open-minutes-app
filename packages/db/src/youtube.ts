/** Recognizing YouTube videos by their address, whoever linked them. */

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
