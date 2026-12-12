import {
  findArchiveItem,
  listArchiveFiles,
  listYoutubeTracks,
  parseVtt,
  probeRange,
} from "../../../spike/captions";

/**
 * Throwaway prototype for issue #35: fetches a video's captions from the
 * Internet Archive mirror (and lists YouTube's tracks when an API key is set),
 * reporting what a Worker can reach.
 * @param event The request; `youtubeId` is an 11-character YouTube video ID.
 * @returns A JSON report.
 */
export default defineEventHandler(async (event) => {
  const youtubeId = getRouterParam(event, "youtubeId") ?? "";
  if (!/^[\w-]{11}$/u.test(youtubeId)) {
    throw createError({
      statusCode: 400,
      statusMessage: "Not a YouTube video ID",
    });
  }
  const started = Date.now();
  const key = event.context.cloudflare?.env.YOUTUBE_API_KEY;
  const youtube = key
    ? await listYoutubeTracks(youtubeId, key)
    : "no YOUTUBE_API_KEY set";
  const item = await findArchiveItem(youtubeId);
  const files = item ? await listArchiveFiles(item) : null;
  const vttName = files?.captions.find((f) => f.name.endsWith(".en.vtt"))?.name;
  let transcript = null;
  if (item && vttName) {
    const res = await fetch(
      `https://archive.org/download/${encodeURIComponent(item)}/${encodeURIComponent(vttName)}`,
    );
    const vtt = await res.text();
    const segments = parseVtt(vtt);
    transcript = {
      status: res.status,
      bytes: vtt.length,
      segments: segments.length,
      sample: segments.slice(0, 5),
    };
  }
  const range = item && files?.mp3 ? await probeRange(item, files.mp3) : null;
  const colo = (event.context as { cf?: { colo?: string } }).cf?.colo;
  return {
    youtubeId,
    colo,
    youtube,
    item,
    files,
    transcript,
    range,
    ms: Date.now() - started,
  };
});
