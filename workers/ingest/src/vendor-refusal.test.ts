import { memorySender, type MemorySender } from "@pma/email";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Mailer } from "./alerts.ts";
import { createHarness, type Harness } from "./test-harness.ts";
import { stopRefusedSource } from "./vendor-refusal.ts";
import { setVendorTunnel } from "./vendor-tunnel.ts";

const METRO = "https://webapi.legistar.com/v1/oregonmetro/events?$top=1000";
const refused = [{ message: `HttpError: GET ${METRO} returned 403` }];

let h: Harness;
let sender: MemorySender;
let mailer: Mailer;

beforeEach(async () => {
  h = await createHarness();
  sender = memorySender();
  mailer = {
    sender,
    from: { email: "alerts@example.org", name: "Open Minutes Project" },
    siteUrl: "https://example.org",
  };
  setVendorTunnel({ fetch: () => Promise.reject(new Error("unused")) });
  await h.db
    .insertInto("auth_user")
    .values({
      id: "owner",
      name: "Owner",
      email: "owner@example.org",
      role: "admin",
      created_at: h.now,
      updated_at: h.now,
    })
    .execute();
});

afterEach(async () => {
  setVendorTunnel(undefined);
  await h.dispose();
});

/**
 * Whether the source is still on.
 * @returns 1 or 0.
 */
async function enabled(): Promise<number> {
  const row = await h.db
    .selectFrom("source")
    .select("enabled")
    .where("id", "=", h.sourceId)
    .executeTakeFirstOrThrow();
  return row.enabled;
}

describe("stopRefusedSource", () => {
  it("turns the source off and emails the admins once", async () => {
    for (const expected of [true, false]) {
      expect(
        // oxlint-disable-next-line no-await-in-loop -- one after the other
        await stopRefusedSource(h.db, mailer, h.sourceId, refused, h.now),
      ).toBe(expected);
    }
    expect(await enabled()).toBe(0);
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]).toMatchObject({
      to: ["owner@example.org"],
      subject: "Turned off: Example city was refused",
    });
    expect(sender.sent[0]?.text).toContain(METRO);
  });

  it.each([
    ["another failure", `HttpError: GET ${METRO} returned 500`],
    ["a refusal elsewhere", "HttpError: GET https://example.gov/ returned 403"],
    ["a sleeping computer", "Couldn't reach webapi.legistar.com"],
  ])("leaves the source on after %s", async (_, message) => {
    await stopRefusedSource(h.db, mailer, h.sourceId, [{ message }], h.now);
    expect(await enabled()).toBe(1);
    expect(sender.sent).toHaveLength(0);
  });

  it("does nothing while the tunnel is off", async () => {
    setVendorTunnel(undefined);
    await stopRefusedSource(h.db, mailer, h.sourceId, refused, h.now);
    expect(await enabled()).toBe(1);
  });
});
