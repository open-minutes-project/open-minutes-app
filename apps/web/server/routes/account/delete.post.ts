import { isAdmin } from "@pma/auth";
import { buildAccountDeletion } from "@pma/db";

/**
 * Deletes the signed-in person's account at once (ADR 0027), from the button
 * on `/account/delete`.
 * @param event The current request: form field `emails`, "stop" to delete
 *   email updates sent to the account's address too.
 * @returns A redirect to a page that says it's done, back to the form if it
 *   failed, or to sign in again.
 */
export default defineEventHandler(async (event) => {
  const user = await recentUserOrRedirect(event, "/account/delete");
  if (!user) return;
  // The page says that an admin's account can't be deleted there.
  if (isAdmin(user)) return sendRedirect(event, "/account/delete", 303);
  const { emails } = await readForm(event);
  try {
    await runBatch(
      event,
      buildAccountDeletion(useDb(event), {
        userId: user.id,
        email: user.email,
        stopEmails: emails === "stop",
        now: new Date().toISOString(),
      }),
    );
  } catch (error) {
    // One batch, so nothing was deleted.
    console.error("Deleting an account failed", error);
    return sendRedirect(event, "/account/delete?error=1", 303);
  }
  await clearSignIn(event);
  return sendRedirect(event, "/account/deleted", 303);
});
