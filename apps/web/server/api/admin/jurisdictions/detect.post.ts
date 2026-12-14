import { z } from "zod";

const detectForm = z.strictObject({
  url: z.url("Enter the platform's address"),
});

/**
 * Finds the plugins that read a meeting platform's address, with the
 * settings each proposes. Plugins only look at the address; nothing is
 * fetched.
 * @param event The current request.
 * @returns The matches, possibly none.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{ pluginId: string; config: Record<string, unknown> }[]> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    const parsed = detectForm.safeParse(await readBody(event));
    if (!parsed.success) {
      throw createError({
        statusCode: 422,
        statusMessage: "Enter the platform's address",
        data: { issues: ["Enter the platform's full address, with https://"] },
      });
    }
    return await usePluginService(event)
      .detect(parsed.data.url)
      .catch(sandboxFailed);
  },
);
