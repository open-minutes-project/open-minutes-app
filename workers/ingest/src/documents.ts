/**
 * Document checks: a record is downloaded only to fingerprint it (SHA-256),
 * so a file changed at the same URL, such as draft minutes replaced by
 * approved ones, becomes a new version. Nothing is kept: the site links the
 * publisher's copy and the Internet Archive's. Transcripts are the exception
 * in kind, not storage: their text is parsed into the database.
 */
import type { PluginFetch, PluginLogger } from "@pma/source-sdk";

import { documentText } from "./document-text.ts";
import { viewedFile } from "./google-viewer.ts";
import { officialsIn, type Official } from "./officials.ts";
import { fetchZoomTranscript } from "./zoom.ts";

/** What a download found. */
export interface Fingerprint {
  /** SHA-256 of the bytes, lowercase hex. */
  hash: string;
  byteSize: number;
  mediaType: string | null;
  /** The text, for transcripts (`keepText`); otherwise null. */
  text: string | null;
  /** Who it names with an official title (`listOfficials`), if it was read. */
  officials: Official[] | null;
}

/** Fingerprints documents for one import run. */
export interface DocumentChecker {
  /** False on a replay: there's nothing to download from. */
  readonly canDownload: boolean;
  /**
   * Downloads that failed for documents that may soon disappear (Zoom
   * transcripts), to surface as import errors: the window to read them is
   * limited.
   */
  readonly urgentFailures: { url: string; message: string }[];
  /**
   * Fingerprints content a plugin returned inline.
   * @param text The content.
   * @param mediaType Its type.
   * @param options What to note.
   * @returns Its fingerprint, with the text.
   */
  fingerprintText(
    text: string,
    mediaType: string,
    options?: Pick<DownloadOptions, "listOfficials">,
  ): Promise<Fingerprint>;
  /**
   * Downloads the document at a URL and fingerprints it. Failures are logged,
   * not thrown: the artifact is still recorded, and the next run tries again.
   * @param url Where the document is published.
   * @param options How to get it.
   * @returns Its fingerprint, or null if it couldn't be read.
   */
  download(url: string, options?: DownloadOptions): Promise<Fingerprint | null>;
}

/** How to get one document. */
export interface DownloadOptions {
  /** The media type the plugin said it has, if any. */
  expected?: string | undefined;
  /**
   * How it's reached when `url` isn't the file itself (the artifact's
   * `extras.via`): `"zoom-share-page"` reads a Zoom recording's transcript.
   */
  via?: string | undefined;
  /** It may soon disappear, so a failure is an import error. */
  urgent?: boolean;
  /** Return the text too (a transcript, to parse). */
  keepText?: boolean;
  /** Note the officials and staff it names (an agenda or minutes). */
  listOfficials?: boolean;
}

/** Ways of reaching a document through a page, by `extras.via`. */
const VIA: Record<
  string,
  (fetch: PluginFetch, url: string) => Promise<FetchedDocument>
> = {
  async "zoom-share-page"(fetch, url) {
    return {
      bytes: await fetchZoomTranscript(fetch, url),
      mediaType: "text/vtt",
    };
  },
};

/** Downloaded bytes and their type. */
interface FetchedDocument {
  bytes: ArrayBuffer;
  mediaType: string | null;
}

/**
 * Largest document read. The Worker reads a document into memory to hash it,
 * and has 128 MB.
 */
const MAX_DOCUMENT_BYTES = 64 * 1024 * 1024;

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
function essence(header: string | null | undefined): string | null {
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
    throw new Error(`too large to read (${declared} bytes)`);
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > MAX_DOCUMENT_BYTES) {
    throw new Error(`too large to read (${bytes.byteLength} bytes)`);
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
): Promise<FetchedDocument> {
  let response = await fetch(url);
  const file = viewedFile(response.url);
  if (file !== undefined) {
    await response.body?.cancel();
    response = await fetch(file);
  }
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
 * Fingerprints bytes.
 * @param bytes The content.
 * @param mediaType Its type.
 * @param keepText Whether to decode and return the text.
 * @returns The fingerprint.
 */
async function fingerprint(
  bytes: ArrayBuffer,
  mediaType: string | null,
  keepText: boolean,
): Promise<Fingerprint> {
  return {
    hash: await sha256(bytes),
    byteSize: bytes.byteLength,
    mediaType,
    text: keepText ? new TextDecoder().decode(bytes) : null,
    officials: null,
  };
}

/**
 * Reads who a document names, or null if its text can't be read, which
 * doesn't stop the document from being recorded.
 * @param url Where it's published, for the log.
 * @param document Its bytes and type.
 * @param log Where failures are noted.
 * @returns The officials and staff.
 */
async function readOfficials(
  url: string,
  document: FetchedDocument,
  log: PluginLogger,
): Promise<Official[] | null> {
  try {
    const text = await documentText(document.bytes, document.mediaType);
    return text === null ? null : officialsIn(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.warn("couldn't read a document's text", { url, error: message });
    return null;
  }
}

/**
 * Creates the checker for one run.
 * @param options What it runs against.
 * @param options.fetch The polite fetch, or null on a replay.
 * @param options.log Where download failures are noted.
 * @returns The checker.
 */
export function createDocumentChecker(options: {
  fetch: PluginFetch | null;
  log: PluginLogger;
}): DocumentChecker {
  const { fetch, log } = options;
  const urgentFailures: DocumentChecker["urgentFailures"] = [];
  return {
    canDownload: fetch !== null,
    urgentFailures,
    async fingerprintText(text, mediaType, how = {}) {
      const bytes = new TextEncoder().encode(text).slice().buffer;
      const found = await fingerprint(bytes, mediaType, true);
      if (how.listOfficials) {
        const document = { bytes, mediaType: essence(mediaType) };
        found.officials = await readOfficials("inline", document, log);
      }
      return found;
    },
    async download(url, how = {}) {
      if (!fetch) return null;
      const { expected, via, urgent = false, keepText = false } = how;
      try {
        const reader = via === undefined ? undefined : VIA[via];
        if (via !== undefined && !reader)
          throw new Error(`can't read via ${via}`);
        const document = reader
          ? await reader(fetch, url)
          : await fetchDocument(fetch, url, expected);
        const { bytes, mediaType } = document;
        const found = await fingerprint(bytes, mediaType, keepText);
        if (how.listOfficials) {
          found.officials = await readOfficials(url, document, log);
        }
        return found;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        log.warn("couldn't read document", { url, error: message });
        if (urgent) urgentFailures.push({ url, message });
        return null;
      }
    },
  };
}
