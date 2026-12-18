import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { openAdminPage } from "./admin-edits-helpers.ts";
import { expectAccessible, signInAsAdmin } from "./admin-helpers.ts";

const availableMeeting =
  "/meetings/meeting_01m9v650qyets935qkefhdyvdf/e2e-transcription-available-2026-12-09";
const retryMeeting =
  "/meetings/meeting_01m9v650r0fjrvprh1e5hf515k/e2e-transcription-retry-2026-12-08";
const activeMeeting =
  "/meetings/meeting_01m9v650r0fwr88dhb0fvs70rg/e2e-transcription-active-2026-12-07";
const noRecordingMeeting =
  "/meetings/meeting_01m9v650r0fhk8k8pdtpw9xzmw/e2e-no-recording-2026-12-06";
const youtubeFallbackMeeting =
  "/meetings/meeting_01m9v650r0fhq8k8pdtpw9xzmw/e2e-transcription-youtube-2026-12-05";
const existingTranscriptMeeting =
  "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03";
const availableApi =
  "/api/admin/meetings/meeting_01m9v650qyets935qkefhdyvdf/transcription";

let adminState: Awaited<ReturnType<BrowserContext["storageState"]>>;

/**
 * Checks the meeting Admin controls for accessibility in one color scheme.
 * @param page The signed-in page.
 * @param colorScheme The emulated device scheme.
 * @returns Nothing.
 */
async function expectMeetingControlsAccessible(
  page: Page,
  colorScheme: "light" | "dark",
): Promise<void> {
  await page.emulateMedia({ colorScheme });
  await page.goto(availableMeeting);
  await expect(page.getByTestId("meeting-transcription")).toBeVisible();
  await expectAccessible(page);
  await page.goto(existingTranscriptMeeting);
  await expect(page.getByTestId("meeting-transcription")).toBeVisible();
  await expectAccessible(page);
}

test.describe.configure({ mode: "serial" });

test("targeted transcription APIs refuse visitors", async ({ request }) => {
  expect((await request.get(availableApi)).status()).toBe(401);
  expect((await request.post(availableApi)).status()).toBe(401);
});

test("an admin sees each meeting's transcript state", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/admin/sign-in", { waitUntil: "networkidle" });
  await signInAsAdmin(page, "/admin");
  adminState = await page.context().storageState();

  await page.goto(availableMeeting);
  await expect(page.getByTestId("meeting-transcription")).toBeVisible();
  await expect(page.getByTestId("request-transcription")).toHaveText(
    "Transcribe recording",
  );

  await page.goto(activeMeeting);
  await expect(page.getByTestId("latest-transcription-request")).toContainText(
    "Queued",
  );
  await expect(page.getByTestId("request-transcription")).toHaveCount(0);

  await page.goto(youtubeFallbackMeeting);
  await expect(page.getByTestId("transcription-unavailable")).toContainText(
    "Choose a transcription worker",
  );
  await expect(page.getByTestId("request-transcription")).toHaveCount(0);

  await page.goto(existingTranscriptMeeting);
  await expect(page.getByTestId("transcript-exists")).toBeVisible();
  await expect(page.getByTestId("request-transcription")).toHaveCount(0);

  await page.goto(noRecordingMeeting);
  await expect(page.getByTestId("transcription-unavailable")).toContainText(
    "No recording of this meeting was found.",
  );
  await expect(page.getByTestId("request-transcription")).toHaveCount(0);
});

test("an admin requests a transcription and cannot duplicate it", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const page = await openAdminPage(browser, adminState);
  await page.goto(availableMeeting);
  await page.getByTestId("request-transcription").click();
  await expect(page.getByTestId("transcription-status")).toContainText(
    "Transcription requested",
  );
  await expect(page.getByTestId("latest-transcription-request")).toContainText(
    "Queued",
  );
  await expect(page.getByTestId("request-transcription")).toHaveCount(0);
  expect((await page.request.post(availableApi)).status()).toBe(409);

  await page.goto("/admin/activity?kind=transcription&status=active");
  await expect(page.getByTestId("activity-runs")).toContainText(
    "E2E Transcription Available",
  );
});

test("an admin can retry a failed transcription", async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openAdminPage(browser, adminState);
  await page.goto(retryMeeting);
  await expect(page.getByTestId("transcription-error")).toContainText(
    "Seeded transcription failure",
  );
  const retry = page.getByRole("button", { name: "Retry transcription" });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.getByTestId("latest-transcription-request")).toContainText(
    "Queued",
  );
  await expect(page.getByTestId("request-transcription")).toHaveCount(0);
});

test("an admin requests an unarchived YouTube recording from the worker engine", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const page = await openAdminPage(browser, adminState);
  await page.request.put("/api/admin/transcription/engine", {
    data: { engine: "worker" },
  });
  try {
    await page.goto(youtubeFallbackMeeting);
    await expect(page.getByTestId("request-transcription")).toHaveText(
      "Transcribe recording",
    );
    await expect(
      page.getByTestId("transcription-youtube-source"),
    ).toContainText("public YouTube audio");
    await page.getByTestId("request-transcription").click();
    await expect(
      page.getByTestId("latest-transcription-request"),
    ).toContainText("Queued");
    await expect(page.getByTestId("request-transcription")).toHaveCount(0);
    expect(
      (
        await page.request.post(
          "/api/admin/meetings/meeting_01m9v650r0fhq8k8pdtpw9xzmw/transcription",
        )
      ).status(),
    ).toBe(409);
  } finally {
    await page.request.put("/api/admin/transcription/engine", {
      data: { engine: "workers-ai" },
    });
  }
});

test("the meeting Admin controls meet WCAG 2.2 AA in both themes", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const page = await openAdminPage(browser, adminState);
  await expectMeetingControlsAccessible(page, "light");
  await expectMeetingControlsAccessible(page, "dark");
});
