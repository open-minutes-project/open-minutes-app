import {
  abilities,
  APIError,
  can,
  createAuth,
  isAdmin,
  roleOf,
  SIGN_IN_LINK_SECONDS,
  type Action,
  type Auth,
  type SessionUser,
  type ViewerRole,
} from "@pma/auth";
import { emailVolume, normalizeEmail, takeRateLimit } from "@pma/db";
import {
  cloudflareSender,
  sendAndLog,
  signInEmail,
  signInLinkUrl,
  SITE_NAME,
} from "@pma/email";
import type { H3Event } from "h3";

/** Emails a month included with Workers Paid; then $0.35 per 1,000. */
export const EMAILS_PER_MONTH = 3000;

/** Sign-in links stop at this share of the month's emails, so alerts go out. */
const SIGN_IN_BUDGET_SHARE = 0.8;

/** Sign-in links per address per hour. Better Auth limits each IP too. */
const SIGN_IN_LINKS_PER_ADDRESS = 3;

const HOUR_MS = 60 * 60 * 1000;

/**
 * Links kept instead of sent when the `E2E_OUTBOX` variable is set, which
 * only the e2e server does. Keyed by address.
 */
const outbox: Map<string, string> = ((
  globalThis as Record<string, unknown>
).signInOutbox ??= new Map<string, string>()) as Map<string, string>;

/**
 * The latest sign-in link for an address, in e2e runs only.
 * @param event The current request.
 * @param email The address.
 * @returns The link's path, or undefined outside e2e runs.
 */
export function e2eSignInLink(
  event: H3Event,
  email: string,
): string | undefined {
  if (event.context.cloudflare?.env.E2E_OUTBOX !== "1") return undefined;
  return outbox.get(normalizeEmail(email));
}

/**
 * SHA-256 of a string, hex, so rate limit keys hold no addresses.
 * @param text The text.
 * @returns The digest.
 */
async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Refuses sign-in links once this month's email nears the included amount,
 * so alerts to subscribers still go out.
 * @param event The current request.
 * @param now The time.
 * @returns Nothing; throws an `APIError` past the share.
 */
async function checkSignInBudget(event: H3Event, now: Date): Promise<void> {
  const monthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  ).toISOString();
  const { total } = await emailVolume(useDb(event), monthStart);
  if (total >= EMAILS_PER_MONTH * SIGN_IN_BUDGET_SHARE) {
    console.warn("Email budget nearly used; sign-in link refused");
    throw new APIError("SERVICE_UNAVAILABLE", {
      message: "Sign-in is paused for now",
    });
  }
}

/**
 * Emails a sign-in link, within the per-address limit and the email budget.
 * @param event The current request.
 * @param email The address.
 * @param token The link's token.
 * @param next The page to open after signing in.
 * @returns Nothing; throws an `APIError` to refuse.
 */
async function sendSignInLink(
  event: H3Event,
  email: string,
  token: string,
  next: string,
): Promise<void> {
  const db = useDb(event);
  const env = event.context.cloudflare?.env;
  const now = new Date();
  const address = normalizeEmail(email);
  const allowed = await takeRateLimit(db, `sign-in:${await sha256(address)}`, {
    windowMs: HOUR_MS,
    max: SIGN_IN_LINKS_PER_ADDRESS,
    now,
  });
  if (!allowed) {
    throw new APIError("TOO_MANY_REQUESTS", {
      message: "Too many sign-in links for this address",
    });
  }
  if (env?.E2E_OUTBOX === "1") {
    outbox.set(address, signInLinkUrl("", token, next));
    return;
  }
  await checkSignInBudget(event, now);
  if (!env?.EMAIL || !env.NOTICES_FROM) {
    throw new APIError("SERVICE_UNAVAILABLE", {
      message: "Email isn't configured",
    });
  }
  const sent = await sendAndLog(
    db,
    cloudflareSender(env.EMAIL),
    "sign-in",
    {
      from: { email: env.NOTICES_FROM, name: SITE_NAME },
      to: address,
      ...signInEmail(
        signInLinkUrl(siteOrigin(event), token, next),
        SIGN_IN_LINK_SECONDS / 60,
      ),
    },
    now.toISOString(),
  );
  if (!sent) {
    throw new APIError("SERVICE_UNAVAILABLE", {
      message: "The email couldn't be sent",
    });
  }
}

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
    // Catches a schema drift early in `nuxt dev`; too slow per request in prod.
    validateSchema: import.meta.dev,
  });
}

/**
 * The signed-in user for this request, if any. Cached on the event, since
 * pages ask more than once.
 * @param event The current request.
 * @returns The user, or `null` when signed out.
 */
export async function getSessionUser(
  event: H3Event,
): Promise<SessionUser | null> {
  if (event.context.sessionUser !== undefined) return event.context.sessionUser;
  const session = await useAuth(event).api.getSession({
    headers: event.headers,
  });
  const user = session?.user ?? null;
  event.context.sessionUser = user;
  return user;
}

/**
 * Stops the request unless an admin is signed in.
 * @param event The current request.
 * @returns The admin user.
 */
export async function requireAdmin(event: H3Event): Promise<SessionUser> {
  const user = await getSessionUser(event);
  if (!user) {
    throw createError({ statusCode: 401, statusMessage: "Sign in required" });
  }
  if (!isAdmin(user)) {
    throw createError({ statusCode: 403, statusMessage: "Admins only" });
  }
  return user;
}

/**
 * Stops the request unless the signed-in user may do something.
 * @param event The current request.
 * @param action What they want to do.
 * @returns The user.
 */
export async function requireCan(
  event: H3Event,
  action: Action,
): Promise<SessionUser> {
  const user = await getSessionUser(event);
  if (!user) {
    throw createError({ statusCode: 401, statusMessage: "Sign in required" });
  }
  if (!can(user, action)) {
    throw createError({ statusCode: 403, statusMessage: "Not allowed" });
  }
  return user;
}

/**
 * Who's asking and what they may do, for pages.
 * @param user The signed-in user, if any.
 * @returns Their role and abilities, plus name and email when signed in.
 */
export function describeViewer(user: SessionUser | null): {
  role: ViewerRole;
  abilities: Action[];
  email: string | null;
  name: string | null;
} {
  return {
    role: roleOf(user),
    abilities: abilities(user),
    email: user?.email ?? null,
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
