import { mcpResource } from "@pma/auth/mcp";
import { listMcpConnections, type McpConnection } from "@pma/db";

/**
 * The apps this admin has connected to the MCP server.
 * @param event The current request.
 * @returns The server's address and the connections, newest first.
 */
export default defineEventHandler(
  async (event): Promise<{ url: string; connections: McpConnection[] }> => {
    const admin = event.context.admin ?? (await requireAdmin(event));
    setResponseHeader(event, "cache-control", "no-store");
    return {
      url: mcpResource(getRequestURL(event).origin),
      connections: await listMcpConnections(useDb(event), admin.id),
    };
  },
);
