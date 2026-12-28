import { createMcpAuth, type McpAuth, type McpAuthConfig } from "@pma/auth/mcp";
import type { H3Event } from "h3";

/**
 * What MCP sign-in needs from this request.
 * @param event The current request.
 * @returns The database, secret and origin.
 */
export function mcpAuthConfig(event: H3Event): McpAuthConfig {
  const secret = event.context.cloudflare?.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw createError({
      statusCode: 500,
      statusMessage: "Secret `BETTER_AUTH_SECRET` is missing",
    });
  }
  return {
    db: useDb(event),
    secret,
    baseURL: getRequestURL(event).origin,
    validateSchema: import.meta.dev,
    mfaStage: useMfaStage(event),
  };
}

/**
 * Better Auth for MCP sign-in (ADR 0019), apart from `useAuth` so other
 * requests don't pay for it.
 * @param event The current request.
 * @returns The auth instance.
 */
export function useMcpAuth(event: H3Event): McpAuth {
  return createMcpAuth(mcpAuthConfig(event));
}
