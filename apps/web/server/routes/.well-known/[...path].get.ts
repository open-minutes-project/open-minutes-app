/**
 * The documents that tell an MCP client how to sign in (ADR 0019):
 * `oauth-protected-resource` and `oauth-authorization-server`. Better Auth
 * answers 404 for anything else.
 * @param event The current request.
 * @returns The document.
 */
export default defineEventHandler((event) =>
  useMcpAuth(event).handler(toWebRequest(event)),
);
