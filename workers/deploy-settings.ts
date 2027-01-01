/**
 * What differs between your own computer and a deploy. `scripts/deploy.ts`
 * sets these variables; both `cloudflare.config.ts` files read them from here.
 */

/** The environment. The Workers' own types don't include Node's `process`. */
const { env } = (
  globalThis as unknown as {
    process: { env: Record<string, string | undefined> };
  }
).process;

/**
 * The database's ID on your own computer. `cf` finds databases by ID, and a
 * deploy that used this one would fail rather than reach production's.
 */
export const LOCAL_DATABASE_ID = "00000000-0000-4000-8000-000000000001";

/** The database's ID, which a deploy looks up by name. */
export const databaseId = env.DEPLOY_DATABASE_ID || LOCAL_DATABASE_ID;

/**
 * Secrets this deploy uploads because the Worker has none yet. `cf` uploads
 * only the secrets a config names, and refuses to deploy without one it names,
 * so the config names them just this once. The Worker keeps those it has.
 */
export const newSecrets = (env.DEPLOY_NEW_SECRETS ?? "")
  .split(",")
  .filter(Boolean);

/**
 * Checks the ID of the vendor tunnel (ADR 0023).
 * @param id The `VENDOR_TUNNEL_ID` variable, if set.
 * @returns It, or undefined to deploy with no tunnel, which sends every request
 *   directly.
 */
export function vendorTunnelId(id: string | undefined): string | undefined {
  if (!id) return undefined;
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(id)) {
    throw new Error("VENDOR_TUNNEL_ID isn't a tunnel ID (a UUID)");
  }
  return id;
}

/** The vendor tunnel the ingest Worker binds, if any. */
export const tunnelId = vendorTunnelId(env.VENDOR_TUNNEL_ID);
