/**
 * What's taken out of results before they leave for another service
 * (ADR 0025). Research results come from the public API and need none of
 * this; everything read with an admin's access does.
 */
import type { McpAccess } from "@pma/auth/mcp";

/** Fields that say which person did something. Never sent. */
const personal: ReadonlySet<string> = new Set([
  "actorEmail",
  "actorName",
  "addedBy",
  "by",
  "email",
  "proposedBy",
  "requestedBy",
  "requester",
  "reviewedBy",
  "setBy",
  "workerName",
]);

/** Fields that need diagnostics access: settings and raw messages. */
const diagnostic: ReadonlySet<string> = new Set([
  "config",
  "detail",
  "error",
  "lastError",
  "log",
  "message",
]);

const emailPattern = /[\w.%+-]+@[\w-]+(?:\.[\w-]+)+/gu;

/**
 * Removes fields and email addresses all the way down.
 * @param value JSON.
 * @param hidden The fields to leave out.
 * @returns A copy without them.
 */
function strip(value: unknown, hidden: ReadonlySet<string>): unknown {
  if (typeof value === "string") {
    return value.replaceAll(emailPattern, "[email removed]");
  }
  if (Array.isArray(value)) return value.map((item) => strip(item, hidden));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, item]) =>
      hidden.has(key) ? [] : [[key, strip(item, hidden)]],
    ),
  );
}

/**
 * Leaves out of a look-up's result what its access doesn't cover.
 * @param access The access the tool needs.
 * @param value The result.
 * @returns What may be sent.
 */
export function redact(access: McpAccess, value: unknown): unknown {
  if (access === "research") return value;
  if (access !== "operations") return strip(value, personal);
  const safe = strip(value, new Set([...personal, ...diagnostic]));
  // A worker is often named after its owner.
  if (safe && typeof safe === "object" && "workers" in safe) {
    const { workers, ...rest } = safe as { workers: unknown };
    return {
      ...rest,
      workers: Array.isArray(workers)
        ? workers.map((w) => strip(w, new Set(["name"])))
        : undefined,
    };
  }
  return safe;
}
