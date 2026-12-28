// cspell:ignore nendobj nstartxref
import examplePlugin from "@pma/source-example";
import type { SourcePlugin } from "@pma/source-sdk";
import { afterEach, beforeEach, expect, test } from "vitest";

import { runImport } from "./run.ts";
import {
  createHarness,
  DECEMBER,
  serveDocument,
  type Harness,
} from "./test-harness.ts";
import { RECHECK_MS } from "./upsert-versions.ts";

const MINUTES = "https://meetings.example.gov/files/2026-12-01-minutes.pdf";

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});

afterEach(async () => {
  await h.dispose();
});

/**
 * Makes a one-page PDF.
 * @param lines Its lines of text.
 * @returns The file.
 */
function pdf(lines: string[]): string {
  const text = lines.map((l) => `(${l}) Tj T*`).join(" ");
  const page = `BT /F1 12 Tf 14 TL 72 720 Td ${text} ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${page.length} >>\nstream\n${page}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let file = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const at = file.length;
    file += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(at).padStart(10, "0")} 00000 n \n`;
  });
  const size = objects.length + 1;
  return `${file}xref\n0 ${size}\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${file.length}\n%%EOF`;
}

/**
 * Imports December and lists who its documents name.
 * @param at When it runs.
 * @param plugins Plugins to run with, if not the example plugin.
 * @returns Names, titles and who presided.
 */
async function officialsAfterImport(
  at: string,
  plugins?: SourcePlugin<unknown>[],
) {
  await runImport(
    { ...h.deps(plugins), now: () => new Date(at) },
    { sourceId: h.sourceId, trigger: "manual", range: DECEMBER },
  );
  return await h.db
    .selectFrom("document_official")
    .select(["name", "title", "presided"])
    .orderBy("name")
    .execute();
}

test("an import saves the officials minutes name, and corrects them", async () => {
  serveDocument(
    h,
    MINUTES,
    pdf(["Mayor Rosa Delgado", "Councilor Omar Haddad", "Priya Raman spoke."]),
  );
  expect(await officialsAfterImport(h.now)).toEqual([
    { name: "Omar Haddad", title: "Councilor", presided: 0 },
    { name: "Rosa Delgado", title: "Mayor", presided: 0 },
  ]);
  serveDocument(
    h,
    MINUTES,
    pdf(["Councilor June Whitlock", "Councilor Whitlock presided."]),
  );
  const later = new Date(Date.parse(h.now) + RECHECK_MS).toISOString();
  expect(await officialsAfterImport(later)).toEqual([
    { name: "June Whitlock", title: "Councilor", presided: 1 },
  ]);
});

test("an import reads minutes and agendas the plugin gives as text", async () => {
  const plugin = examplePlugin as SourcePlugin<unknown>;
  const text = "<p>Mayor Rosa Delgado</p><p>Priya Raman spoke.</p>";
  const withText: SourcePlugin<unknown> = {
    ...plugin,
    async getMeeting(ctx, ref) {
      const { meeting, raw } = await plugin.getMeeting(ctx, ref);
      for (const a of meeting.artifacts.filter((x) => x.url === MINUTES)) {
        a.inline = { mediaType: "text/html", text };
      }
      return { meeting, raw };
    },
  };
  const officials = await officialsAfterImport(h.now, [withText]);
  expect(officials).toEqual([
    { name: "Rosa Delgado", title: "Mayor", presided: 0 },
  ]);
});
