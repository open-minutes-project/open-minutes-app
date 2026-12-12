/**
 * The slice of R2 the pipeline uses, so tests can pass an in-memory store.
 */

/** Where raw payloads and inline artifact text are kept. */
export interface BlobStore {
  put(
    key: string,
    value: string,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<{ text(): Promise<string> } | null>;
}

/**
 * SHA-256 of some text, as lowercase hex.
 * @param text The text, hashed as UTF-8.
 * @returns 64 hex characters.
 */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Size of some text in bytes, as UTF-8.
 * @param text The text.
 * @returns Its byte length.
 */
export function byteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}
