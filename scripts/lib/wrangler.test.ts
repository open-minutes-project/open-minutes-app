import { describe, expect, it } from "vitest";

import { deploymentOrder, vendorTunnelConfig } from "./wrangler.ts";

describe("deploymentOrder", () => {
  it("updates the web API before the ingest Worker that can queue new audio sources", () => {
    expect(deploymentOrder(true)).toEqual(["web", "ingest"]);
  });

  it("deploys ingest first on an account with no Worker yet so the web binding resolves", () => {
    expect(deploymentOrder(false)).toEqual(["ingest", "web"]);
  });
});

describe("vendorTunnelConfig", () => {
  it("binds the tunnel only when its ID is set", () => {
    const id = "00000000-0000-4000-8000-000000000000";
    expect(vendorTunnelConfig("")).toEqual({});
    expect(vendorTunnelConfig(id)).toEqual({
      vpc_networks: [{ binding: "VENDOR_TUNNEL", tunnel_id: id }],
    });
  });

  it("refuses anything that isn't a tunnel ID", () => {
    expect(() => vendorTunnelConfig("omp-vendor")).toThrow("tunnel ID");
  });
});
