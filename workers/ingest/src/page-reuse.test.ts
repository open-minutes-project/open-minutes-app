import type { PluginFetch } from "@pma/source-sdk";
import { describe, expect, test } from "vitest";

import { reuseLargePage } from "./page-reuse.ts";

const LIST = "https://county.example.gov/ViewPublisher.php?view_id=3";
const MINUTE = 60_000;

/**
 * A wrapped fetch over a fake site, with its request count and clock.
 * @param size Bytes in every response.
 * @param type Their content type.
 * @returns The fetch and its controls.
 */
function site(size: number, type = "text/html; charset=utf-8") {
  const state = { requests: 0, now: 0 };
  const network: PluginFetch = () => {
    state.requests += 1;
    return Promise.resolve(
      new Response("x".repeat(size), { headers: { "content-type": type } }),
    );
  };
  return { state, fetch: reuseLargePage(network, () => state.now) };
}

describe("reuseLargePage", () => {
  test("asks once for a very large page, for ten minutes", async () => {
    const { state, fetch } = site(1_500_000);
    await fetch(LIST);
    state.now = 9 * MINUTE;
    const again = await fetch(LIST);
    expect(state.requests).toBe(1);
    expect(again.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(await again.text()).toHaveLength(1_500_000);
    state.now = 10 * MINUTE;
    await fetch(LIST);
    expect(state.requests).toBe(2);
  });

  test("keeps one page, and only for the same address", async () => {
    const { state, fetch } = site(1_500_000);
    await fetch(LIST);
    await fetch(`${LIST}0`);
    await fetch(LIST);
    expect(state.requests).toBe(3);
  });

  test.each([
    ["ordinary pages", 5000, "text/html"],
    ["documents", 1_500_000, "application/pdf"],
  ])("asks again for %s", async (_, size, type) => {
    const { state, fetch } = site(size, type);
    await fetch(LIST);
    expect(await (await fetch(LIST)).text()).toHaveLength(size);
    expect(state.requests).toBe(2);
  });

  test("never answers a POST", async () => {
    const { state, fetch } = site(1_500_000);
    await fetch(LIST);
    await fetch(LIST, { method: "POST" });
    expect(state.requests).toBe(2);
  });
});
