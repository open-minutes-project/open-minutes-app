import { expect, test } from "@playwright/test";

import { expectAccessible, signInAsAdmin } from "./admin-helpers.ts";

test("the worker API refuses requests without a worker token", async ({
  request,
}) => {
  const res = await request.post("/api/transcription-worker/jobs/claim", {
    headers: { authorization: "Bearer omtw_not-a-token" },
  });
  expect(res.status()).toBe(401);
});

test("an admin picks the engine and adds a worker that can ask for jobs", async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  await signInAsAdmin(page, "/admin/transcription");
  await expect(
    page.getByRole("heading", { level: 1, name: "Transcription" }),
  ).toBeVisible();
  await expectAccessible(page);

  await page.getByLabel("A transcription worker, such as your own Mac").check();
  await page.getByRole("button", { name: "Save engine" }).click();
  await expect(page.getByTestId("transcription-status")).toContainText(
    "New jobs now go to: A transcription worker",
  );

  await page.getByLabel("Computer's name").fill("Test Mac");
  await page.getByRole("button", { name: "Add worker" }).click();
  const token = (
    await page.getByTestId("worker-token").locator("code").last().textContent()
  )?.trim();
  expect(token).toMatch(/^omtw_/u);
  await expectAccessible(page);

  const claim = await request.post("/api/transcription-worker/jobs/claim", {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(claim.status()).toBe(204);

  await page.getByRole("button", { name: "Revoke Test Mac" }).click();
  await expect(page.getByText("Revoked", { exact: true })).toBeVisible();
  const refused = await request.post("/api/transcription-worker/jobs/claim", {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(refused.status()).toBe(401);

  // Put the engine back for other specs.
  await page.getByLabel("Whisper on Cloudflare Workers AI").check();
  await page.getByRole("button", { name: "Save engine" }).click();
  await expect(page.getByTestId("transcription-status")).toContainText(
    "Whisper",
  );
});
