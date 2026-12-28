import { roleOf, type ViewerRole } from "@pma/auth";

/**
 * Who's signed in and what they still owe, so a page that needs a sign-in
 * can send them to the right form. Each API checks again.
 * @param event The current request.
 * @returns The role, `public` when signed out, and an admin's next step.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{ role: ViewerRole; need: "enroll" | "verify" | null }> => {
    setResponseHeader(event, "cache-control", "private, no-store");
    const signIn = await getSignIn(event);
    return { role: roleOf(signIn?.user), need: signIn?.need ?? null };
  },
);
