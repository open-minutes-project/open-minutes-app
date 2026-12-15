/**
 * Whether a transcript's source URL is media that was transcribed rather than
 * a caption file.
 * @param value The source URL.
 * @returns True for an audio/video file or canonical YouTube watch URL.
 */
export function isTranscriptAudioSource(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const host = url.hostname.replace(/^(?:www|m)\./u, "");
  const youtubeVideo =
    host === "youtube.com" &&
    url.pathname === "/watch" &&
    Boolean(url.searchParams.get("v"));
  return youtubeVideo || /\.(?:mp3|m4a|mp4|wav|ogg)$/iu.test(url.pathname);
}
