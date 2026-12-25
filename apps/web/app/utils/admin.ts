/** Where the sign-in form lives. */
export const SIGN_IN_PATH = "/admin/sign-in";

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
 * paths and the review queue are allowed, so the parameter can't send
 * anyone off-site.
 * @param next The raw `next` query value.
 * @returns A safe admin path.
 */
export function afterSignInPath(next: unknown): string {
  return typeof next === "string" &&
    (isAdminPath(next) || next === "/review" || next.startsWith("/review?")) &&
    !next.startsWith(SIGN_IN_PATH)
    ? next
    : "/admin";
}

/**
 * Whether a page is only for signed-in people (any role).
 * @param path A route path.
 * @returns `true` for the account page and the suggest and report forms.
 */
export function isSignedInPath(path: string): boolean {
  return (
    path === "/account" ||
    path === "/request-tracking" ||
    path === "/report" ||
    path === "/press/suggest" ||
    path === "/records/suggest" ||
    path === "/recordings/suggest" ||
    path === "/places/suggest" ||
    /^\/meetings\/[^/]+\/suggest$/u.test(path)
  );
}
