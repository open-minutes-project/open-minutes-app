import { expect, test } from "vitest";

import { apiDocs } from "../../shared/utils/api-docs.ts";
import { markdownBlocks } from "./markdown-blocks.ts";

test("reads headings, paragraphs, lists, code and links", () => {
  expect(
    markdownBlocks(
      "# Title\n\nSee [the index](/v1/downloads) first.\n\n## Routes\n\n- one\n- two\n\nExample:\n    GET /v1/",
    ),
  ).toEqual([
    {
      kind: "paragraph",
      spans: [
        { text: "See " },
        { text: "the index", href: "/v1/downloads" },
        { text: " first." },
      ],
    },
    { kind: "heading", spans: [{ text: "Routes" }] },
    { kind: "list", items: [[{ text: "one" }], [{ text: "two" }]] },
    { kind: "paragraph", spans: [{ text: "Example:" }] },
    { kind: "code", text: "GET /v1/" },
  ]);
});

test("shows the API documentation without leftover Markdown", () => {
  const blocks = markdownBlocks(apiDocs("https://example.org"));
  expect(blocks.filter((b) => b.kind === "heading").length).toBeGreaterThan(4);
  const shown = JSON.stringify(blocks.filter((b) => b.kind !== "code"));
  expect(shown).not.toMatch(/\]\(|"#|"- /u);
});
