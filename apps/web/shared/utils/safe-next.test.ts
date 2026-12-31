import { describe, expect, it } from "vitest";

import { safeNext, signInPurpose } from "./safe-next.ts";

describe("where to go after signing in", () => {
  it.each([
    "/report?about=meeting_01m9nx1hnafqv8dves3c34zq0m",
    "/press/suggest?about=body_1&url=https%3A%2F%2F127.0.0.1%2F1",
    "/account#suggestions",
  ])("keeps %s", (next) => {
    expect(safeNext(next)).toBe(next);
    expect(safeNext(safeNext(next))).toBe(next);
  });

  it.each([
    undefined,
    "",
    ["/report"],
    "report",
    "https://evil.example/",
    "//evil.example",
    "///evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "/a/..//evil.example",
    "/%2f/evil.example",
    "javascript:alert(1)",
  ])("sends %j to the account page", (next) => {
    expect(safeNext(next)).toBe("/account");
  });
});

describe("what signing in is for", () => {
  it("names forms, favorites, saved items and saved searches only", () => {
    expect(signInPurpose("/report?about=x")).toBe("report a problem");
    expect(signInPurpose("/request-tracking?census=1")).toBe(
      "request tracking",
    );
    expect(signInPurpose("/links/suggest?record=1")).toBe(
      "report a wrong link",
    );
    expect(signInPurpose("/speakers/suggest?transcript=1")).toBe(
      "suggest speakers’ names",
    );
    expect(signInPurpose("/favorites?removed=1")).toBe("see your favorites");
    expect(signInPurpose("/favorites/new")).toBe("see what's new");
    expect(signInPurpose("/bodies/body_1/city-council")).toBe("save favorites");
    expect(signInPurpose("/saved?removed=1")).toBe("see what you saved");
    expect(signInPurpose("/meetings/meeting_1/work-session#t-a-0")).toBe(
      "save meetings and moments",
    );
    expect(signInPurpose("/meetings/meeting_1/suggest")).toBeNull();
    expect(signInPurpose("/searches?removed=1")).toBe(
      "see your saved searches",
    );
    expect(signInPurpose("/search?q=zoning")).toBe("save your search");
    expect(signInPurpose("/account")).toBeNull();
    expect(signInPurpose("/reports")).toBeNull();
  });
});
