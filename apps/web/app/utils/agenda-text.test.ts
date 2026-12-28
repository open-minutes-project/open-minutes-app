import { describe, expect, it } from "vitest";

import { foldsDescription, repeatsTitle } from "./agenda-text";

describe("repeatsTitle", () => {
  const title = "Approval of a Contract with PacNW for Janitorial Services";

  it.each([
    ["the same text", title],
    ["other case and spacing", `  ${title.toUpperCase().replace(" ", "  ")} `],
    ["a closing full stop", `${title}.`],
    ["a file extension", `${title}.pdf`],
    ["an outline number", `III.C.1. ${title}`],
    ["a leading mark", `*${title}`],
    ["nothing at all", " "],
  ])("matches %s", (_, text) => {
    expect(repeatsTitle(title, text)).toBe(true);
  });

  it("matches the title's opening sentence", () => {
    expect(
      repeatsTitle(
        "*Approval of a grant award. Total damage is about $3.2 million.",
        "Approval of a grant award",
      ),
    ).toBe(true);
  });

  it.each([
    ["other text", "Staff report"],
    ["more than the title", `${title}: exhibit A`],
    ["only its first words", "Approval of a Contract"],
    ["a file number", "Z0155-26.pdf"],
  ])("keeps %s", (_, text) => {
    expect(repeatsTitle(title, text)).toBe(false);
  });

  it("doesn't take a word for an outline number", () => {
    expect(repeatsTitle("Appeal", "Civic. Appeal")).toBe(false);
  });
});

describe("foldsDescription", () => {
  it("folds only long text", () => {
    expect(foldsDescription("Total value is $25 for 1 year.")).toBe(false);
    expect(foldsDescription("a".repeat(400))).toBe(true);
  });
});
