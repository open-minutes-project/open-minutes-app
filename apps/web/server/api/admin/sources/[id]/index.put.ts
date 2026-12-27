import { buildAuditEvent, getSourceDetail } from "@pma/db";

/**
 * Save the submitted tab. A paused source can only be resumed in Settings
 * using a current revision and its real body mappings.
 * @param event The current admin request.
 * @returns The source's ID.
 */
export default defineEventHandler(async (event): Promise<{ id: string }> => {
  const admin = event.context.admin ?? (await requireAdmin(event));
  const id = getRouterParam(event, "id") ?? "";
  const db = useDb(event);
  const current = await getSourceDetail(db, id);
  if (!current) {
    throw createError({ statusCode: 404, statusMessage: "No such source" });
  }
  const { editVersion } = current;
  const section = getHeader(event, "x-source-section");
  if (section !== "mappings" && section !== "settings") staleSource();
  if (getHeader(event, "if-match") !== `"${editVersion}"`) staleSource();
  const input = await readSourceInput(
    event,
    section === "settings" ? current : undefined,
  );
  if (section === "mappings" && input.enabled !== current.enabled)
    staleSource();
  const audit =
    input.enabled === current.enabled
      ? []
      : [
          buildAuditEvent(db, {
            actor: actorOf(admin),
            action: input.enabled ? "source.resume" : "source.pause",
            targetId: id,
            now: new Date().toISOString(),
          }),
        ];
  return {
    id: await saveSource(event, input, id, audit, { section, editVersion }),
  };
});
