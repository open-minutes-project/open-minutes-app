import { memorySender, type MemorySender } from "@pma/email";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { alertAfterRun, type AlertMailer } from "./alerts.ts";
import { runImport, type ImportDeps } from "./run.ts";
import { createHarness, DECEMBER, type Harness } from "./test-harness.ts";

let h: Harness;
let sender: MemorySender;
let deps: ImportDeps;
let mailer: AlertMailer;

beforeEach(async () => {
  h = await createHarness();
  sender = memorySender();
  let tick = Date.parse(h.now);
  deps = {
    ...h.deps(),
    // Each run a minute later, so runs sort by start time.
    now: () => new Date((tick += 60_000)),
  };
  mailer = {
    sender,
    from: { email: "alerts@example.org", name: "Open Minutes Project" },
    siteUrl: "https://example.org",
  };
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
  await h.dispose();
});

/** Runs a scheduled import of December, then checks alerts. */
async function importDecember(): Promise<void> {
  const summary = await runImport(deps, {
    sourceId: h.sourceId,
    trigger: "schedule",
    range: DECEMBER,
  });
  await alertAfterRun(h.db, mailer, summary.runId, h.now);
}

/**
 * Imports several times in a row.
 * @param times How many runs.
 */
async function importTimes(times: number): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    // oxlint-disable-next-line no-await-in-loop -- runs are sequential
    await importDecember();
  }
}

describe("failure alerts", () => {
  it("emails the admins once after three failed runs, then once when fixed", async () => {
    const saved = new Map(h.responses);
    h.responses.clear();
    await importTimes(5);
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]).toMatchObject({
      to: ["owner@example.org"],
      subject: "Source failing: Example city",
    });
    expect(sender.sent[0]?.text).toContain(
      `https://example.org/admin/sources/${h.sourceId}`,
    );

    for (const [url, response] of saved) h.responses.set(url, response);
    await importDecember();
    expect(sender.sent.map((e) => e.subject)).toStrictEqual([
      "Source failing: Example city",
      "Fixed: Example city is importing again",
    ]);
    const log = await h.db.selectFrom("email_send").selectAll().execute();
    expect(log.map((e) => [e.kind, e.status, e.recipients])).toStrictEqual([
      ["alert", "sent", 1],
      ["alert", "sent", 1],
    ]);
  });
});

describe("failure alerts, failed sends", () => {
  it("retries an alert whose email failed, and logs the failure", async () => {
    h.responses.clear();
    sender.failure = Object.assign(new Error("not onboarded"), {
      code: "E_SENDER_DOMAIN_NOT_CONFIGURED",
    });
    await importTimes(3);
    sender.failure = null;
    await importDecember();
    await importDecember();
    expect(sender.sent).toHaveLength(1);
    const log = await h.db
      .selectFrom("email_send")
      .select(["status", "error"])
      .orderBy("sent_at")
      .execute();
    expect(log).toStrictEqual([
      {
        status: "failed",
        error: "E_SENDER_DOMAIN_NOT_CONFIGURED: not onboarded",
      },
      { status: "sent", error: null },
    ]);
  });
});
