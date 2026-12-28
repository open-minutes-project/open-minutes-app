// cspell:ignore unstub
import type { SessionUser } from "@pma/auth";
import type { H3Event } from "h3";
import { afterEach, expect, test, vi } from "vitest";

import { useAdminApi } from "./mcp-api.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("calls the API over HTTPS on this host, so the site doesn't redirect it", async () => {
  const localFetch = vi.fn<(path: string, init: object) => Promise<Response>>(
    () => Promise.resolve(Response.json({ ok: true })),
  );
  // Nitro's auto-imports.
  vi.stubGlobal("useNitroApp", () => ({ localFetch }));
  vi.stubGlobal(
    "getRequestURL",
    () => new URL("https://openminutesproject.org/mcp"),
  );
  const event = { context: {} } as H3Event;
  const api = useAdminApi(event, {
    user: { id: "admin" } as SessionUser,
    need: null,
    fresh: false,
    delegated: true,
  });
  await api({ path: "/api/admin/sources", query: { page: 2, q: undefined } });
  expect(localFetch).toHaveBeenCalledWith(
    "/api/admin/sources?page=2",
    // Nitro only treats exactly "https" as secure, not "https:".
    expect.objectContaining({
      host: "openminutesproject.org",
      protocol: "https",
    }),
  );
});
