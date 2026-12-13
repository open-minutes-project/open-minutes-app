/**
 * Zoom cloud recording share pages (#45). The page itself is a script-driven
 * player, but the JSON it reads is public: `share-info` turns the share link
 * into a play ID, and `play/info` gives the recording's transcript URL. No
 * cookies or browser are needed. Only the transcript is kept: the app
 * preserves no video (Hunter, 2026-12-13).
 */
import type { PluginFetch } from "@pma/source-sdk";

/** Zoom's error code for a share link whose recording was deleted. */
const RECORDING_GONE = 3301;

/** A Zoom share link, split into the account's origin and the share ID. */
export interface ZoomShareLink {
  origin: string;
  shareId: string;
}

/** Zoom says the recording no longer exists. */
export class ZoomRecordingGoneError extends Error {
  /**
   * @param message Zoom's message.
   */
  constructor(message: string) {
    super(message);
    this.name = "ZoomRecordingGoneError";
  }
}

/** The envelope every Zoom recording API answers with. */
interface ZoomEnvelope<T> {
  status: boolean;
  errorCode: number;
  errorMessage: string | null;
  result: T | null;
}

/**
 * Recognizes a Zoom cloud recording share link.
 * @param url Any URL.
 * @returns Its parts, or null if it isn't one.
 */
export function parseZoomShareLink(url: string): ZoomShareLink | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const zoomHost =
    parsed.hostname === "zoom.us" || parsed.hostname.endsWith(".zoom.us");
  const match = /^\/rec\/share\/([\w.-]+)$/u.exec(parsed.pathname);
  if (!zoomHost || !match?.[1]) return null;
  return { origin: parsed.origin, shareId: match[1] };
}

/**
 * Reads one of Zoom's recording APIs.
 * @param fetch The polite fetch.
 * @param url The API URL.
 * @returns Its result.
 */
async function zoomApi<T>(fetch: PluginFetch, url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { accept: "application/json" },
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Zoom answered HTTP ${response.status}`);
  }
  const body = (await response.json()) as ZoomEnvelope<T>;
  if (body.errorCode === RECORDING_GONE) {
    throw new ZoomRecordingGoneError(
      body.errorMessage ?? "This recording does not exist.",
    );
  }
  if (!body.status || body.result === null) {
    throw new Error(
      `Zoom refused: ${body.errorMessage ?? `error ${body.errorCode}`}`,
    );
  }
  return body.result;
}

/**
 * Checks that a share link's recording still exists.
 * @param fetch The polite fetch.
 * @param link The share link.
 * @returns The play page path, such as `/rec/play/…`.
 */
export async function zoomPlayPath(
  fetch: PluginFetch,
  link: ZoomShareLink,
): Promise<string> {
  const info = await zoomApi<{ redirectUrl?: string }>(
    fetch,
    `${link.origin}/nws/recording/1.0/play/share-info/${link.shareId}`,
  );
  if (!info.redirectUrl?.startsWith("/rec/play/")) {
    // A passcode-protected recording redirects to a passcode form instead.
    throw new Error("Zoom didn't give a play link (passcode required?)");
  }
  return info.redirectUrl;
}

/**
 * Downloads a recording's audio transcript (WebVTT, with speaker labels).
 * @param fetch The polite fetch.
 * @param url The share link.
 * @returns The transcript's bytes.
 */
export async function fetchZoomTranscript(
  fetch: PluginFetch,
  url: string,
): Promise<ArrayBuffer> {
  const link = parseZoomShareLink(url);
  if (!link) throw new Error("not a Zoom recording share link");
  const playPath = await zoomPlayPath(fetch, link);
  const playId = playPath.slice("/rec/play/".length);
  const query = new URLSearchParams({
    canPlayFromShare: "true",
    from: "share_recording_detail",
    continueMode: "true",
    componentName: "rec-play",
    originRequestUrl: url,
  });
  const info = await zoomApi<{ transcriptUrl?: string | null }>(
    fetch,
    `${link.origin}/nws/recording/1.0/play/info/${playId}?${query}`,
  );
  if (!info.transcriptUrl) throw new Error("Zoom has no transcript for it");
  const response = await fetch(new URL(info.transcriptUrl, link.origin));
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Zoom's transcript answered HTTP ${response.status}`);
  }
  return await response.arrayBuffer();
}
