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

test("two minutes of a selected recording keep the original citation links", async ({
  request,
}) => {
  const route = `/v1/meetings/${meeting}/transcript?artifactId=${artifact}`;
  const full = await (await request.get(route)).json();
  const excerpt = await (
    await request.get(route + "&start=130000&end=250000")
  ).json();
  expect(excerpt).toMatchObject({
    artifactId: artifact,
    total: 2,
    range: { start: 130000, end: 250000 },
    provenance: full.provenance,
    speakers: full.speakers,
  });
  expect(excerpt.passages).toEqual(full.passages.slice(1));
  expect(excerpt.passages[0]).toMatchObject({
    start: 120000,
    url: expect.stringContaining(`#t-${artifact}-120000`),
    recordingUrl: "https://www.youtube.com/watch?v=e2eVideoTwo&t=120s",
  });
  const empty = await request.get(route + "&start=60000&end=120000");
  expect(await empty.json()).toMatchObject({ total: 0, passages: [] });
  const other = await request.get(
    `/v1/meetings/${meeting}/transcript?start=60000&end=120000`,
  );
  expect((await other.json()).passages[0].recordingUrl).toContain(
    "e2eVideoOne",
  );
});

test("invalid transcript offsets return a client error", async ({
  request,
}) => {
  const responses = await Promise.all(
    [
      "start=0",
      "end=1",
      "start=-1&end=1",
      "start=1&end=1",
      "start=2&end=1",
      "start=1.5&end=2",
      "start=0&end=600001",
      "start=9007199254740992&end=9007199254740994",
    ].map((query) =>
      request.get(`/v1/meetings/${meeting}/transcript?${query}`),
    ),
  );
  for (const response of responses) expect(response.status()).toBe(400);
});
