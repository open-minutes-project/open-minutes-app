import {
  abilities,
  assuranceNeed,
  can,
  createAuth,
  isAdmin,
  isFresh,
  mfaStage,
  roleOf,
  type Action,
  type AssuranceNeed,
  type Auth,
  type MfaStage,
  type SessionUser,
  type ViewerRole,
} from "@pma/auth";
import { contactEmail, readerSuggestionsOpen } from "@pma/db";
import type { H3Event } from "h3";

/**
 * Better Auth for this request, backed by the `DB` binding and the
 * `BETTER_AUTH_SECRET` secret.
 * @param event The current request.
 * @returns The auth instance.
 */
export function useAuth(event: H3Event): Auth {
  const secret = event.context.cloudflare?.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw createError({
      statusCode: 500,
      statusMessage: "Secret `BETTER_AUTH_SECRET` is missing",
    });
  }
  return createAuth({
    db: useDb(event),
    secret,
    baseURL: getRequestURL(event).origin,
    sendSignInLink: ({ email, token, next }) =>
      sendSignInLink(event, email, token, safeNext(next)),
    signUpsOpen: accountSignUpsOpen(event),
    // Catches a schema drift early in `nuxt dev`; too slow per request in prod.
    validateSchema: import.meta.dev,
  });
}

/**
 * Whether anyone may create an account with a passkey or a recovery code
 * (ADR 0026). The one switch for it.
 * @param event The current request.
 * @returns `true` only when configured as `open`.
 */
export function accountSignUpsOpen(event: H3Event): boolean {
  return event.context.cloudflare?.env.ACCOUNT_SIGN_UPS === "open";
}

/** Who is signed in, and how far their session can be trusted. */
export interface SignIn {
  user: SessionUser;
  /** What an admin must do before using their access (ADR 0024). */
  need: Exclude<AssuranceNeed, "sign-in"> | null;
  /** Whether they proved who they are in the last few minutes. */
  fresh: boolean;
  /**
   * Set when an app is acting for an admin through the MCP server. It can
   * never do what takes a person at the site, such as approving a change.
   */
  delegated?: boolean;
}

/**
 * The rollout stage for admins' second factor (ADR 0024).
 * @param event The current request.
 * @returns The stage; `required` unless configured otherwise.
 */
export function useMfaStage(event: H3Event): MfaStage {
  return mfaStage(event.context.cloudflare?.env.ADMIN_MFA);
}

/**
 * This request's sign-in, if any. Cached on the event, since pages ask more
 * than once. An admin's session past its lifetime counts as signed out.
 * @param event The current request.
 * @returns The sign-in, or `null` when signed out.
 */
export async function getSignIn(event: H3Event): Promise<SignIn | null> {
  if (event.context.signIn !== undefined) return event.context.signIn;
  const found = await useAuth(event).api.getSession({ headers: event.headers });
  let signIn: SignIn | null = null;
  if (found) {
    const { user, session } = found;
    const stage = useMfaStage(event);
    const now = new Date();
    const need = assuranceNeed(user, session, stage, now);
    if (need !== "sign-in") {
      signIn = { user, need, fresh: isFresh(user, session, stage, now) };
    }
  }
  event.context.signIn = signIn;
  return signIn;
}

/**
 * The signed-in user for this request, if any.
 * @param event The current request.
 * @returns The user, or `null` when signed out.
 */
export async function getSessionUser(
  event: H3Event,
): Promise<SessionUser | null> {
  return (await getSignIn(event))?.user ?? null;
}

/**
 * Refuses a session that must show a second factor first. Pages read `need`
 * to send the admin to the right form.
 * @param need What's needed; `fresh` for a new code.
 * @returns The error to throw.
 */
function secondFactorError(need: "enroll" | "verify" | "fresh") {
  return createError({
    statusCode: 403,
    statusMessage:
      need === "enroll"
        ? "Set up a second factor first"
        : "Enter a code from your authenticator app first",
    data: { need },
  });
}

