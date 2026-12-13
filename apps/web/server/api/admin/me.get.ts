/**
 * The signed-in admin, for the admin pages' header.
 * @param event The current request.
 * @returns The admin's name, email, and whether a second factor is on.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{ name: string; email: string; twoFactorEnabled: boolean }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    const admin = event.context.admin ?? (await requireAdmin(event));
    return {
      name: admin.name,
      email: admin.email,
      twoFactorEnabled: Boolean(admin.twoFactorEnabled),
    };
  },
);
