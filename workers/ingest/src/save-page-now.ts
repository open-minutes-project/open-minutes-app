/**
 * Asks the Wayback Machine to save pages (Save Page Now,
 * https://web.archive.org/save), and says what to do when it refuses.
 */
import type { PluginFetch } from "@pma/source-sdk";

/** Wait after a 429 without a `Retry-After`; its message says "a minute". */
const DEFAULT_WAIT_MS = 60_000;

/** The account has as many captures running as archive.org allows. */
const SESSION_LIMIT = "error:user-session-limit";

/** How Save Page Now answered a request. */
export type SaveAnswer =
  | { outcome: "accepted" }
  /** Too many captures at once: ask again after `waitMs`. */
  | { outcome: "limited"; waitMs: number; message: string }
  /** The archive.org keys were turned away, so every save would be. */
  | { outcome: "unauthorized"; message: string }
  /** Anything else, such as a 5xx or a network error. */
  | { outcome: "failed"; message: string };

/**
 * Reads the error code in Save Page Now's answer. A refusal can come with
 * HTTP 200, so the status alone doesn't tell.
 * @param response The response; its body is consumed.
 * @returns The code or message, or null if the body reports no error.
 */
async function errorCode(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as {
      status?: string;
      status_ext?: string;
      message?: string;
    } | null;
    if (body?.status !== "error") return null;
    return body.status_ext ?? body.message ?? "error";
  } catch {
    // Not JSON, such as a CDN's error page: the status says enough.
    return null;
  }
}

/**
 * Reads how long a `Retry-After` header asks to wait.
 * @param value The header: seconds or an HTTP date.
 * @param now Epoch milliseconds.
 * @returns Milliseconds; a minute when absent or unreadable.
 */
function retryAfterMs(value: string | null, now: number): number {
  const text = value?.trim() ?? "";
  if (/^\d+$/u.test(text)) return Number(text) * 1000;
  const date = Date.parse(text);
  return Number.isNaN(date) ? DEFAULT_WAIT_MS : Math.max(0, date - now);
}

/**
 * Asks the Wayback Machine to save a URL. It captures in the background;
 * the snapshot is looked up later.
 * @param fetch The polite fetch.
 * @param url The link.
 * @param keys archive.org keys, `access:secret`, if any.
 * @param now The clock, epoch milliseconds.
 * @returns Its answer; never throws.
 */
export async function requestArchiveSave(
  fetch: PluginFetch,
  url: string,
  keys: string | undefined,
  now: () => number,
): Promise<SaveAnswer> {
  let response: Response;
  try {
    response = await fetch("https://web.archive.org/save", {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/x-www-form-urlencoded",
        ...(keys ? { authorization: `LOW ${keys}` } : {}),
      },
      body: new URLSearchParams({
        url,
        skip_first_archive: "1",
        if_not_archived_within: "30d",
      }).toString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { outcome: "failed", message };
  }
  const code = await errorCode(response);
  if (response.ok && code === null) return { outcome: "accepted" };
  const { status } = response;
  const message = `Save Page Now answered ${status}${code ? ` (${code})` : ""}`;
  if (status === 429 || code === SESSION_LIMIT) {
    const waitMs = retryAfterMs(response.headers.get("retry-after"), now());
    return { outcome: "limited", waitMs, message };
  }
  const unauthorized = status === 401 || status === 403;
  return { outcome: unauthorized ? "unauthorized" : "failed", message };
}
