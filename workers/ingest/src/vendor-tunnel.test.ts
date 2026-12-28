import type { PluginFetch } from "@pma/source-sdk";
import { describe, expect, it, vi } from "vitest";

import { createTunnelFetch, usesTunnel } from "./vendor-tunnel.ts";

const EVENTS = "https://webapi.legistar.com/v1/oregonmetro/events";
const AGENDA = "https://oregonmetro.legistar1.com/oregonmetro/a.pdf";

/**
 * A redirect.
 * @param location Where to.
 * @returns The response.
 */
function redirectTo(location: string): Response {
  return new Response(null, { status: 302, headers: { location } });
}

/**
 * Builds a tunnel fetch over stub networks.
 * @param answers What the tunnel answers, in order.
 * @returns The fetch and both stubs.
 */
function setUp(...answers: Response[]) {
  const tunnel = vi.fn<typeof fetch>();
  for (const answer of answers) tunnel.mockResolvedValueOnce(answer);
  const direct = vi.fn<PluginFetch>(() =>
    Promise.resolve(new Response("direct")),
  );
  const fetch = createTunnelFetch(
    () => ({ fetch: tunnel }) as unknown as Fetcher,
    direct,
  );
  return { fetch, tunnel, direct };
}

describe("usesTunnel", () => {
  it.each([
    [EVENTS, true],
    ["https://webapi.legistar.com/robots.txt", true],
    ["https://oregonmetro.legistar.com/Calendar.aspx", true],
    [AGENDA, true],
    ["https://webapi.legistar.com/v1/seattle/events", false],
    ["https://webapi.legistar.com/v1/oregonmetro/../seattle/events", false],
    ["https://seattle.legistar.com/Calendar.aspx", false],
    ["https://oregonmetro.legistar.com.example.org/", false],
    ["https://oregoncityor.api.civicclerk.com/v1/Events", false],
    ["http://webapi.legistar.com/v1/oregonmetro/events", false],
    ["https://webapi.legistar.com:8443/v1/oregonmetro/events", false],
    ["https://user@oregonmetro.legistar.com/", false],
    ["https://192.168.1.1/", false],
    ["http://localhost:3000/", false],
  ])("%s → %s", (url, expected) => {
    expect(usesTunnel(new URL(url))).toBe(expected);
  });

  it("allows only reads", () => {
    expect(usesTunnel(new URL(EVENTS), "head")).toBe(true);
    expect(usesTunnel(new URL(EVENTS), "POST")).toBe(false);
  });
});

describe("createTunnelFetch", () => {
  it("sends listed URLs through the tunnel, headers included", async () => {
    const { fetch, tunnel, direct } = setUp(new Response("tunneled"));
    const headers = { "user-agent": "OpenMinutes/1.0" };
    const response = await fetch(EVENTS, { headers });
    expect(await response.text()).toBe("tunneled");
    expect(tunnel).toHaveBeenCalledWith(EVENTS, {
      headers,
      redirect: "manual",
    });
    expect(direct).not.toHaveBeenCalled();
  });

  it("sends everything else directly", async () => {
    const { fetch, tunnel } = setUp();
    const response = await fetch("https://example.gov/");
    expect(await response.text()).toBe("direct");
    expect(tunnel).not.toHaveBeenCalled();
  });

  it("sends everything directly when the tunnel is off", async () => {
    const direct = vi.fn<PluginFetch>(() =>
      Promise.resolve(new Response("direct")),
    );
    // oxlint-disable-next-line no-useless-undefined -- no tunnel
    const fetch = createTunnelFetch(() => undefined, direct);
    expect(await (await fetch(EVENTS)).text()).toBe("direct");
  });
});

describe("redirects through the tunnel", () => {
  it("never sends a redirect elsewhere through the tunnel", async () => {
    const { fetch, tunnel, direct } = setUp(redirectTo("http://192.168.1.1/"));
    await fetch(AGENDA);
    expect(tunnel).toHaveBeenCalledTimes(1);
    expect(direct).toHaveBeenCalledWith("http://192.168.1.1/", {});
  });

  it("follows a redirect to another listed URL", async () => {
    const { fetch, tunnel } = setUp(
      redirectTo("/oregonmetro/b.pdf"),
      new Response("b"),
    );
    expect(await (await fetch(AGENDA)).text()).toBe("b");
    expect(tunnel.mock.calls[1]?.[0]).toBe(
      "https://oregonmetro.legistar1.com/oregonmetro/b.pdf",
    );
  });

  it("gives up on a redirect loop", async () => {
    const loop = Array.from({ length: 6 }, () => redirectTo(AGENDA));
    const { fetch } = setUp(...loop);
    await expect(fetch(AGENDA)).rejects.toThrow("Too many redirects");
  });

  it("doesn't fall back to a direct request when the tunnel is down", async () => {
    const { fetch, tunnel, direct } = setUp();
    tunnel.mockRejectedValueOnce(new Error("no connection"));
    await expect(fetch(EVENTS)).rejects.toThrow(
      "Couldn't reach webapi.legistar.com through the vendor tunnel",
    );
    expect(direct).not.toHaveBeenCalled();
  });
});
