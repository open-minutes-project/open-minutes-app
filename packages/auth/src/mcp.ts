/**
 * Sign-in for the admin MCP server (ADR 0019): Better Auth as an OAuth 2.1
 * authorization server whose tokens work only at `/mcp`. Kept apart from
 * `createAuth()` so ordinary requests don't load it, and so its endpoints
 * exist only where `apps/web/server/api/auth` lets them through.
 */
import { cimd } from "@better-auth/cimd";
import { mcp, requireMcpAuth } from "@better-auth/mcp";
import type { Db } from "@pma/db";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { jwt } from "better-auth/plugins";

import {
  authOptions,
  isAdmin,
  type AuthConfig,
  type SessionUser,
} from "./index.ts";
import { jwtSchema, oauthSchema } from "./mcp-schema.ts";

/** The one permission an MCP client asks for: what an admin can do. */
export const MCP_SCOPE = "admin";

/** Where the MCP server answers. */
export const MCP_PATH = "/mcp";

/** The page where an admin approves a client. Sign-in returns to it too. */
export const MCP_CONNECT_PAGE = "/admin/connect";

/**
 * The Better Auth endpoints MCP sign-in needs. The OAuth plugin has many
 * more, some open to anyone signed in (such as creating clients), so the
 * rest stay closed.
 */
export const MCP_AUTH_ENDPOINTS: ReadonlySet<string> = new Set([
  "/api/auth/jwks",
  "/api/auth/oauth2/authorize",
  "/api/auth/oauth2/consent",
  "/api/auth/oauth2/revoke",
  "/api/auth/oauth2/token",
]);

/** Fetches a client's metadata document; tests replace it. */
export type FetchClientMetadata = Parameters<
  typeof cimd
>[0]["fetchClientMetadataResource"];

/** What MCP sign-in needs beyond `AuthConfig`. */
export interface McpAuthConfig extends AuthConfig {
  fetchClientMetadata?: FetchClientMetadata;
}

/**
 * Fetches a client's metadata document from the Worker. Workers' `fetch`
 * only reaches the public internet, so an address can't point it at a
 * private network; redirects are returned, never followed.
 * @param input The document's address.
 * @param init The request options.
 * @returns The response, unfollowed.
 */
const fetchPublic: FetchClientMetadata = (input, init) =>
  fetch(input, { ...init, redirect: "manual" });

/**
 * The address tokens are issued for.
 * @param baseURL The site's origin.
 * @returns The MCP server's full URL.
 */
export function mcpResource(baseURL: string): string {
  return `${baseURL}${MCP_PATH}`;
}

/**
 * Better Auth options for MCP sign-in: the app's own tables and sessions,
 * plus the OAuth server.
 * @param config Database, secret and origin.
 * @returns Options for `betterAuth()`.
 */
export function mcpAuthOptions(config: McpAuthConfig) {
  return {
    ...authOptions(config),
    // Session tokens must not be exchangeable for a signed token.
    disabledPaths: ["/token"],
    plugins: [
      jwt({
        disableSettingJwtHeader: true,
        schema: jwtSchema,
      }),
      mcp({
        loginPage: MCP_CONNECT_PAGE,
        consentPage: MCP_CONNECT_PAGE,
        resource: mcpResource(config.baseURL),
        // `offline_access` lets a client stay connected with refresh tokens.
        scopes: [MCP_SCOPE, "offline_access"],
        // One instance per request (see `createAuth`): remember per process
        // that the resource row exists, not per instance.
        resourceSeedScope: "process",
        schema: oauthSchema,
      }),
      // Clients identify themselves by the address of a document they
      // publish. There's no open registration.
      cimd({
        fetchClientMetadataResource: config.fetchClientMetadata ?? fetchPublic,
        metadataProfile: "mcp-2026-07-28",
        metadataStaleIfError: "24h",
      }),
    ],
  } satisfies BetterAuthOptions;
}

/**
 * Creates the Better Auth instance for MCP sign-in.
 * @param config Database, secret and origin.
 * @returns The auth instance.
 */
export function createMcpAuth(config: McpAuthConfig) {
  return betterAuth(mcpAuthOptions(config));
}

export type McpAuth = ReturnType<typeof createMcpAuth>;

/**
 * Whether an admin's approval of a client still stands.
 * @param db The database.
 * @param clientId The client.
 * @param userId The user.
 * @returns False once either side has disconnected.
 */
async function isConnected(
  db: Db,
  clientId: string,
  userId: string,
): Promise<boolean> {
  const consent = await db
    .selectFrom("auth_oauth_consent")
    .select("id")
    .where("client_id", "=", clientId)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return consent !== undefined;
}

/**
 * Answers an MCP request once its token is checked: signed by us, issued for
 * this address and unexpired. The approval and the person's role are looked
 * up on every call, so disconnecting a client, suspending an admin or
 * changing their role takes effect at once, not when the token expires.
 * @param request The request.
 * @param config Database, secret and origin.
 * @param handler Answers for the admin.
 * @returns The handler's response, or the refusal that tells a client to
 *   sign in.
 */
export function withMcpAdmin(
  request: Request,
  config: McpAuthConfig,
  handler: (admin: SessionUser) => Promise<Response>,
): Promise<Response> {
  const auth = createMcpAuth(config);
  const guard: (request: Request) => Promise<Response> = requireMcpAuth(
    // Our table names make a narrower type than the plugin's parameter.
    auth as unknown as Parameters<typeof requireMcpAuth>[0],
    async (_request, { sub, azp }) => {
      const { internalAdapter } = await auth.$context;
      const [connected, user] = await Promise.all([
        isConnected(config.db, String(azp), String(sub)),
        internalAdapter.findUserById(String(sub)),
      ]);
      // Without a token the guard answers 401, so the client signs in again.
      if (!connected) return await guard(new Request(request.url));
      const admin = user as SessionUser | null;
      if (admin && isAdmin(admin)) return await handler(admin);
      return Response.json(
        {
          jsonrpc: "2.0",
          error: { code: -32_000, message: "Admins only" },
          id: null,
        },
        { status: 403 },
      );
    },
    { resource: mcpResource(config.baseURL), requiredScopes: [MCP_SCOPE] },
  );
  return guard(request);
}
