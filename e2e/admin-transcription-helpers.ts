import { expect, type APIRequestContext, type Page } from "@playwright/test";

import { redeemDeviceCode, type DeviceCode } from "./admin-device-helpers.ts";
import { expectAccessible } from "./admin-helpers.ts";

/** The temporary Better Auth session returned after approval. */
interface DeviceToken {
  access_token: string;
  token_type: string;
}

/** A newly enrolled transcription worker and its one-time token. */
export interface EnrolledWorker {
  id: string;
  name: string;
  token: string;
}

/**
 * Redeems an approved code, enrolls one worker, and checks both credentials.
 * @param request An unauthenticated API request context.
 * @param code The approved device authorization code.
 * @param name The computer's worker name.
 * @returns The enrolled worker and its one-time token.
 */
export async function enrollDeviceWorker(
  request: APIRequestContext,
  code: DeviceCode,
  name: string,
): Promise<EnrolledWorker> {
  const tokenResponse = await redeemDeviceCode(request, code);
  expect(tokenResponse.status()).toBe(200);
  const deviceToken = (await tokenResponse.json()) as DeviceToken;
  expect(deviceToken.token_type.toLowerCase()).toBe("bearer");
  expect(deviceToken.access_token).toBeTruthy();

  const sessionHeaders = {
    authorization: `Bearer ${deviceToken.access_token}`,
  };
  const enrollment = await request.post("/api/transcription-worker/enroll", {
    headers: sessionHeaders,
    data: { name },
  });
  expect(enrollment.ok()).toBe(true);
  const worker = (await enrollment.json()) as EnrolledWorker;
  expect(worker.name).toBe(name);
  expect(worker.token).toMatch(/^omtw_/u);

  const revoked = await request.get("/api/auth/get-session", {
    headers: sessionHeaders,
  });
  expect(revoked.status()).toBe(200);
  expect(await revoked.json()).toBeNull();
  expect(
    (
      await request.get("/api/transcription-worker/status", {
        headers: sessionHeaders,
      })
    ).status(),
  ).toBe(401);
  const status = await request.get("/api/transcription-worker/status", {
    headers: { authorization: `Bearer ${worker.token}` },
  });
  expect(status.status()).toBe(200);
  expect(await status.json()).toEqual({ id: worker.id, name });
  return worker;
}

/**
 * Checks the transcription page after enrollment without changing the engine.
 * @param page The signed-in admin page.
 * @param name The enrolled worker's name.
 * @param initialEngine The engine selected before enrollment.
 * @returns Nothing.
 */
export async function expectEnrolledWorkerPage(
  page: Page,
  name: string,
  initialEngine: string,
): Promise<void> {
  await page.goto("/admin/transcription");
  await expect(
    page.getByRole("heading", { level: 1, name: "Transcription" }),
  ).toBeVisible();
  await expect(page.getByTestId("setup-command")).toHaveText(
    "uv run --project tools/transcribe-worker omp-transcribe setup",
  );
  await expect(page.locator("main")).toContainText("public YouTube");
  await expect(page.getByRole("button", { name: "Add worker" })).toHaveCount(0);
  await expect(page.getByTestId("worker-token")).toHaveCount(0);
  const row = page
    .getByRole("table", { name: "Transcription workers" })
    .getByRole("row")
    .filter({ hasText: name });
  await expect(row).toBeVisible();
  await expect(row).not.toContainText("Never");
  expect(await page.locator('input[name="engine"]:checked').inputValue()).toBe(
    initialEngine,
  );
  await expectAccessible(page);
}

/** A claimed job checked by the compatibility helper. */
interface ClaimedWorkerJob {
  id: string;
  audioSource: string;
  audioSeconds: number;
  leaseUntil: string;
}

/**
 * Exercises legacy, invalid and updated capability claims for one job.
 * @param request The request context.
 * @param headers The worker authorization header.
 * @returns The Archive job claimed by the updated worker.
 */
async function claimCompatibleJob(
  request: APIRequestContext,
  headers: Record<string, string>,
): Promise<ClaimedWorkerJob> {
  const legacy = await request.post("/api/transcription-worker/jobs/claim", {
    headers,
  });
  expect(legacy.status()).toBe(200);
  expect((await legacy.json()) as { id: string }).toMatchObject({
    id: "e2eWorker",
  });
  const released = await request.post(
    "/api/transcription-worker/jobs/e2eWorker/fail",
    { headers, data: { error: "E2E verifying the updated worker" } },
  );
  expect(released.status()).toBe(200);
  const invalid = await request.post("/api/transcription-worker/jobs/claim", {
    headers,
    data: { capabilities: { audioSources: ["vimeo"] } },
  });
  expect(invalid.status()).toBe(400);
  const claim = await request.post("/api/transcription-worker/jobs/claim", {
    headers,
    data: { capabilities: { audioSources: ["archive", "youtube"] } },
  });
  expect(claim.status()).toBe(200);
  return (await claim.json()) as ClaimedWorkerJob;
}

/**
 * Switches to the worker engine, claims the seeded job, and revokes the worker.
 * @param page The signed-in admin page.
 * @param request An unauthenticated API request context.
 * @param worker The enrolled worker.
 * @returns Nothing.
 */
export async function claimAndRevokeWorker(
  page: Page,
  request: APIRequestContext,
  worker: EnrolledWorker,
): Promise<void> {
  await page.getByLabel("A transcription worker, such as your own Mac").check();
  await page.getByRole("button", { name: "Save engine" }).click();
  await expect(page.getByTestId("transcription-status")).toContainText(
    "New jobs now go to: A transcription worker",
  );

  const headers = { authorization: `Bearer ${worker.token}` };
  const job = await claimCompatibleJob(request, headers);
  expect(job.id).toBe("e2eWorker");
  expect(job.audioSource).toBe("archive");
  expect(job.audioSeconds).toBe(120);
  expect(job.leaseUntil).toBeTruthy();
  const heartbeat = await request.post(
    `/api/transcription-worker/jobs/${job.id}/heartbeat`,
    { headers },
  );
  expect(heartbeat.status()).toBe(200);

  await page.getByRole("button", { name: `Revoke ${worker.name}` }).click();
  await expect(page.getByText("Revoked", { exact: true })).toBeVisible();
  expect(
    (
      await request.get("/api/transcription-worker/status", { headers })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.post("/api/transcription-worker/jobs/claim", { headers })
    ).status(),
  ).toBe(401);
}
