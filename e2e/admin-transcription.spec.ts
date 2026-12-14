import { expect, test } from "@playwright/test";

import {
  approveDevice,
  denyDeviceCode,
  expectDeviceErrors,
  expectDevicePageAccessible,
  expectPendingDevicePage,
  requestDeviceCode,
  signInThroughDeviceFlow,
  type AdminState,
} from "./admin-device-helpers.ts";
import {
  claimAndRevokeWorker,
  enrollDeviceWorker,
  expectEnrolledWorkerPage,
} from "./admin-transcription-helpers.ts";

const workerName = "Test Mac";

let adminState: AdminState;

test.describe.configure({ mode: "serial" });

test("worker endpoints refuse missing and invalid worker tokens", async ({
  request,
}) => {
  expect((await request.get("/api/transcription-worker/status")).status()).toBe(
    401,
  );
  expect(
    (
      await request.get("/api/transcription-worker/status", {
        headers: { authorization: "Bearer omtw_not-a-token" },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.post("/api/transcription-worker/jobs/claim", {
        headers: { authorization: "Bearer not-a-worker-token" },
      })
    ).status(),
  ).toBe(401);
});

test("an admin approves a device code, enrolls a worker, and revokes it", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const code = await requestDeviceCode(request);
  expect(code.verification_uri).toMatch(/\/admin\/device$/u);
  expect(code.verification_uri_complete).toContain(
    `user_code=${code.user_code}`,
  );
  expect(code.expires_in).toBe(600);
  expect(code.interval).toBe(5);

  expect(
    (
      await request.get(
        `/api/admin/device?user_code=${encodeURIComponent(code.user_code)}`,
      )
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.post("/api/admin/device/approve", {
        data: { userCode: code.user_code },
      })
    ).status(),
  ).toBe(401);

  adminState = await signInThroughDeviceFlow(page, code);
  await expectPendingDevicePage(page, code);
  await expectDevicePageAccessible(page, code);

  const before = await page.request.get("/api/admin/transcription");
  expect(before.ok()).toBe(true);
  const initialEngine = ((await before.json()) as { engine: string }).engine;
  expect(
    (await page.request.get("/api/transcription-worker/status")).status(),
  ).toBe(401);

  await approveDevice(page);
  const worker = await enrollDeviceWorker(request, code, workerName);
  await expectEnrolledWorkerPage(page, workerName, initialEngine);
  try {
    await claimAndRevokeWorker(page, request, worker);
  } finally {
    await page.request.put("/api/admin/transcription/engine", {
      data: { engine: "workers-ai" },
    });
  }
});

test("an admin denies a device code and the worker sees access_denied", async ({
  browser,
  request,
}) => {
  await denyDeviceCode(browser, request, adminState);
});

test("the device page explains unknown, expired, and unsupported codes", async ({
  browser,
}) => {
  await expectDeviceErrors(browser, adminState);
});
