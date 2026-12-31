/** Checks shared by exporting and deleting an account (ADR 0027). */
import { can, type SessionUser } from "@pma/auth";
import type { H3Event } from "h3";

/**
 * The signed-in person, when they signed in within the last 10 minutes: for
 * an admin, when they showed their second factor that recently. Anyone else
 * is sent to sign in, then back to where the form was.
 * @param event The current request, from a plain form.
 * @param formPath The page the form is on.
 * @returns The user, or null once the redirect is sent.
 */
export async function recentUserOrRedirect(
  event: H3Event,
  formPath: string,
): Promise<SessionUser | null> {
  setResponseHeader(event, "cache-control", "private, no-store");
  const signIn = await getSignIn(event);
  if (signIn?.delegated) {
    throw createError({
      statusCode: 403,
      statusMessage: "Only the account's owner can do this on the site",
    });
  }
  const isAdmin = can(signIn?.user, "admin:tools");
  if (signIn && !signIn.need && signIn.fresh && can(signIn.user, "report")) {
    return signIn.user;
  }
  const next = encodeURIComponent(formPath);
  await sendRedirect(
    event,
    isAdmin ? `/admin/verify?next=${next}` : `/sign-in?again=1&next=${next}`,
    303,
  );
  return null;
}

/**
 * Ends this browser's session, if it's still there, and clears its cookie.
 * Also turns off its notifications.
 * @param event The current request.
 * @returns Nothing.
 */
export async function clearSignIn(event: H3Event): Promise<void> {
  await forgetThisDevice(event);
  const result = await useAuth(event).api.signOut({
    headers: event.headers,
    returnHeaders: true,
  });
  for (const cookie of result.headers.getSetCookie()) {
    appendResponseHeader(event, "set-cookie", cookie);
  }
}
