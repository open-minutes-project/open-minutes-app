import {
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

import { e2eAdmin } from "../playwright.config.ts";
import { openAdminPage } from "./admin-edits-helpers.ts";
import { expectAccessible } from "./admin-helpers.ts";

/** The CLI's fixed Better Auth client ID. */
export const WORKER_CLIENT_ID = "open-minutes-transcription-worker";

/** RFC 8628's device code grant type. */
export const DEVICE_GRANT_TYPE = "urn:ietf:params:oauth:grant-type:device_code";

/** The browser device authorization response. */
export interface DeviceCode {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
}

/** A saved admin browser session. */
export type AdminState = Awaited<ReturnType<BrowserContext["storageState"]>>;

/**
 * Starts a device authorization request as the worker CLI does.
 * @param request An unauthenticated API request context.
 * @returns The device and user codes.
 */
export async function requestDeviceCode(
  request: APIRequestContext,
): Promise<DeviceCode> {
  const response = await request.post("/api/auth/device/code", {
    data: { client_id: WORKER_CLIENT_ID },
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as DeviceCode;
}

/**
 * Polls the device token endpoint with the CLI's grant.
 * @param request An unauthenticated API request context.
 * @param code The device authorization code.
 * @returns The token response.
 */
export async function redeemDeviceCode(
  request: APIRequestContext,
  code: DeviceCode,
): Promise<Awaited<ReturnType<APIRequestContext["post"]>>> {
  return await request.post("/api/auth/device/token", {
    data: {
      grant_type: DEVICE_GRANT_TYPE,
      device_code: code.device_code,
      client_id: WORKER_CLIENT_ID,
    },
  });
}

/**
 * Checks that signed-out callers cannot verify, approve, or deny a code.
 * @param request An unauthenticated API request context.
 * @param code The device authorization code.
 * @returns Nothing.
 */
export async function expectDeviceApisRequireAdmin(
  request: APIRequestContext,
  code: DeviceCode,
): Promise<void> {
  const query = `/api/admin/device?user_code=${encodeURIComponent(code.user_code)}`;
  expect((await request.get(query)).status()).toBe(401);
  expect(
    (
      await request.post("/api/admin/device/approve", {
        data: { userCode: code.user_code },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.post("/api/admin/device/deny", {
        data: { userCode: code.user_code },
      })
    ).status(),
  ).toBe(401);
}

/**
 * Follows the CLI's verification URL through admin sign-in and back to it.
 * @param page A signed-out browser page.
 * @param code The device authorization code.
 * @returns The signed-in browser's storage state.
 */
export async function signInThroughDeviceFlow(
  page: Page,
  code: DeviceCode,
): Promise<AdminState> {
  await page.goto(code.verification_uri_complete, { waitUntil: "networkidle" });
  await expect(page).toHaveURL(/\/admin\/sign-in\?/u);
  expect(new URL(page.url()).searchParams.get("next")).toBe(
    `/admin/device?user_code=${code.user_code}`,
  );
  await page.getByLabel("Email").fill(e2eAdmin.email);
  await page.getByLabel("Password").fill(e2eAdmin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(
    (url) =>
      url.pathname === "/admin/device" &&
      url.searchParams.get("user_code") === code.user_code,
  );
  return await page.context().storageState();
}

/**
 * Checks the pending request details and safety warning.
 * @param page The signed-in admin page.
 * @param code The device authorization code.
 * @returns Nothing.
 */
export async function expectPendingDevicePage(
  page: Page,
  code: DeviceCode,
): Promise<void> {
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Approve a transcription worker",
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Open Minutes transcription worker", { exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("device-code")).toHaveText(code.user_code);
  await expect(
    page.getByText(
      "Approve only a code from a command you just ran on your own computer.",
      { exact: true },
    ),
  ).toBeVisible();
}

/**
 * Runs axe on the pending device page in both device color schemes.
 * @param page The signed-in admin page.
 * @param code The device authorization code.
 * @returns Nothing.
 */
export async function expectDevicePageAccessible(
  page: Page,
  code: DeviceCode,
): Promise<void> {
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await expect(page.getByTestId("device-code")).toHaveText(code.user_code);
  await expectAccessible(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(page.getByTestId("device-code")).toHaveText(code.user_code);
  await expectAccessible(page);
  await page.emulateMedia({ colorScheme: "light" });
}

/**
 * Approves a pending request and checks the processed state on reload.
 * @param page The signed-in admin page.
 * @returns Nothing.
 */
export async function approveDevice(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByTestId("device-status")).toContainText(
    "Worker approved",
  );
  await expect(
    page.getByRole("button", { name: "Approve", exact: true }),
  ).toHaveCount(0);
  await page.reload();
  await expect(
    page.locator('[data-testid="device-status"], [data-testid="device-error"]'),
  ).toContainText(/approved|processed/iu);
  await expect(
    page.getByRole("button", { name: "Approve", exact: true }),
  ).toHaveCount(0);
}

/**
 * Denies a fresh request through the browser and checks what the CLI sees.
 * @param browser The Playwright browser.
 * @param request An unauthenticated API request context.
 * @param adminState The saved admin browser session.
 * @returns Nothing.
 */
export async function denyDeviceCode(
  browser: Browser,
  request: APIRequestContext,
  adminState: AdminState,
): Promise<void> {
  const code = await requestDeviceCode(request);
  const page = await openAdminPage(browser, adminState);
  // Wait for Nuxt to hydrate, or the click lands before Deny does anything.
  await page.goto(code.verification_uri_complete, { waitUntil: "networkidle" });
  await expect(page.getByTestId("device-code")).toHaveText(code.user_code);
  await page.getByRole("button", { name: "Deny", exact: true }).click();
  await expect(page.getByTestId("device-status")).toContainText(
    "Worker denied",
  );
  await expect(
    page.getByRole("button", { name: "Deny", exact: true }),
  ).toHaveCount(0);
  await page.reload();
  await expect(
    page.locator('[data-testid="device-status"], [data-testid="device-error"]'),
  ).toContainText(/denied|processed/iu);
  await expect(
    page.getByRole("button", { name: "Approve", exact: true }),
  ).toHaveCount(0);

  const tokenResponse = await redeemDeviceCode(request, code);
  expect(tokenResponse.status()).toBe(400);
  expect(((await tokenResponse.json()) as { error: string }).error).toBe(
    "access_denied",
  );
  await page.context().close();
}

/**
 * Checks the clear errors shown for unknown, expired, and unsupported codes.
 * @param browser The Playwright browser.
 * @param adminState The saved admin browser session.
 * @returns Nothing.
 */
export async function expectDeviceErrors(
  browser: Browser,
  adminState: AdminState,
): Promise<void> {
  const page = await openAdminPage(browser, adminState);
  const approve = page.getByRole("button", { name: "Approve", exact: true });

  await page.goto("/admin/device?user_code=INVALID");
  await expect(page.getByTestId("device-error")).toContainText(
    /valid|unknown|no such|not found/iu,
  );
  await expect(approve).toHaveCount(0);

  await page.goto("/admin/device?user_code=EXPIRED");
  await expect(page.getByTestId("device-error")).toContainText(/expired/iu);
  await expect(approve).toHaveCount(0);

  await page.goto("/admin/device?user_code=UNKNOWN");
  await expect(page.getByTestId("device-error")).toContainText(
    /client|worker|supported/iu,
  );
  await expect(approve).toHaveCount(0);

  await page.goto("/admin/device", { waitUntil: "networkidle" });
  const input = page.getByLabel("Code shown by the worker");
  await input.fill("EXPIRED");
  await expect(input).toHaveValue("EXPIRED");
  await Promise.all([
    page.waitForURL((url) => url.searchParams.get("user_code") === "EXPIRED"),
    page.getByRole("button", { name: "Check code" }).click(),
  ]);
  await expect(page.getByTestId("device-error")).toContainText(/expired/iu);
  await page.context().close();
}
