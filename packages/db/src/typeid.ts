/**
 * TypeIDs (ADR 0002): a type prefix plus a UUIDv7 in Crockford base32, such as
 * `body_01m9nvzyrnf25txmsjrdjbrec4`. Implements the TypeID 0.3 spec
 * (https://github.com/jetify-com/typeid/tree/main/spec) with web-standard APIs
 * only, so it runs in Workers.
 */

// cspell:disable-next-line
const alphabet = "0123456789abcdefghjkmnpqrstvwxyz";
const prefixPattern = /^(?:[a-z](?:[a-z_]{0,61}[a-z])?)?$/u;
const suffixPattern = /^[0-7][0-9a-hjkmnp-tv-z]{25}$/u;

/** Record types that get TypeIDs, from ADR 0002 plus later ADRs. */
export type TypeIdPrefix =
  | "jurisdiction"
  | "body"
  | "legal_authority"
  | "meeting"
  | "agenda_item"
  | "matter"
  | "artifact"
  | "artifact_version"
  | "person"
  | "membership"
  | "source"
  | "source_alert"
  | "email_send"
  | "email_subscription"
  | "import_run"
  | "job_run"
  | "raw_payload"
  | "press_item"
  | "press_link"
  | "plugin_version"
  | "recording_channel"
  | "proposal"
  | "audit_event"
  | "transcription_worker"
  | "source_backfill";

/**
 * Mints a new TypeID from a UUIDv7.
 * @param prefix The record type, such as `"body"`.
 * @param now Milliseconds since the epoch; defaults to the current time.
 * @returns A new TypeID, such as `body_01m9nvzyrnf25txmsjrdjbrec4`.
 */
export function newTypeId(prefix: TypeIdPrefix, now = Date.now()): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  // 48-bit big-endian timestamp, then version 7 and the RFC 9562 variant.
  let ms = now;
  for (let i = 5; i >= 0; i--) {
    bytes[i] = ms % 256;
    ms = Math.floor(ms / 256);
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return encodeTypeId(prefix, bytes);
}

/**
 * Encodes a UUID as a TypeID.
 * @param prefix The type prefix; may be empty.
 * @param uuid The UUID as 16 bytes.
 * @returns The TypeID string.
 */
export function encodeTypeId(prefix: string, uuid: Uint8Array): string {
  if (!prefixPattern.test(prefix)) {
    throw new Error(`Invalid TypeID prefix: ${prefix}`);
  }
  if (uuid.length !== 16) {
    throw new Error("A UUID is 16 bytes");
  }
  let n = 0n;
  for (const byte of uuid) {
    n = (n << 8n) | BigInt(byte);
  }
  let suffix = "";
  for (let i = 25; i >= 0; i--) {
    suffix += alphabet[Number((n >> BigInt(i * 5)) & 31n)];
  }
  return prefix ? `${prefix}_${suffix}` : suffix;
}

/**
 * Parses a TypeID, optionally requiring a prefix.
 * @param id The string to parse, such as a URL segment.
 * @param expectedPrefix When given, any other prefix is rejected.
 * @returns The prefix and the UUID's 16 bytes, or `undefined` if `id` isn't a
 *   valid TypeID (with that prefix).
 */
export function parseTypeId(
  id: string,
  expectedPrefix?: TypeIdPrefix,
): { prefix: string; uuid: Uint8Array } | undefined {
  const split = id.lastIndexOf("_");
  const prefix = split === -1 ? "" : id.slice(0, split);
  const suffix = id.slice(split + 1);
  if (split === 0 || !prefixPattern.test(prefix)) return undefined;
  if (!suffixPattern.test(suffix)) return undefined;
  if (expectedPrefix !== undefined && prefix !== expectedPrefix) {
    return undefined;
  }
  let n = 0n;
  for (const char of suffix) {
    n = (n << 5n) | BigInt(alphabet.indexOf(char));
  }
  const uuid = new Uint8Array(16);
  for (let i = 15; i >= 0; i--) {
    uuid[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return { prefix, uuid };
}
