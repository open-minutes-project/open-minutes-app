import { expect, test } from "@playwright/test";

const id = "meeting_01ma30ev32f53sa6pvbbhawn7c";

test("downloaded meetings join to source versions and public transcripts", async ({
  request,
}) => {
  const index = await (await request.get("/v1/downloads")).json();
  expect(index.schemaVersion).toBe(1);
  expect(index.license).toContain("CC BY");
  const part = index.files.find(
    (f: { year: string; first: string; last: string }) =>
      f.year === "2026" && f.first <= id && f.last >= id,
  );
  const url = new URL(part.url);
  const response = await request.get(url.pathname + url.search);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-disposition"]).toContain("attachment;");
  const data = await response.json();
  expect(data.meetings).toHaveLength(part.count);
  const m = data.meetings.find((row: { id: string }) => row.id === id);
  expect(m.bodies[0].id).toBe("body_01kcfedjc0ehsatgeevxc31dth");
  expect(m.records).toHaveLength(5);
  expect(m.agendaItems).toHaveLength(3);
  expect(m.transcripts).toHaveLength(2);
  for (const t of m.transcripts) {
    expect(m.records).toContainEqual(
      expect.objectContaining({ id: t.artifactId, provenance: t.provenance }),
    );
    expect(t.passages[0].url).toContain(m.url + "?transcript=" + t.artifactId);
  }
  expect(JSON.stringify(data)).not.toMatch(
    /"(?:sourceId|extras|audit|email|userId|settings|token|contentHash|press|password|raw)":/u,
  );
  url.searchParams.set("count", "999");
  expect((await request.get(url.pathname + url.search)).status()).toBe(400);
});
