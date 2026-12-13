import { pluginIdPattern } from "@pma/db";
import type { PluginServiceRpc } from "@pma/plugins";
import type { H3Event } from "h3";

/**
 * The ingest Worker's plugin sandbox service, for the admin plugin editor.
 * @param event The current request.
 * @returns The service.
 */
export function usePluginService(event: H3Event): PluginServiceRpc {
  const service = event.context.cloudflare?.env.INGEST;
  if (!service) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "Plugin sandboxes aren't available here: the ingest Worker isn't running",
    });
  }
  return service;
}

/**
 * The plugin ID in the route, checked.
 * @param event The current request.
 * @returns The plugin ID.
 */
export function pluginIdParam(event: H3Event): string {
  const id = getRouterParam(event, "id") ?? "";
  if (!pluginIdPattern.test(id)) {
    throw createError({ statusCode: 404, statusMessage: "No such plugin" });
  }
  return id;
}

/**
 * Turns a sandbox failure into a 422 the editor can show.
 * @param error What the service threw.
 * @returns Never.
 */
export function sandboxFailed(error: unknown): never {
  throw createError({
    statusCode: 422,
    statusMessage: "The plugin code didn't run",
    data: { issues: [error instanceof Error ? error.message : String(error)] },
  });
}
