/**
 * Roles and what each may do (ADR 0012). One table, so the server, the pages
 * and the tests agree. Hiding a control is a convenience: every server route
 * that writes checks `can()` itself.
 */

/** Signed-in roles, least to most trusted. "public" is having no session. */
export const ROLES = ["reader", "contributor", "admin"] as const;

export type Role = (typeof ROLES)[number];

/** A visitor's role, including the anonymous one. */
export type ViewerRole = Role | "public";

/** Things a visitor may do. */
export type Action =
  /** List and stop their own alerts while signed in. */
  | "alerts:manage"
  /** Keep a private list of favorite public bodies. */
  | "favorites:manage"
  /** Keep a private list of searches. */
  | "searches:manage"
  /** Report a problem on a page. */
  | "report"
  /** Keep a private list of saved meetings and moments. */
  | "saved:manage"
  /** Ask for coverage without gaining permission to edit. */
  | "tracking:request"
  /** Ask an admin to become a contributor. */
  | "contributor:request"
  /** Suggest who a transcript's speakers are (ADR 0028). */
  | "suggest:speakers"
  /** Report that a record's link opens the wrong thing (ADR 0028). */
  | "suggest:link"
  /** Propose any other change, which waits for an admin. */
  | "propose"
  /** Change a page at once, without review. */
  | "edit"
  /** Approve or reject proposals and reports. */
  | "review"
  /** Change people's roles and suspend them. */
  | "people:manage"
  /** Sources, plugin code, imports, and the rest of `/admin`. */
  | "admin:tools";

const allowed: Record<Action, readonly ViewerRole[]> = {
  "alerts:manage": ["reader", "contributor", "admin"],
  "favorites:manage": ["reader", "contributor", "admin"],
  "saved:manage": ["reader", "contributor", "admin"],
  "searches:manage": ["reader", "contributor", "admin"],
  "tracking:request": ["reader", "contributor", "admin"],
  report: ["reader", "contributor", "admin"],
  "contributor:request": ["reader"],
  "suggest:speakers": ["reader", "contributor", "admin"],
  "suggest:link": ["reader", "contributor", "admin"],
  propose: ["contributor", "admin"],
  edit: ["admin"],
  review: ["admin"],
  "people:manage": ["admin"],
  "admin:tools": ["admin"],
};

/** The parts of a user that decide what they may do. */
export interface RoleHolder {
  role?: string | null | undefined;
  suspendedAt?: string | null | undefined;
}

/**
 * A user's role. Any stored value other than `contributor` or `admin` (such
 * as the column's old default, `user`) is a reader.
 * @param user The signed-in user, if any.
 * @returns Their role, or `public` when signed out or suspended.
 */
export function roleOf(user: RoleHolder | null | undefined): ViewerRole {
  if (!user || user.suspendedAt) return "public";
  if (user.role === "admin" || user.role === "contributor") return user.role;
  return "reader";
}

/**
 * Whether a visitor may do something.
 * @param user The signed-in user, if any.
 * @param action What they want to do.
 * @returns `true` when their role allows it.
 */
export function can(
  user: RoleHolder | null | undefined,
  action: Action,
): boolean {
  return allowed[action].includes(roleOf(user));
}

/**
 * Everything a visitor may do, for pages to decide which controls to show.
 * @param user The signed-in user, if any.
 * @returns The actions their role allows.
 */
export function abilities(user: RoleHolder | null | undefined): Action[] {
  return (Object.keys(allowed) as Action[]).filter((a) => can(user, a));
}
