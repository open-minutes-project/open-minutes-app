/** Where signing in leads when no page on this site was asked for. */
const defaultNext = "/account";

/** Any origin will do: it shows whether `next` stays on the one it's given. */
const base = "https://site.invalid";

/**
 * Where to go after signing in: a path on this site, never another origin.
 * Checked again at each step, since the address can be changed at any of them.
 * @param next What the form or link asked for.
 * @returns A safe path, `/account` by default.
 */
export function safeNext(next: unknown): string {
  // Browsers drop control characters and read a backslash as a slash, so
  // either can turn a path into another site's address.
  if (typeof next !== "string" || !/^\/[^\\\p{Cc}]*$/u.test(next)) {
    return defaultNext;
  }
  if (!URL.canParse(next, base)) return defaultNext;
  const url = new URL(next, base);
  if (url.origin !== base || /^\/\/|%2f|%5c/iu.test(url.pathname)) {
    return defaultNext;
  }
  return url.pathname + url.search + url.hash;
}

/**
 * What signing in is for, when the page asked for is a form, or is where
 * favorites, meetings, moments or searches are saved. From a body's page, a
 * meeting's page or a search, only the buttons for that lead to signing in.
 * @param next A path from {@link safeNext}.
 * @returns Such as "report a problem", or null for any other page.
 */
export function signInPurpose(next: string): string | null {
  const { pathname } = new URL(next, base);
  if (pathname === "/report") return "report a problem";
  if (pathname === "/links/suggest") return "report a wrong link";
  if (pathname === "/speakers/suggest") return "suggest speakers’ names";
  if (pathname === "/request-tracking") return "request tracking";
  if (pathname === "/favorites") return "see your favorites";
  if (pathname === "/favorites/new") return "see what's new";
  if (pathname.startsWith("/bodies/")) return "save favorites";
  if (pathname === "/saved") return "see what you saved";
  if (/^\/meetings\/[^/]+(?:\/(?!suggest$)[^/]*)?$/u.test(pathname)) {
    return "save meetings and moments";
  }
  if (pathname === "/searches") return "see your saved searches";
  if (pathname === "/search") return "save your search";
  return null;
}