/**
 * Stops the request unless an admin is signed in, whether or not they have
 * shown a second factor. Only for what they need in order to do so.
 * @param event The current request.
 * @returns The sign-in.
 */
export async function requireAdminSignIn(event: H3Event): Promise<SignIn> {
  const signIn = await getSignIn(event);
  if (!signIn) {
    throw createError({ statusCode: 401, statusMessage: "Sign in required" });
  }
  if (!isAdmin(signIn.user)) {
    throw createError({ statusCode: 403, statusMessage: "Admins only" });
  }
  return signIn;
}

/**
 * Stops the request unless an admin is signed in and has shown whatever
 * second factor is asked of them.
 * @param event The current request.
 * @returns The admin user.
 */
export async function requireAdmin(event: H3Event): Promise<SessionUser> {
  const { user, need } = await requireAdminSignIn(event);
  if (need) throw secondFactorError(need);
  return user;
}

/**
 * Stops the request unless an admin is at the site in person, rather than
 * acting through a connected app.
 * @param event The current request.
 * @returns The admin user.
 */
export async function requireAdminInPerson(
  event: H3Event,
): Promise<SessionUser> {
  const user = await requireAdmin(event);
  if (event.context.signIn?.delegated) {
    throw createError({
      statusCode: 403,
      statusMessage: "Only an admin on the site can do this",
    });
  }
  return user;
}

/**
 * Stops the request unless an admin entered a code in the last few minutes:
 * for connecting apps, approving workers and activating plugin code.
 * @param event The current request.
 * @returns The admin user.
 */
export async function requireFreshAdmin(event: H3Event): Promise<SessionUser> {
  const user = await requireAdminInPerson(event);
  if (!event.context.signIn?.fresh) throw secondFactorError("fresh");
  return user;
}

/**
 * Stops the request unless the signed-in user may do something. An admin who
 * owes a second factor may do nothing until they've shown it, since even a
 * suggestion of theirs is published at once.
 * @param event The current request.
 * @param action What they want to do.
 * @returns The user.
 */
export async function requireCan(
  event: H3Event,
  action: Action,
): Promise<SessionUser> {
  const signIn = await getSignIn(event);
  if (!signIn) {
    throw createError({ statusCode: 401, statusMessage: "Sign in required" });
  }
  if (signIn.need) throw secondFactorError(signIn.need);
  if (!can(signIn.user, action)) {
    throw createError({ statusCode: 403, statusMessage: "Not allowed" });
  }
  return signIn.user;
}

/**
 * Stops the request unless the signed-in user may make a suggestion that is
 * open to every account (ADR 0028). Readers can't while an admin has stopped
 * their suggestions.
 * @param event The current request.
 * @param action What they want to suggest.
 * @returns The user.
 */
export async function requireSuggest(
  event: H3Event,
  action: "suggest:speakers" | "suggest:link",
): Promise<SessionUser> {
  const user = await requireCan(event, action);
  if (!can(user, "propose") && !(await readerSuggestionsOpen(useDb(event)))) {
    throw createError({
      statusCode: 403,
      statusMessage: "Suggestions from readers are stopped for now",
    });
  }
  return user;
}

/**
 * Who's asking and what they may do, for pages.
 * @param signIn The sign-in, if any.
 * @returns Their role and abilities, plus name when signed in, and email if they have one.
 */
export function describeViewer(signIn: SignIn | null): {
  role: ViewerRole;
  abilities: Action[];
  email: string | null;
  name: string | null;
} {
  const user = signIn?.user;
  return {
    role: roleOf(user),
    // Nothing works until they've shown a second factor, so offer nothing.
    abilities: signIn?.need ? [] : abilities(user),
    email: contactEmail(user?.email),
    name: user?.name || null,
  };
}

/**
 * The user as an audit actor.
 * @param user The signed-in user.
 * @returns Their ID and role.
 */
export function actorOf(user: SessionUser): { id: string; role: string } {
  return { id: user.id, role: roleOf(user) };
}
