/**
 * Which of a meeting's recordings can play in its page, worked out from each
 * record's address (ADR 0020). The rest stay links to their publisher.
 */

/** A recording the page can play. */
export type PlayableRecording = {
  artifactId: string;
  /** Who it plays from, such as "YouTube". */
  host: string;
  /** Its page at the publisher. */
  href: string;
  /** Where this meeting starts in it, in seconds. */
  start: number;
} & (
  | { kind: "youtube"; youtubeId: string }
  | { kind: "video" | "audio"; src: string }
);

/** What {@link playableRecordings} reads of an artifact. */
interface RecordingArtifact {
  id: string;
  type: string;
  versions: { sourceUrl: string; link: { status: string } | null }[];
}

const youtubeIdPattern = /^[\w-]{11}$/u;
const audioFile = /\.(?:mp3|m4a|wav|ogg)$/iu;
const videoFile = /\.(?:mp4|m4v|webm)$/iu;

/**
 * Reads an offset such as `7309s`, `7309` or `2h1m49s`.
 * @param value The `t` or `start` parameter.
 * @returns Seconds, or 0 when there is none.
 */
function parseOffset(value: string | null): number {
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/u.exec(value ?? "");
  if (!m) return 0;
  const [, h = "0", min = "0", s = "0"] = m;
  return Number(h) * 3600 + Number(min) * 60 + Number(s);
}

/**
 * The video ID in a YouTube address.
 * @param url The address.
 * @returns The ID, or null when it isn't one video's address.
 */
function youtubeVideoId(url: URL): string | null {
  const host = url.hostname.replace(/^(?:www|m)\./u, "");
  let id: string | null | undefined = null;
  if (host === "youtu.be") {
    id = url.pathname.slice(1);
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id =
      url.pathname === "/watch"
        ? url.searchParams.get("v")
        : /^\/(?:live|embed)\/([^/]+)\/?$/u.exec(url.pathname)?.[1];
  }
  return id && youtubeIdPattern.test(id) ? id : null;
}

/**
 * How one recording plays, from its address.
 * @param artifactId The recording's artifact ID.
 * @param sourceUrl Its address at the publisher.
 * @returns The recording, or null when it can only be linked.
 */
export function playableRecording(
  artifactId: string,
  sourceUrl: string,
): PlayableRecording | null {
  if (!URL.canParse(sourceUrl)) return null;
  const url = new URL(sourceUrl);
  const common = { artifactId, href: sourceUrl };
  const youtubeId = youtubeVideoId(url);
  if (youtubeId) {
    const start = parseOffset(
      url.searchParams.get("t") ?? url.searchParams.get("start"),
    );
    return { ...common, kind: "youtube", host: "YouTube", start, youtubeId };
  }
  // A page on HTTPS can't play media from plain HTTP.
  if (url.protocol !== "https:") return null;
  if (url.hostname.endsWith(".swagit.com")) {
    // `/events/` pages are live streams without a posted video.
    const id = /^\/videos\/(\d+)\/?$/u.exec(url.pathname)?.[1];
    if (!id) return null;
    const src = `${url.origin}/videos/${id}/download`;
    return { ...common, kind: "video", host: "Swagit", start: 0, src };
  }
  const kind = audioFile.test(url.pathname)
    ? "audio"
    : videoFile.test(url.pathname)
      ? "video"
      : null;
  if (!kind) return null;
  const host = url.hostname.replace(/^www\./u, "");
  return { ...common, kind, host, start: 0, src: sourceUrl };
}

/**
 * A meeting's recordings that can play in its page, leaving out any whose
 * link was found broken.
 * @param artifacts The meeting's artifacts, in order.
 * @returns The recordings, in artifact order.
 */
export function playableRecordings(
  artifacts: readonly RecordingArtifact[],
): PlayableRecording[] {
  return artifacts.flatMap((a) => {
    const current = a.versions[0];
    if ((a.type !== "video" && a.type !== "audio") || !current) return [];
    if (current.link?.status === "broken") return [];
    return playableRecording(a.id, current.sourceUrl) ?? [];
  });
}

/**
 * The recording a transcript was made from.
 * @param recordings The meeting's playable recordings.
 * @param youtubeId The YouTube video the transcript is of, if known.
 * @returns The recording, or undefined when none is known to match.
 */
export function transcriptRecording(
  recordings: readonly PlayableRecording[],
  youtubeId: string | null | undefined,
): PlayableRecording | undefined {
  if (!youtubeId) return undefined;
  return recordings.find(
    (r) => r.kind === "youtube" && r.youtubeId === youtubeId,
  );
}
