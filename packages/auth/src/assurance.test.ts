import { describe, expect, test } from "vitest";

import {
  assuranceNeed,
  isFresh,
  mfaStage,
  type AssuredUser,
  type SessionProof,
} from "./assurance.ts";

const now = new Date("2026-12-28T12:00:00.000Z");

/**
 * A time before now.
 * @param minutes How long before.
 * @returns ISO 8601.
 */
function ago(minutes: number): string {
  return new Date(now.getTime() - minutes * 60_000).toISOString();
}

const admin: AssuredUser = { role: "admin", twoFactorEnabled: true };
const unenrolled: AssuredUser = { role: "admin", twoFactorEnabled: false };
const password: SessionProof = { createdAt: ago(5) };
const verified: SessionProof = { createdAt: ago(5), mfaVerifiedAt: ago(5) };

describe("the rollout stage", () => {
  test("anything but `enroll` means required", () => {
    expect(mfaStage("enroll")).toBe("enroll");
    expect(mfaStage("required")).toBe("required");
    expect(mfaStage("Enroll")).toBe("required");
    expect(mfaStage()).toBe("required");
  });
});

describe("what a session still needs", () => {
  test.each([
    ["a reader", { role: "reader" }, password, null],
    ["a contributor", { role: "contributor" }, password, null],
    [
      "a suspended admin, who has no role left",
      { ...admin, suspendedAt: ago(1) },
      password,
      null,
    ],
    ["an unenrolled admin", unenrolled, password, "enroll"],
    ["an enrolled admin with only a password", admin, password, "verify"],
    ["a verified admin", admin, verified, null],
    [
      "a verified admin after 12 hours",
      admin,
      { createdAt: ago(12 * 60), mfaVerifiedAt: ago(1) },
      "sign-in",
    ],
    [
      "a session verified before the factor was removed",
      unenrolled,
      verified,
      "enroll",
    ],
  ] as const)("%s", (_who, user, session, need) => {
    expect(assuranceNeed(user, session, "required", now)).toBe(need);
  });

  test("while enrolling is optional, only an enrolled admin owes a code", () => {
    expect(assuranceNeed(unenrolled, password, "enroll", now)).toBeNull();
    expect(assuranceNeed(admin, password, "enroll", now)).toBe("verify");
  });
});

describe("a recent code", () => {
  test("lasts ten minutes, and a time in the future doesn't count", () => {
    const at = (mfaVerifiedAt: string) =>
      isFresh(admin, { createdAt: ago(60), mfaVerifiedAt }, "required", now);
    expect(at(ago(9))).toBe(true);
    expect(at(ago(10))).toBe(false);
    expect(at(ago(-5))).toBe(false);
  });

  test("isn't asked of an admin with no factor until it's required", () => {
    expect(isFresh(unenrolled, password, "enroll", now)).toBe(true);
    expect(isFresh(unenrolled, password, "required", now)).toBe(false);
  });

  test("for anyone but an admin, is having signed in within ten minutes", () => {
    const reader = { role: "reader" };
    const within = isFresh(reader, { createdAt: ago(9) }, "required", now);
    const after = isFresh(reader, { createdAt: ago(10) }, "required", now);
    expect([within, after]).toEqual([true, false]);
  });
});
