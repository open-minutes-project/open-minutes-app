/** The signed-in admin, as the admin pages see them. */
interface AdminAccount {
  name: string;
  email: string;
  twoFactorEnabled: boolean;
  /** What they must do before the rest of `/api/admin/` answers. */
  need: "enroll" | "verify" | null;
  /** Whether a code was entered in the last few minutes. */
  fresh: boolean;
}

/**
 * The signed-in admin, for the admin pages' header and the security page.
 * Answers before they've shown a second factor, since they need it to set
 * one up.
 * @param event The current request.
 * @returns The admin's name, email and second factor.
 */
export default defineEventHandler(async (event): Promise<AdminAccount> => {
  const { user, need, fresh } = await requireAdminSignIn(event);
  setResponseHeader(event, "cache-control", "no-store");
  return {
    name: user.name,
    email: user.email,
    twoFactorEnabled: Boolean(user.twoFactorEnabled),
    need,
    fresh,
  };
});
