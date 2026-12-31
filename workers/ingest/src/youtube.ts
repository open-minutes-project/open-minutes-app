/**
 * Recognizes YouTube recordings by their URL, whatever plugin found them, so
 * the host's caption lookup and transcription reach every body's videos.
 */
import { youTubeVideoId } from "@pma/db";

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
