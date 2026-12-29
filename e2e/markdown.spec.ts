import { expect, test } from "@playwright/test";

const body = "/bodies/body_01kcfedjc0ehsatgeevxc31dth";
const meeting = "/meetings/meeting_01ma30ev32f53sa6pvbbhawn7c";
const path = meeting + "/work-session-2026-11-12";
const alternate = 'link[rel="alternate"][type="text/markdown"]';

test("a body links to Markdown with local meeting dates and canonical links", async ({
  page,
  request,
}) => {
  await page.goto(body);
  await expect(page.locator(alternate)).toHaveAttribute(
    "href",
    new RegExp(`^${body}/record\\.md(?:\\?year=\\d{4}&month=\\d{1,2})?$`, "u"),
  );
  const result = await request.get(body + "/record.md?year=2026&month=11");
  expect(result.status()).toBe(200);
  expect(result.headers()["content-type"]).toContain("text/markdown");
  const text = await result.text();
  expect(text).toContain("2026-11-12 09:00 America/Los_Angeles");
  expect(text).toContain("https://openminutesproject.org" + path);
  expect(text).not.toMatch(/\/(?:admin|account|review|sign-in)\b/u);
});

test("meeting Markdown preserves agenda order, sources and both transcripts", async ({
  page,
  request,
}) => {
  await page.goto(path);
  await expect(page.locator(alternate)).toHaveAttribute(
    "href",
    meeting + "/record.md",
  );
  const result = await request.get(meeting + "/record.md");
  expect(result.status()).toBe(200);
  expect(result.headers()["content-type"]).toContain("text/markdown");
  const text = await result.text();
  expect(text).toMatch(
    /Transportation plan update.*Budget hearing.*Public comment/su,
  );
  expect(text).toContain("https://example.org/e2e/work-agenda.pdf");
  expect(text).toContain("captions of the plan update");
  expect(text).toContain("Staff will present the plan update.");
  expect(text).toContain("Check quotations against the recording");
  expect(text).toContain("#t-artifact_01ma30ev37fjqbpy4q7jv3cxct-60000");
  expect(text).toContain("#t-artifact_01ma30ev37eqba81wqvevbavwv-120000");
  expect(text).not.toMatch(/\/(?:admin|account|review|sign-in)\b/u);
});

test("missing Markdown records return 404", async ({ request }) => {
  expect((await request.get("/bodies/missing/record.md")).status()).toBe(404);
  expect((await request.get("/meetings/missing/record.md")).status()).toBe(404);
});

test("a transcript cites the same version in search, Markdown and meeting data", async ({
  page,
  request,
}) => {
  const id = "meeting_01m9nx1hnafqv8dves3c34zq0m";
  const version = "artifact_version_01m9nx1hnvfzzzzzzzzzzzzzzz";
  const meetingPath = "/meetings/" + id;
  await page.goto(`/search?q=commissioners&meeting=${id}&type=transcript`);
  const source = page.getByText("Source and version", { exact: true }).first();
  await source.click();
  await expect(page.getByText(version, { exact: false })).toBeVisible();
  const data = await (
    await request.get("/api" + meetingPath + "/transcript")
  ).json();
  expect(data.transcripts[0].provenance).toMatchObject({
    versionId: version,
    origin: "machine",
    model: null,
  });
  const text = await (await request.get(meetingPath + "/record.md")).text();
  expect(text).toContain(`Computer transcript, version ${version}`);
});
