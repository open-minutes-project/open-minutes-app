import { afterEach, describe, expect, it, vi } from "vitest";

import {
  LOCAL_DATABASE_ID,
  vendorTunnelId,
} from "../../workers/deploy-settings.ts";

const id = "11111111-2222-4333-8444-555555555555";

/**
 * Reads the ingest Worker's bindings as a command with these variables would.
 * @param env The variables.
 * @returns The bindings.
 */
async function bindingsWith(env: Record<string, string>): Promise<unknown> {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  vi.resetModules();
  const { default: config } =
    await import("../../workers/ingest/cloudflare.config.ts");
  return (config as unknown as { worker: { env: unknown } }).worker.env;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a Worker's config", () => {
  it("names only the local database outside a deploy", async () => {
    const env = await bindingsWith({
      DEPLOY_DATABASE_ID: "",
      DEPLOY_NEW_SECRETS: "",
      VENDOR_TUNNEL_ID: "",
    });
    expect(env).toMatchObject({ DB: { id: LOCAL_DATABASE_ID } });
    expect(env).not.toHaveProperty("VENDOR_TUNNEL");
    expect(JSON.stringify(env)).not.toContain('"secret"');
  });

  it("takes the database, the tunnel and new secrets from the deploy", async () => {
    const env = await bindingsWith({
      DEPLOY_DATABASE_ID: id,
      DEPLOY_NEW_SECRETS: "PUSH_SIGNING_KEY",
      VENDOR_TUNNEL_ID: id,
    });
    expect(env).toMatchObject({
      DB: { id },
      PUSH_SIGNING_KEY: { type: "secret" },
      VENDOR_TUNNEL: { type: "vpc-network", tunnelId: id },
    });
  });

  it("refuses anything that isn't a tunnel ID", () => {
    expect(vendorTunnelId("")).toBeUndefined();
    expect(() => vendorTunnelId("omp-vendor")).toThrow("tunnel ID");
  });
});
