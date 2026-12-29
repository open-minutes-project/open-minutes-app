// cspell:ignore unstub
import type { SessionUser } from "@pma/auth";
import type { H3Event } from "h3";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  requireAdmin,
  requireAdminInPerson,
  requireCan,
  requireFreshAdmin,
  type SignIn,
} from "./auth.ts";

beforeEach(() => {
  // Nitro's auto-import.
  vi.stubGlobal("createError", (problem: object) =>
    Object.assign(new Error("refused"), problem),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * A request from someone.
 * @param role Their role.
 * @param more What else is true of them.
 * @returns The request.
 */
function from(
  role: string,
  more: Partial<SignIn> & { suspended?: boolean } = {},
): H3Event {
  const { suspended, ...signIn } = more;
  const suspendedAt = suspended ? "2026-12-28T00:00:00.000Z" : null;
  return {
    context: {
      signIn: {
        user: { id: "u", role, suspendedAt } as SessionUser,
        need: null,
        fresh: false,
        ...signIn,
      },
    },
  } as unknown as H3Event;
}

const anonymous = { context: { signIn: null } } as unknown as H3Event;

/** Who's asking, then the answer from each guard: 0 lets them in. */
const cases = [
  ["a visitor", anonymous, 401, 401, 401, 401],
  ["a reader", from("reader"), 403, 403, 403, 403],
  ["a contributor", from("contributor"), 403, 403, 403, 0],
  [
    "a suspended admin",
    from("admin", { suspended: true, fresh: true }),
    403,
    403,
    403,
    403,
  ],
  [
    "an admin who must enroll",
    from("admin", { need: "enroll", fresh: true }),
    403,
    403,
    403,
    403,
  ],
  [
    "an admin who only gave a password",
    from("admin", { need: "verify" }),
    403,
    403,
    403,
    403,
  ],
  ["a verified admin", from("admin"), 0, 0, 403, 0],
  ["an admin with a recent code", from("admin", { fresh: true }), 0, 0, 0, 0],
  [
    "an app acting for an admin",
    from("admin", { delegated: true, fresh: true }),
    0,
    403,
    403,
    0,
  ],
] as const;

/**
 * Runs a guard.
 * @param guard Its promise.
 * @returns The status it refused with, or 0.
 */
function statusOf(guard: Promise<unknown>): Promise<number> {
  return guard.then(
    () => 0,
    (error: { statusCode: number }) => error.statusCode,
  );
}

describe("who each guard lets in", () => {
  test.each(cases)("%s", async (_who, event, admin, person, fresh, propose) => {
    expect(
      await Promise.all([
        statusOf(requireAdmin(event)),
        statusOf(requireAdminInPerson(event)),
        statusOf(requireFreshAdmin(event)),
        statusOf(requireCan(event, "propose")),
      ]),
    ).toEqual([admin, person, fresh, propose]);
  });

  test("a refusal says what the admin has to do", async () => {
    await expect(
      requireAdmin(from("admin", { need: "enroll" })),
    ).rejects.toMatchObject({ data: { need: "enroll" } });
    await expect(requireFreshAdmin(from("admin"))).rejects.toMatchObject({
      data: { need: "fresh" },
    });
  });
});
