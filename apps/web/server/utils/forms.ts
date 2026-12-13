/**
 * Where to go after signing in: a path on this site, never another origin.
 * @param next What the form or link asked for.
 * @returns A safe path, `/account` by default.
 */
export function safeNext(next: unknown): string {
  return typeof next === "string" && /^\/(?![/\\])/u.test(next)
    ? next
    : "/account";
}
