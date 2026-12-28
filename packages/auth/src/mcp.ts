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
  type MfaStage,
  type SessionUser,
} from "./index.ts";
import { jwtSchema, oauthSchema } from "./mcp-schema.ts";
import { CLOSED_AUTH_PATHS } from "./second-factor.ts";

/**
 * What a connection may be allowed to do (ADR 0025), one OAuth scope each.
 * The first is all an app gets unless the admin allows more. The last four
 * only let it ask for changes; each change still needs an approval.
 */
export const MCP_ACCESS = [
  /** What any visitor can read. */
  "research",
  /** The state of sources, imports and transcription, without details. */
  "operations",
  /** Settings, logs and error messages. */
  "diagnostics",
  /** What people have asked for and reported. */
  "review",
  /** Look-ups that contact a government's meeting website. */
  "vendors",
  /** Edit what the site publishes, and decide review items. */
  "publish",
  /** Set up places, sources and channels. */
  "sources",
  /** Start, stop and schedule background work. */
  "jobs",
  /** Delete or replace things for good. */
  "destructive",
] as const;

export type McpAccess = (typeof MCP_ACCESS)[number];

/** What every connection has. */
export const MCP_DEFAULT_ACCESS: McpAccess = "research";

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
  /** Whether admins must have a second factor (ADR 0024). */
  mfaStage: MfaStage;
}

/** Who a request is from: the admin, their app, and what it may do. */
export interface McpCaller {
  admin: SessionUser;
  clientId: string;
  access: ReadonlySet<McpAccess>;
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
    disabledPaths: [...CLOSED_AUTH_PATHS, "/token"],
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
        scopes: [...MCP_ACCESS, "offline_access"],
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
 * What an admin allowed a client, read afresh on every call.
 * @param db The database.
 * @param clientId The client.
 * @param userId The admin.
 * @returns The scopes, and whether the admin has a second factor; undefined
 *   once either side has disconnected.
 */
async function currentGrant(db: Db, clientId: string, userId: string) {
  const row = await db
    .selectFrom("auth_oauth_consent as c")
    .innerJoin("auth_user as u", "u.id", "c.user_id")
    .select(["c.scopes", "u.two_factor_enabled"])
    .where("c.client_id", "=", clientId)
    .where("c.user_id", "=", userId)
    .executeTakeFirst();
  return (
    row && {
      scopes: JSON.parse(row.scopes) as string[],
      enrolled: Boolean(row.two_factor_enabled),
    }
  );
}

/**
 * A refusal in the protocol's shape.
 * @param message Why.
 * @returns A 403 response.
 */
function forbidden(message: string): Response {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32_000, message }, id: null },
    { status: 403 },
  );
}

/**
 * Answers an MCP request once its token is checked: signed by us, issued for
 * this address and unexpired. The approval, what it allows, and the person's
 * role and second factor are looked up on every call, so disconnecting a
 * client, suspending an admin or changing their role takes effect at once,
 * not when the token expires.
 * @param request The request.
 * @param config Database, secret, origin and rollout stage.
 * @param handler Answers for the caller.
 * @returns The handler's response, or the refusal that tells a client to
 *   sign in.
 */
export function withMcpAdmin(
  request: Request,
  config: McpAuthConfig,
  handler: (caller: McpCaller) => Promise<Response>,
): Promise<Response> {
  const auth = createMcpAuth(config);
  const guard: (request: Request) => Promise<Response> = requireMcpAuth(
    // Our table names make a narrower type than the plugin's parameter.
    auth as unknown as Parameters<typeof requireMcpAuth>[0],
    async (_request, { sub, azp, scope }) => {
      const clientId = String(azp);
      const { internalAdapter } = await auth.$context;
      const [grant, user] = await Promise.all([
        currentGrant(config.db, clientId, String(sub)),
        internalAdapter.findUserById(String(sub)),
      ]);
      // Without a token the guard answers 401, so the client signs in again.
      if (!grant) return await guard(new Request(request.url));
      const admin = user as SessionUser | null;
      if (!admin || !isAdmin(admin)) return forbidden("Admins only");
      if (config.mfaStage === "required" && !grant.enrolled) {
        return forbidden("Set up a second factor on the site first");
      }
      const held = new Set(String(scope).split(" "));
      const access = new Set(
        MCP_ACCESS.filter((a) => held.has(a) && grant.scopes.includes(a)),
      );
      return await handler({ admin, clientId, access });
    },
    {
      resource: mcpResource(config.baseURL),
      requiredScopes: [MCP_DEFAULT_ACCESS],
      // Apps ask for what the challenge names, and an admin can only allow
      // what was asked for. The approval page starts with the default alone.
      challengeScopes: MCP_ACCESS,
    },
  );
  return guard(request);
}
