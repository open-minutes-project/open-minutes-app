/** Where the sign-in form lives. */
export const SIGN_IN_PATH = "/admin/sign-in";

/** Where an admin sets up a second factor. */
export const SECURITY_PATH = "/admin/security";

/** Where a signed-in admin enters a code from their second factor. */
export const VERIFY_PATH = "/admin/verify";

/**
 * Whether a path is an admin page (and so needs a signed-in admin).
 * @param path A route path, such as `/admin/sources`.
 * @returns `true` for `/admin` and anything under it.
 */
export function isAdminPath(path: string): boolean {
  return path === "/admin" || path.startsWith("/admin/");
}

/**
 * Where to go after signing in, from the `next` query parameter. Only admin
 * paths, the review queue and the account page are allowed, so the parameter
 * can't send anyone off-site.
 * @param next The raw `next` query value.
 * @returns A safe admin path.
 */
export function afterSignInPath(next: unknown): string {
  return typeof next === "string" &&
    (isAdminPath(next) || /^\/(?:review|account)(?:[?#]|$)/u.test(next)) &&
    !next.startsWith(SIGN_IN_PATH) &&
    !next.startsWith(VERIFY_PATH)
    ? next
    : "/admin";
}

/**
 * Whether a page is only for signed-in people (any role).
 * @param path A route path.
 * @returns `true` for the account, both favorites pages, both saved pages,
 *   and the suggest and report forms.
 */
export function isSignedInPath(path: string): boolean {
  return (
    path === "/account" ||
    path === "/favorites" ||
    path === "/favorites/new" ||
    path === "/account/delete" ||
    path === "/saved" ||
    path === "/searches" ||
    path === "/request-tracking" ||
    path === "/report" ||
    path === "/press/suggest" ||
    path === "/records/suggest" ||
    path === "/recordings/suggest" ||
    path === "/speakers/suggest" ||
    path === "/links/suggest" ||
    path === "/places/suggest" ||
    /^\/meetings\/[^/]+\/suggest$/u.test(path)
  );
}

/** An API refusal that says which second-factor step comes first. */
interface NeedError {
  data?: { data?: { need?: string } };
}

/**
 * The form to open when an API refuses for want of a second factor.
 * @param caught What the request threw.
 * @param next The page to come back to.
 * @returns The form's path; null for any other failure.
 */
export function secondFactorForm(caught: unknown, next: string): string | null {
  const need = (caught as NeedError | null)?.data?.data?.need;
  if (!need) return null;
  const path = need === "enroll" ? SECURITY_PATH : VERIFY_PATH;
  return `${path}?next=${encodeURIComponent(next)}`;
}
