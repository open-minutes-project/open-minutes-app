import { savePluginDraft } from "@pma/db";
import { z } from "zod";

const draftForm = z.strictObject({
  code: z.string().min(1, "Enter the plugin's code").max(1_000_000),
  note: z.string().trim().max(500).optional(),
});

/**
 * Hex SHA-256 of some text.
 * @param text The text.
 * @returns The digest.
 */
async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Saves code as a draft version, after loading it in a sandbox to read the
 * plugin ID and version it declares.
 * @param event The current request.
 * @returns The version's ID.
 */
export default defineEventHandler(
  async (event): Promise<{ id: string; created: boolean }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    const admin = event.context.admin ?? (await requireAdmin(event));
    const pluginId = pluginIdParam(event);
    const parsed = draftForm.safeParse(await readBody(event));
    if (!parsed.success) {
      throw createError({
        statusCode: 422,
        statusMessage: "The draft has problems",
        data: { issues: parsed.error.issues.map((i) => i.message) },
      });
    }
    const { code, note } = parsed.data;
    const summary = await usePluginService(event)
      .describeCode(code)
      .catch(sandboxFailed);
    if (summary.id !== pluginId) {
      throw createError({
        statusCode: 422,
        statusMessage: "The draft has problems",
        data: {
          issues: [
            `The code declares plugin "${summary.id}", not "${pluginId}"`,
          ],
        },
      });
    }
    const saved = await savePluginDraft(useDb(event), {
      pluginId,
      version: summary.version,
      code,
      sha256: await sha256Hex(code),
      note: note === undefined || note === "" ? null : note,
      createdBy: admin.id,
    });
    setResponseStatus(event, saved.created ? 201 : 200);
    return saved;
  },
);
