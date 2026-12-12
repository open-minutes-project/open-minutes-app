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
 * paths are allowed, so the parameter can't send anyone off-site.
 * @param next The raw `next` query value.
 * @returns A safe admin path.
 */
export function afterSignInPath(next: unknown): string {
  return typeof next === "string" &&
    isAdminPath(next) &&
    !next.startsWith(SIGN_IN_PATH)
    ? next
    : "/admin";
}
