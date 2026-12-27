/**
 * Names the app asking to connect, for the approval page.
 * @param event The current request; `client_id` in the query.
 * @returns The name the app gives itself, which nobody has checked.
 */
export default defineEventHandler(
  async (event): Promise<{ name: string | null }> => {
    if (!event.context.admin) await requireAdmin(event);
    const client = await useDb(event)
      .selectFrom("auth_oauth_client")
      .select("name")
      .where("client_id", "=", String(getQuery(event).client_id ?? ""))
      .executeTakeFirst();
    if (!client) {
      throw createError({ statusCode: 404, statusMessage: "No such app" });
    }
    return client;
  },
);
