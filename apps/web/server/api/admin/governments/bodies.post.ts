import type { BodiesResult } from "@pma/plugins";
import { z } from "zod";

const bodiesForm = z.strictObject({
  pluginId: z.string().min(1),
  config: z.string(),
});

/**
 * Asks a plugin for its platform's bodies, with some settings. This reads
 * the platform, through the polite fetch.
 * @param event The current request.
 * @returns The bodies and tenant, or the plugin's error.
 */
export default defineEventHandler(async (event): Promise<BodiesResult> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  const parsed = bodiesForm.safeParse(await readBody(event));
  if (!parsed.success) {
    throw createError({ statusCode: 422, statusMessage: "Choose a plugin" });
  }
  const config = JSON.parse(
    await checkConfig(event, parsed.data.pluginId, parsed.data.config),
  ) as unknown;
  return await usePluginService(event)
    .listBodies(parsed.data.pluginId, config)
    .catch(sandboxFailed);
});
