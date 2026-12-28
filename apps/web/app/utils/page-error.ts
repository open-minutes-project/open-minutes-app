/** The parts of a failed `useFetch` that decide which error page shows. */
export interface FailedLookup {
  statusCode?: number;
  /** The response's body; absent when no response came back. */
  data?: unknown;
}

/** The error page's words. */
export interface PageErrorText {
  /** The page's one heading, and its title. */
  heading: string;
  /** What the visitor can do about it. */
  kind: "missing" | "ours" | "refused";
}

/** Messages that name what's missing, safe to show as a heading. */
const missingHeadings = new Set([
  "Meeting not found",
  "Place not found",
  "Body not found",
  "Source not found",
  "Plugin not found",
  "Version not found",
]);

/**
 * Turns a page's failed lookup into the error to throw. Only a real "not
 * found" is a 404: calling a failed lookup missing would tell visitors a
 * record is gone, and take a good copy of the page out of the edge cache.
 * @param failure The `error` from `useFetch`; empty when the lookup worked but
 *   the address still names nothing this page can show.
 * @param missing What to call a missing record, such as "Meeting not found".
 * @returns Options for `createError`.
 */
export function pageError(
  failure: FailedLookup | null | undefined,
  missing = "Page not found",
): { statusCode: number; statusMessage: string; fatal: true } {
  // `useFetch` gives a request that got no response a 500 with no body.
  const unanswered =
    failure && !failure.data && (failure.statusCode ?? 500) === 500;
  const statusCode = unanswered ? 503 : (failure?.statusCode ?? 404);
  return {
    statusCode,
    statusMessage: statusCode === 404 ? missing : "The page couldn't be loaded",
    fatal: true,
  };
}

/**
 * Words an error for the error page. An unknown message is never shown: it can
 * hold the address or internal details.
 * @param error The error's status and message.
 * @returns The heading, and what kind of problem it is.
 */
export function pageErrorText(error: {
  statusCode?: number;
  statusMessage?: string;
}): PageErrorText {
  const { statusCode = 500, statusMessage = "" } = error;
  if (statusCode === 404) {
    return {
      heading: missingHeadings.has(statusMessage)
        ? statusMessage
        : "Page not found",
      kind: "missing",
    };
  }
  return statusCode >= 400 && statusCode < 500
    ? { heading: "This page can’t be opened", kind: "refused" }
    : { heading: "Something went wrong on our side", kind: "ours" };
}
