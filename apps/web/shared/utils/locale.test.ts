import { describe, expect, it } from "vitest";

import { pickLocale } from "./locale.ts";

describe("pickLocale", () => {
  it("takes the most preferred supported language", () => {
    expect(pickLocale("en-GB,en;q=0.9")).toBe("en-GB");
    expect(pickLocale("fr;q=0.5, de-DE")).toBe("de-DE");
  });

  it("falls back to en-US for missing, wildcard or invalid headers", () => {
    expect(pickLocale(null)).toBe("en-US");
    expect(pickLocale("")).toBe("en-US");
    expect(pickLocale("*")).toBe("en-US");
    expect(pickLocale("not a tag!!")).toBe("en-US");
  });
});
