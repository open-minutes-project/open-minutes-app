import type { PluginFetch } from "@pma/source-sdk";
import { describe, expect, test } from "vitest";

import { createRunLogger } from "./context.ts";
import { createDocumentChecker } from "./documents.ts";
import { viewedFile } from "./google-viewer.ts";

const FILE =
  "https://meetings.example.gov/DocumentViewer.php?file=a.pdf&view=1";
const VIEWER = `https://docs.google.com/gview?url=${encodeURIComponent(FILE)}&embedded=true`;

describe("viewedFile", () => {
  test.each([
    [VIEWER, FILE],
    [VIEWER.replace("gview", "viewer"), FILE],
    [FILE, undefined],
    ["https://docs.google.com/gview?url=file:///etc/hosts", undefined],
    ["https://docs.google.com/document/d/1?url=https://a.gov", undefined],
    ["", undefined],
  ])("%s → %s", (page, file) => {
    expect(viewedFile(page)).toBe(file);
  });
});

const MINUTES = "https://meetings.example.gov/MinutesViewer.php?clip_id=1";

/**
 * The viewer's page, as a fetch that followed the redirect returns it.
 * @returns The response.
 */
function viewerPage(): Response {
  const page = new Response("<html>viewer</html>", {
    headers: { "content-type": "text/html" },
  });
  Object.defineProperty(page, "url", { value: VIEWER });
  return page;
}

test("a link that opens the viewer is fingerprinted as the file it shows", async () => {
  const site = new Map([
    [MINUTES, viewerPage()],
    [
      FILE,
      new Response("%PDF", { headers: { "content-type": "application/pdf" } }),
    ],
  ]);
  const fetch: PluginFetch = (input) =>
    Promise.resolve(site.get(String(input))!);
  const found = await createDocumentChecker({
    fetch,
    log: createRunLogger([]),
  }).download(MINUTES);
  expect(found).toMatchObject({ byteSize: 4, mediaType: "application/pdf" });
});
