import {
  confirmSubscription,
  getMeta,
  requestSubscription,
  setMeta,
} from "@pma/db";
import { memorySender, type MemorySender } from "@pma/email";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Mailer } from "./alerts.ts";
import { NOTICES_THROUGH, sendNotices } from "./notices.ts";
import { runImport } from "./run.ts";
import {
  BODIES,
  createHarness,
  DECEMBER,
  type Harness,
} from "./test-harness.ts";

let h: Harness;
let sender: MemorySender;
let mailer: Mailer;

beforeEach(async () => {
  h = await createHarness();
  sender = memorySender();
  mailer = {
    sender,
    from: { email: "meetings@example.org", name: "Open Minutes Project" },
    siteUrl: "https://example.org",
  };
});

afterEach(async () => {
  await h.dispose();
});

/**
 * Subscribes and confirms an address.
 * @param email The address.
 * @param bodyId The body.
 * @returns The unsubscribe token.
 */
async function subscribe(email: string, bodyId: string): Promise<string> {
  const result = await requestSubscription(h.db, { email, bodyId, now: h.now });
  if (result.action !== "send") throw new Error("expected a send");
  await confirmSubscription(h.db, result.token, h.now);
  return result.token;
}

/**
 * Imports December, stamping every new row an hour before the fixture's now
 * so the notice window doesn't depend on the real clock.
 */
async function importDecember(): Promise<void> {
  await runImport(h.deps(), {
    sourceId: h.sourceId,
    trigger: "schedule",
    range: DECEMBER,
  });
  const created = new Date(Date.parse(h.now) - 3_600_000).toISOString();
  await h.db.updateTable("meeting").set({ created_at: created }).execute();
  await h.db.updateTable("artifact").set({ created_at: created }).execute();
}

describe("sendNotices", () => {
  it("only sets the watermark the first time", async () => {
    await subscribe("a@example.org", BODIES.council);
    await importDecember();
    expect(await sendNotices(h.db, mailer, h.now)).toBe(0);
    expect(await getMeta(h.db, NOTICES_THROUGH)).toBe(h.now);
  });

  it("emails each subscriber once about new meetings and documents", async () => {
    const token = await subscribe("a@example.org", BODIES.council);
    await subscribe("b@example.org", BODIES.planning);
    await requestSubscription(h.db, {
      email: "unconfirmed@example.org",
      bodyId: BODIES.council,
      now: h.now,
    });
    const before = new Date(Date.parse(h.now) - 7_200_000).toISOString();
    await setMeta(h.db, NOTICES_THROUGH, before);
    await importDecember();

    const sent = await sendNotices(h.db, mailer, h.now);
    expect(sent).toBe(sender.sent.length);
    const toA = sender.sent.filter((e) => e.to === "a@example.org");
    expect(toA).toHaveLength(1);
    expect(toA[0]?.subject).toMatch(/^City Council, .+: new meeting; agenda/u);
    expect(toA[0]?.headers?.["List-Unsubscribe"]).toBe(
      `<https://example.org/subscriptions/unsubscribe?token=${token}>`,
    );
    expect(sender.sent.map((e) => e.to)).not.toContain(
      "unconfirmed@example.org",
    );

    expect(await sendNotices(h.db, mailer, h.now)).toBe(0);
    const log = await h.db
      .selectFrom("email_send")
      .select("kind")
      .distinct()
      .execute();
    expect(log).toStrictEqual([{ kind: "notice" }]);
  });
});
