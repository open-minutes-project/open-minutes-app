import { createMcpHandler } from "@modelcontextprotocol/server";
import { withMcpAdmin } from "@pma/auth/mcp";

import { createAdminMcpServer } from "../mcp/server.ts";

/**
 * The admin MCP server (ADR 0019), for AI apps an admin has connected. Every
 * request is checked and answered on its own; there are no MCP sessions.
 * @param event The current request.
 * @returns The MCP response, or 401 telling the app where to sign in.
 */
export default defineEventHandler((event) => {
  const request = toWebRequest(event);
  return withMcpAdmin(request, mcpAuthConfig(event), (admin) =>
    createMcpHandler(() =>
      createAdminMcpServer(useAdminApi(event, admin)),
    ).fetch(request),
  );
});
