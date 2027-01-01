import { describe, expect, it } from "vitest";

import { deploymentOrder, webHostnames, workerNames } from "./account.ts";

describe("deploymentOrder", () => {
  it("updates the web API before the ingest Worker that can queue new audio sources", () => {
    expect(deploymentOrder(true)).toEqual(["web", "ingest"]);
  });

  it("deploys ingest first on an account with no Worker yet so the web binding resolves", () => {
    expect(deploymentOrder(false)).toEqual(["ingest", "web"]);
  });
});

it("reads names from the Workers' configs", () => {
  expect(workerNames).toEqual({
    web: "public-meetings",
    ingest: "public-meetings-ingest",
  });
  expect(webHostnames).toContain("openminutesproject.org");
});
