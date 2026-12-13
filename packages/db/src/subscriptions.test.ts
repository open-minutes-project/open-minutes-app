import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  confirmedSubscribers,
  confirmSubscription,
  findSubscription,
  markConfirmationSent,
  purgeUnconfirmed,
  requestSubscription,
  subscriptionCounts,
  unsubscribe,
  type Db,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";
const t0 = "2026-12-12T10:00:00.000Z";
const later = (minutes: number) =>
  new Date(Date.parse(t0) + minutes * 60_000).toISOString();

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
});

afterAll(async () => {
  await dispose();
});

/**
 * Signs up, expecting a confirmation to be due.
 * @param email The address.
 * @param now The time.
 * @returns The token.
 */
async function signUp(email: string, now: string): Promise<string> {
  const result = await requestSubscription(db, { email, bodyId: bcc, now });
  if (result.action !== "send") throw new Error(`no send: ${result.reason}`);
  return result.token;
}

describe("subscriptions", () => {
  let token = "";

  test("a sign-up waits for confirmation and isn't resent within the hour", async () => {
    token = await signUp(" Someone@Example.org ", t0);
    await markConfirmationSent(db, token, t0);
    expect(await confirmedSubscribers(db, bcc)).toStrictEqual([]);
    expect(
      await requestSubscription(db, {
        email: "someone@example.org",
        bodyId: bcc,
        now: later(5),
      }),
    ).toStrictEqual({ action: "none", reason: "recently-sent" });
    expect(await signUp("someone@example.org", later(61))).toBe(token);
  });

  test("confirming adds the subscriber; signing up again sends nothing", async () => {
    expect(await confirmSubscription(db, token, later(62))).toMatchObject({
      id: bcc,
      confirmed: true,
    });
    expect(await confirmedSubscribers(db, bcc)).toStrictEqual([
      { email: "someone@example.org", token },
    ]);
    expect(
      await requestSubscription(db, {
        email: "someone@example.org",
        bodyId: bcc,
        now: later(200),
      }),
    ).toStrictEqual({ action: "none", reason: "confirmed" });
    expect(await subscriptionCounts(db)).toStrictEqual({
      confirmed: 1,
      pending: 0,
    });
  });

  test("unsubscribing deletes the row", async () => {
    expect(await unsubscribe(db, token)).toMatchObject({ id: bcc });
    expect(await findSubscription(db, token)).toBeUndefined();
    expect(await unsubscribe(db, token)).toBeUndefined();
  });
});

describe("subscriptions, edge cases", () => {
  test("rejects unknown bodies and purges stale sign-ups", async () => {
    expect(
      await requestSubscription(db, {
        email: "a@example.org",
        bodyId: "body_nope",
        now: t0,
      }),
    ).toStrictEqual({ action: "none", reason: "no-body" });
    const pending = await signUp("b@example.org", t0);
    await purgeUnconfirmed(db, later(60 * 24 * 8));
    expect(await findSubscription(db, pending)).toBeUndefined();
  });
});
