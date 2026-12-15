import { describe, expect, it } from "vitest";

import { deploymentOrder } from "./wrangler.ts";

describe("deploymentOrder", () => {
  it("updates the web API before the ingest Worker that can queue new audio sources", () => {
    expect(deploymentOrder(true)).toEqual(["web", "ingest"]);
  });

  it("deploys ingest first on an account with no Worker yet so the web binding resolves", () => {
    expect(deploymentOrder(false)).toEqual(["ingest", "web"]);
  });
});
