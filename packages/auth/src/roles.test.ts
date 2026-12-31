import { describe, expect, test } from "vitest";

import { abilities, can, roleOf, type Action } from "./roles.ts";

const everyone: Record<string, { role: string } | null> = {
  public: null,
  reader: { role: "reader" },
  contributor: { role: "contributor" },
  admin: { role: "admin" },
};

describe("can", () => {
  test.each<[Action, string[]]>([
    ["alerts:manage", ["reader", "contributor", "admin"]],
    ["favorites:manage", ["reader", "contributor", "admin"]],
    ["saved:manage", ["reader", "contributor", "admin"]],
    ["searches:manage", ["reader", "contributor", "admin"]],
    ["tracking:request", ["reader", "contributor", "admin"]],
    ["report", ["reader", "contributor", "admin"]],
    ["contributor:request", ["reader"]],
    ["suggest:speakers", ["reader", "contributor", "admin"]],
    ["suggest:link", ["reader", "contributor", "admin"]],
    ["propose", ["contributor", "admin"]],
    ["edit", ["admin"]],
    ["review", ["admin"]],
    ["people:manage", ["admin"]],
    ["admin:tools", ["admin"]],
  ])("%s is allowed for %j", (action, roles) => {
    const allowed = Object.entries(everyone)
      .filter(([, user]) => can(user, action))
      .map(([name]) => name);
    expect(allowed).toEqual(roles);
  });

  test("a suspended admin can do nothing", () => {
    const user = { role: "admin", suspendedAt: "2026-12-13T00:00:00Z" };
    expect(roleOf(user)).toBe("public");
    expect(abilities(user)).toEqual([]);
  });

  test("the old default role, or anything unknown, is a reader", () => {
    expect(roleOf({ role: "user" })).toBe("reader");
    expect(roleOf({ role: "superuser" })).toBe("reader");
  });
});
