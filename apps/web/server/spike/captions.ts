/**
 * Throwaway prototype for issue #35: can a Worker fetch existing captions for
 * a YouTube meeting video by legitimate routes? Removed once the findings are
 * written up in docs/research/captions-from-a-worker.md.
 */

const UA =
  "PublicMeetingsBot/1.0 (+https://github.com/htunnicliff/public-meetings-app)";

/** One transcript line with its start time in seconds. */
export interface Segment {
  start: number;
  text: string;
}

/** A caption or ASR file on an Internet Archive item. */
interface ArchiveFile {
  name: string;
  format?: string;
  size?: string;
  source?: string;
}

/**
 * Fetches JSON with the bot's user agent.
 * @param url The URL.
 * @returns The status and parsed body (null unless 200).
 */
async function getJson(
  url: string,
): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url, { headers: { "user-agent": UA } });
  return { status: res.status, body: res.ok ? await res.json() : null };
}

/**
 * Finds the Internet Archive item mirroring a YouTube video.
 * @param youtubeId The YouTube video ID.
 * @returns The item identifier, or null.
 */
export async function findArchiveItem(
  youtubeId: string,
): Promise<string | null> {
  const params = new URLSearchParams({
    q: `youtube-id:${youtubeId}`,
    "fl[]": "identifier",
    rows: "1",
    output: "json",
  });
  const { body } = await getJson(
    `https://archive.org/advancedsearch.php?${params}`,
  );
  const docs = (
    body as { response?: { docs?: { identifier: string }[] } } | null
  )?.response?.docs;
  return docs?.[0]?.identifier ?? null;
}

/**
 * Lists an item's caption files and its MP3.
 * @param identifier The Internet Archive item identifier.
 * @returns Caption (.vtt/.srt) files and the MP3 file name, if any.
 */
export async function listArchiveFiles(
  identifier: string,
): Promise<{ captions: ArchiveFile[]; mp3: string | null }> {
  const { body } = await getJson(
    `https://archive.org/metadata/${encodeURIComponent(identifier)}`,
  );
  const files = (body as { files?: ArchiveFile[] } | null)?.files ?? [];
  return {
    captions: files
      .filter((f) => /\.(vtt|srt)$/u.test(f.name))
      .map(({ name, format, size, source }) => ({
        name,
        format,
        size,
        source,
      })),
    mp3: files.find((f) => f.name.endsWith(".mp3"))?.name ?? null,
  };
}

/**
 * Parses a `HH:MM:SS.mmm` timestamp.
 * @param stamp The timestamp.
 * @returns Seconds.
 */
function seconds(stamp: string): number {
  const [h, m, s] = stamp.split(":");
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

/**
 * Parses WebVTT into transcript lines. YouTube's automatic captions roll: each
 * cue repeats the previous line and adds the next with inline word timings,
 * so for those only each cue's last line is kept, and repeats are dropped.
 * @param vtt The WebVTT text.
 * @returns Segments in order.
 */
export function parseVtt(vtt: string): Segment[] {
  const rolling = vtt.includes("<c>");
  const segments: Segment[] = [];
  for (const block of vtt.replaceAll("\r", "").split(/\n\n+/u)) {
    const lines = block.split("\n");
    const timing = lines.findIndex((l) => l.includes("-->"));
    if (timing < 0) continue;
    const body = lines
      .slice(timing + 1)
      .map((l) => l.replaceAll(/<[^>]+>/gu, "").trim())
      .filter(Boolean);
    const text = rolling ? (body.at(-1) ?? "") : body.join(" ");
    if (!text || (rolling && text === segments.at(-1)?.text)) continue;
    segments.push({ start: seconds(lines[timing]!.split(" ")[0]!), text });
  }
  return segments;
}

/**
 * Lists a public video's caption tracks with the YouTube Data API.
 * @param youtubeId The YouTube video ID.
 * @param key A YouTube Data API key.
 * @returns The status and tracks (kind, language, name).
 */
export async function listYoutubeTracks(
  youtubeId: string,
  key: string,
): Promise<{ status: number; tracks: unknown }> {
  const params = new URLSearchParams({
    part: "snippet",
    videoId: youtubeId,
    key,
  });
  const { status, body } = await getJson(
    `https://www.googleapis.com/youtube/v3/captions?${params}`,
  );
  const items =
    (body as { items?: { snippet: Record<string, unknown> }[] } | null)
      ?.items ?? [];
  return {
    status,
    tracks: items.map(({ snippet }) => ({
      kind: snippet.trackKind,
      language: snippet.language,
      name: snippet.name,
    })),
  };
}

/**
 * Checks that the item's MP3 serves byte ranges, which chunked Whisper needs.
 * @param identifier The Internet Archive item identifier.
 * @param mp3 The MP3 file name.
 * @returns The status and Content-Range of a 1 KB range request.
 */
export async function probeRange(
  identifier: string,
  mp3: string,
): Promise<{ status: number; range: string | null }> {
  const url = `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(mp3)}`;
  const res = await fetch(url, {
    headers: { "user-agent": UA, range: "bytes=0-1023" },
  });
  await res.arrayBuffer();
  return { status: res.status, range: res.headers.get("content-range") };
}
