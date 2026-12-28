/**
 * Talks to YouTube's embedded player through messages to its frame, so the
 * page never loads a script from Google.
 */

/** Where the player is embedded from: YouTube's privacy-enhanced mode. */
export const youtubeOrigin = "https://www.youtube-nocookie.com";

/**
 * The embedded player's address. It starts playing once loaded, so load it
 * only when the visitor asks to play.
 * @param youtubeId The video ID.
 * @param start Seconds to start from.
 * @param origin This page's origin, which the player answers to.
 * @returns The address.
 */
export function youtubeEmbedUrl(
  youtubeId: string,
  start: number,
  origin: string,
): string {
  const params = new URLSearchParams({
    autoplay: "1",
    enablejsapi: "1",
    origin,
    playsinline: "1",
    start: String(Math.floor(start)),
  });
  return `${youtubeOrigin}/embed/${encodeURIComponent(youtubeId)}?${params}`;
}

/** Asks the player to start sending its events to this page. */
export const youtubeListen = JSON.stringify({ event: "listening", id: 1 });

/**
 * A command for the player.
 * @param func The player method, such as `seekTo`.
 * @param args Its arguments.
 * @returns The message to post.
 */
export function youtubeCommand(func: string, args: unknown[] = []): string {
  return JSON.stringify({ event: "command", func, args });
}

/**
 * Reads what a message from the player says.
 * @param data The message's data.
 * @returns "ready" once it takes commands, "error" when the video can't play,
 *   or null for anything else.
 */
export function readYoutubeEvent(data: unknown): "ready" | "error" | null {
  if (typeof data !== "string") return null;
  try {
    const message = JSON.parse(data) as { event?: unknown } | null;
    if (message?.event === "onReady") return "ready";
    if (message?.event === "onError") return "error";
  } catch {
    // Not one of the player's messages.
  }
  return null;
}
