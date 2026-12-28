import { describe, expect, it } from "vitest";

import { linkSite, sharedSite } from "./document-links";

describe("sharedSite", () => {
  it("names the one site several links are on", () => {
    expect(
      sharedSite(["https://www.example.org/a", "https://example.org/b"]),
    ).toBe("example.org");
  });

  it("names none for a single link, several sites or bad addresses", () => {
    expect(sharedSite(["https://example.org/a"])).toBeNull();
    expect(
      sharedSite(["https://example.org/a", "https://docs.example.org/b"]),
    ).toBeNull();
    expect(sharedSite(["", "not a link"])).toBeNull();
  });
});

describe("linkSite", () => {
  it("leaves out www.", () => {
    expect(linkSite("https://www.example.org/a")).toBe("example.org");
  });
});
