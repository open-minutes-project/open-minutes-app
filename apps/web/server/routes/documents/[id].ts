import { getCachedCopy } from "@pma/db";

/** Types a browser would run as a page; served sandboxed so they can't. */
const ACTIVE_TYPES = new Set([
  "text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "text/xml",
  "application/xml",
]);

/**
 * Serves the cached copy of one artifact version (#21), for when the
 * publisher's link moves or breaks. Copies never change, so they're cached
 * for good.
 * @param event The current request; `id` is an artifact version TypeID.
 * @returns The document.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  const copy = await getCachedCopy(useDb(event), id);
  const bucket = event.context.cloudflare?.env.DOCUMENTS;
  const object = copy && bucket ? await bucket.get(copy.r2Key) : null;
  if (!copy || !object) {
    throw createError({ statusCode: 404, statusMessage: "No saved copy" });
  }
  const type =
    object.httpMetadata?.contentType ??
    copy.mediaType ??
    "application/octet-stream";
  const essence = type.split(";")[0]!.trim().toLowerCase();
  setResponseHeaders(event, {
    "content-type": type,
    "content-length": object.size,
    "cache-control": "public, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
    // Copies are the publisher's files, not this site's pages: never let
    // one run scripts here.
    ...(ACTIVE_TYPES.has(essence)
      ? {
          "content-security-policy":
            "sandbox; default-src 'none'; img-src *; style-src 'unsafe-inline'",
        }
      : {}),
    ...(copy.contentHash ? { etag: `"${copy.contentHash}"` } : {}),
  });
  return sendStream(event, object.body);
});
