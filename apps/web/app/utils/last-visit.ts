/** What a browser remembers about its visits to "What's new". */
export interface VisitMemory {
  /** What's found after this is marked "New"; UTC ISO 8601. */
  since: string;
  /** When the page was last opened, UTC ISO 8601. */
  at: string;
}

/** Opening the page again this soon is still the same visit. */
const visitMs = 60 * 60 * 1000;

/**
 * Reads what was remembered.
 * @param stored The stored text, if any.
 * @returns The memory; `null` when there's none that makes sense.
 */
function parse(stored: string | null): VisitMemory | null {
  try {
    const { since, at } = JSON.parse(stored ?? "") as Partial<VisitMemory>;
    return Date.parse(since ?? "") <= Date.parse(at ?? "")
      ? { since: since!, at: at! }
      : null;
  } catch {
    return null;
  }
}

/**
 * Works out what to remember when the page opens. Marks stay for an hour
 * after the page was last opened, so opening a meeting and coming back, or
 * reloading, doesn't clear them. A first visit marks nothing.
 * @param stored What the browser had stored.
 * @param asOf When the page's news was read, UTC ISO 8601.
 * @returns What to store now, whose `since` says what to mark.
 */
export function nextVisit(stored: string | null, asOf: string): VisitMemory {
  const last = parse(stored);
  if (!last) return { since: asOf, at: asOf };
  const same = Date.parse(asOf) - Date.parse(last.at) < visitMs;
  return { since: same ? last.since : last.at, at: asOf };
}
