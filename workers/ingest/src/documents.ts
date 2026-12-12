/**
 * The document cache (#21): copies of an artifact's document kept in R2,
 * keyed by the SHA-256 of their bytes, so a copy is stored once however many
 * versions or artifacts share it.
 */
import type { PluginFetch, PluginLogger } from "@pma/source-sdk";

/** The slice of the documents bucket the cache uses. */
export interface DocumentStore {
  head(key: string): Promise<unknown>;
  put(
    key: string,
    value: ArrayBuffer | string,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
}

/** A document that is now in the cache. */
export interface CachedDocument {
  /** SHA-256 of the bytes, lowercase hex. */
  hash: string;
  byteSize: number;
  mediaType: string | null;
  /** `sha256/{hash}`. */
  r2Key: string;
}

/** Counts for the import run, to check storage against the budget. */
export interface CacheStats {
  /** Documents written for the first time. */
  stored: number;
  /** Their bytes. */
  bytes: number;
}

/** Caches documents for one import run. */
export interface DocumentCache {
  /** False on a replay: there's nothing to download from. */
  readonly canDownload: boolean;
  readonly stats: CacheStats;
  /**
   * Stores content a plugin returned inline.
   * @param text The content.
   * @param mediaType Its type.
   * @returns The cached copy.
   */
  storeText(text: string, mediaType: string): Promise<CachedDocument>;
  /**
   * Downloads and stores the document at a URL. Failures are logged, not
   * thrown: the artifact is still recorded, and the next run tries again.
   * @param url Where the document is published.
   * @param expected The media type the plugin said it has, if any.
   * @returns The cached copy, or null if it couldn't be cached.
   */
  download(url: string, expected?: string): Promise<CachedDocument | null>;
}

/**
 * Largest document kept. The Worker reads a document into memory to hash it,
 * and has 128 MB.
 */
export const MAX_DOCUMENT_BYTES = 64 * 1024 * 1024;

/**
 * SHA-256 as lowercase hex.
 * @param bytes What to hash.
 * @returns 64 hex characters.
 */
async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * The bare media type of a Content-Type header.
 * @param header The header, if any.
 * @returns E.g. `application/pdf`, or null.
 */
export function essence(header: string | null | undefined): string | null {
  const type = header?.split(";")[0]?.trim().toLowerCase();
  return type || null;
}

/** File extensions that are never web pages. */
const FILE_EXTENSION = /\.(?:pdf|docx?|xlsx?|pptx?|rtf|txt|vtt|csv)$/iu;

/**
 * Whether a response is a web page standing in for a file, such as a
 * "not found" or sign-in page served with status 200.
 * @param url The document's URL.
 * @param expected The type the plugin expects, if it said.
 * @param actual The type the response has.
 * @returns True when an HTML page came back for something that isn't one.
 */
function isStandInPage(
  url: string,
  expected: string | undefined,
  actual: string | null,
): boolean {
  if (actual !== "text/html" && actual !== "application/xhtml+xml") {
    return false;
  }
  const want = essence(expected);
  if (want !== null) return want !== actual;
  return FILE_EXTENSION.test(new URL(url).pathname);
}

/**
 * Reads a response's body, refusing documents over the size cap.
 * @param response The response.
 * @returns The bytes.
 */
async function readCapped(response: Response): Promise<ArrayBuffer> {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > MAX_DOCUMENT_BYTES) {
    await response.body?.cancel();
    throw new Error(`too large to cache (${declared} bytes)`);
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > MAX_DOCUMENT_BYTES) {
    throw new Error(`too large to cache (${bytes.byteLength} bytes)`);
  }
  return bytes;
}

/**
 * Downloads a document, refusing errors, stand-in pages and oversized files.
 * @param fetch The polite fetch.
 * @param url Where the document is published.
 * @param expected The media type the plugin said it has, if any.
 * @returns Its bytes and type.
 */
async function fetchDocument(
  fetch: PluginFetch,
  url: string,
  expected: string | undefined,
): Promise<{ bytes: ArrayBuffer; mediaType: string | null }> {
  const response = await fetch(url);
  const mediaType = essence(response.headers.get("content-type"));
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status}`);
  }
  if (isStandInPage(url, expected, mediaType)) {
    await response.body?.cancel();
    throw new Error(`got a web page (${mediaType}), not a document`);
  }
  return {
    bytes: await readCapped(response),
    mediaType: mediaType ?? essence(expected),
  };
}

/**
 * Writes bytes under their hash unless they're already there.
 * @param store The documents bucket.
 * @param stats Counts to add a new copy to.
 * @param bytes The content.
 * @param mediaType Its type.
 * @returns The cached copy.
 */
async function put(
  store: DocumentStore,
  stats: CacheStats,
  bytes: ArrayBuffer,
  mediaType: string | null,
): Promise<CachedDocument> {
  const hash = await sha256(bytes);
  const r2Key = `sha256/${hash}`;
  if ((await store.head(r2Key)) === null) {
    await store.put(
      r2Key,
      bytes,
      mediaType ? { httpMetadata: { contentType: mediaType } } : {},
    );
    stats.stored += 1;
    stats.bytes += bytes.byteLength;
  }
  return { hash, byteSize: bytes.byteLength, mediaType, r2Key };
}

/**
 * Creates the cache for one run.
 * @param options What it runs against.
 * @param options.store The documents bucket.
 * @param options.fetch The polite fetch, or null on a replay.
 * @param options.log Where download failures are noted.
 * @returns The cache.
 */
export function createDocumentCache(options: {
  store: DocumentStore;
  fetch: PluginFetch | null;
  log: PluginLogger;
}): DocumentCache {
  const { store, fetch, log } = options;
  const stats: CacheStats = { stored: 0, bytes: 0 };
  return {
    canDownload: fetch !== null,
    stats,
    async storeText(text, mediaType) {
      const bytes = new TextEncoder().encode(text);
      return await put(store, stats, bytes.slice().buffer, mediaType);
    },
    async download(url, expected) {
      if (!fetch) return null;
      try {
        const { bytes, mediaType } = await fetchDocument(fetch, url, expected);
        return await put(store, stats, bytes, mediaType);
      } catch (error) {
        log.warn("couldn't cache document", {
          url,
          error: error instanceof Error ? error.message : String(error),
        });
        return null;
      }
    },
  };
}
