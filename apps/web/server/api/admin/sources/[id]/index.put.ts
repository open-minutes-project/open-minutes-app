import { buildAuditEvent, parseTypeId } from "@pma/db";

/**
 * Replaces a source's settings and body mappings. Its settings must pass the
 * plugin's `configSchema`. Turning a source off or on is audited, so the
 * Schedule page can say who paused it.
 * @param event The current request; `id` is a source TypeID.
 * @returns The source's ID.
 */
export default defineEventHandler(async (event): Promise<{ id: string }> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  const admin = event.context.admin ?? (await requireAdmin(event));
  const id = getRouterParam(event, "id") ?? "";
  const db = useDb(event);
  const existing =
    parseTypeId(id, "source") &&
    (await db
      .selectFrom("source")
      .select(["id", "enabled"])
      .where("id", "=", id)
      .executeTakeFirst());
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: "No such source" });
  }
  const input = await readSourceInput(event);
  if (getHeader(event, "x-source-section") === "mappings") {
    if (input.enabled !== (existing.enabled === 1)) {
      throw createError({
        statusCode: 409,
        statusMessage: "Source status changed",
        data: {
          issues: ["The source was changed. Refresh before saving mappings."],
        },
      });
    }
    return { id: await saveSource(event, input, id, [], true) };
  }
  const audit =
    input.enabled === (existing.enabled === 1)
      ? []
      : [
          buildAuditEvent(db, {
            actor: actorOf(admin),
            action: input.enabled ? "source.resume" : "source.pause",
            targetId: id,
            now: new Date().toISOString(),
          }),
        ];
  return { id: await saveSource(event, input, id, audit) };
});
