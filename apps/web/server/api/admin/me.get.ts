/**
 * The signed-in admin, for the admin pages' header.
 * @param event The current request.
 * @returns The admin's name and email.
 */
export default defineEventHandler(
  async (event): Promise<{ name: string; email: string }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    const admin = event.context.admin ?? (await requireAdmin(event));
    return { name: admin.name, email: admin.email };
  },
);
