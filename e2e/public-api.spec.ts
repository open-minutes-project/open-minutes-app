import { expect, test } from "@playwright/test";

const meeting = "meeting_01ma30ev32f53sa6pvbbhawn7c";
const artifact = "artifact_01ma30ev37eqba81wqvevbavwv";
const body = "body_01kcfedjc0ehsatgeevxc31dth";

test("anonymous search finds a citable passage with the same source as its meeting", async ({
  request,
}) => {
  const docs = await request.get("/v1/");
  expect(await docs.text()).toContain("CC BY");
  const result = await request.get(
    `/v1/search?q=transportation&type=transcript&meeting=${meeting}`,
  );
  expect(result.status()).toBe(200);
  const group = (await result.json()).groups[0];
  expect(group.meeting.id).toBe(meeting);
  const hit = group.results[0];
  expect(hit).toMatchObject({ id: artifact, start: 180000 });
  const detail = await request.get(`/v1/meetings/${meeting}`);
  expect((await detail.json()).records).toContainEqual(
    expect.objectContaining({ id: artifact, provenance: hit.provenance }),
  );
  const transcript = await request.get(
    `/v1/meetings/${meeting}/transcript?artifactId=${hit.id}`,
  );
  const data = await transcript.json();
  expect(data.passages).toContainEqual(
    expect.objectContaining({
      url: hit.url,
      start: hit.start,
      text: expect.stringContaining("transportation plan"),
    }),
  );
  const url = new URL(hit.url);
  const page = await request.get(url.pathname + url.search);
  expect(await page.text()).toContain(`id="${url.hash.slice(1)}"`);
  for (const response of [group, await detail.json(), data])
    expect(JSON.stringify(response)).not.toMatch(
      /"(?:sourceId|extras|audit|email|userId|settings|token|contentHash)":/u,
    );
});

test("public lookup lists bodies, meetings and coverage", async ({
  request,
}) => {
  const detail = await (await request.get(`/v1/bodies/${body}`)).json();
  expect(detail.id).toBe(body);
  const responses = await Promise.all(
    [
      "jurisdictions",
      "bodies",
      `jurisdictions/${detail.jurisdiction.id}`,
      `bodies/${body}/meetings`,
      `bodies/${body}/coverage?year=2026`,
    ].map((path) => request.get("/v1/" + path)),
  );
  for (const response of responses) expect(response.status()).toBe(200);
  expect((await responses[0]!.json()).rows.length).toBeLessThanOrEqual(25);
  expect((await responses[3]!.json()).rows).toContainEqual(
    expect.objectContaining({ id: meeting }),
  );
});

test("invalid filters, private routes and writes cannot return research data", async ({
  request,
}) => {
  const statuses = await Promise.all(
    [
      "search?q=test&from=2026-02-30",
      "search?q=test&unknown=1",
      "bodies?page=0",
      "jurisdictions?page=501",
      "meetings/bad",
      "admin",
      "account",
    ].map((path) => request.get("/v1/" + path)),
  );
  expect(statuses.map((r) => r.status())).toEqual([
    400, 400, 400, 400, 404, 404, 404,
  ]);
  expect((await request.post("/v1/search?q=bridge")).status()).toBe(405);
});
