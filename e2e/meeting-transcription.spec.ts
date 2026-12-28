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
const unlabeledMeeting =
  "/meetings/meeting_01m9v650r0fhr8k8pdtpw9xzmw/e2e-transcript-without-labels-2026-12-04";
const labeledMeeting =
  "/meetings/meeting_01m9v650r0fhs8k8pdtpw9xzmw/e2e-transcript-with-labels-2026-12-04";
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

/**
 * Answers the browser's request for unlabeled transcripts with one body. A
 * seeded body's transcripts would show up in other specs' lists.
 * @param page The page.
 * @returns Nothing.
 */
async function mockUnlabeledBody(page: Page): Promise<void> {
  await page.route("**/api/admin/transcription/unlabeled", (route) =>
    route.fulfill({
      json: {
        workerReady: true,
        bodies: [
          {
            id: "body_01m9nvzyrnf25txmsjrdjbrec4",
            name: "Board of County Commissioners",
            jurisdiction: "Clackamas County",
            recordings: 174,
            active: 0,
            audioSeconds: 900_000,
            unknownLength: 3,
          },
        ],
      },
    }),
  );
}

test.describe.configure({ mode: "serial" });

test("targeted transcription APIs refuse visitors", async ({ request }) => {
  expect((await request.get(availableApi)).status()).toBe(401);
  expect((await request.post(availableApi)).status()).toBe(401);
  const unlabeled = "/api/admin/transcription/unlabeled";
  expect((await request.get(unlabeled)).status()).toBe(401);
  const redo = "/api/admin/transcription/redo";
  expect((await request.post(redo, { data: {} })).status()).toBe(401);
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

test("an admin redoes a transcript with speaker labels, once", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const page = await openAdminPage(browser, adminState);
  await page.goto(existingTranscriptMeeting);
  await expect(page.getByTestId("meeting-transcription")).toBeVisible();
  await expect(page.getByTestId("redo-with-labels")).toHaveCount(0);

  await page.goto(unlabeledMeeting);
  await expect(page.getByTestId("redo-explanation")).toContainText(
    "replaces the text",
  );
  await expectAccessible(page);
  await page.getByTestId("redo-with-labels").click();
  await expect(page.getByTestId("transcription-status")).toContainText(
    "Redo requested",
  );
  await expect(page.getByTestId("latest-transcription-request")).toContainText(
    "Waiting for a transcription worker",
  );
  await expect(page.getByTestId("redo-with-labels")).toHaveCount(0);

  const redo = "/api/admin/transcription/redo";
  const meetingId = "meeting_01m9v650r0fhr8k8pdtpw9xzmw";
  const again = await page.request.post(redo, { data: { meetingId } });
  expect(again.status()).toBe(409);
  const unscoped = await page.request.post(redo, { data: {} });
  expect(unscoped.status()).toBe(422);
});

test("an admin confirms before redoing a labeled transcript", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const page = await openAdminPage(browser, adminState);
  await page.goto(labeledMeeting);
  await expect(page.getByTestId("redo-with-labels")).toHaveCount(0);
  await expect(page.getByTestId("redo-explanation")).toContainText(
    "names people confirmed are lost",
  );

  const redo = "/api/admin/transcription/redo";
  const meetingId = "meeting_01m9v650r0fhs8k8pdtpw9xzmw";
  const unasked = await page.request.post(redo, { data: { meetingId } });
  expect(unasked.status()).toBe(409);
  const body = { bodyId: "body_01m9nvzyrnf25txmsjrdjbrec4", again: true };
  const wholeBody = await page.request.post(redo, { data: body });
  expect(wholeBody.status()).toBe(422);

  await page.getByTestId("redo-again").click();
  await page.emulateMedia({ colorScheme: "light" });
  await expectAccessible(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectAccessible(page);
  await page.getByRole("button", { name: "Yes, redo it" }).click();
  await expect(page.getByTestId("transcription-status")).toContainText(
    "Redo requested",
  );
  await expect(page.getByTestId("redo-again")).toHaveCount(0);
});

test("an admin confirms before redoing a whole public body", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const page = await openAdminPage(browser, adminState);
  await mockUnlabeledBody(page);
  const sent: unknown[] = [];
  await page.route("**/api/admin/transcription/redo", (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status: 202, json: { queued: 100, remaining: 74 } });
  });
  await page.goto("/admin", { waitUntil: "networkidle" });
  await page
    .getByRole("link", { name: "Transcription", exact: true })
    .first()
    .click();
  const row = page
    .getByRole("table", { name: "Transcripts without speaker labels" })
    .getByRole("row")
    .filter({ hasText: "Board of County Commissioners" });
  await expect(row).toContainText("250.0 h, plus 3 of unknown length");
  await row.getByRole("button", { name: "Redo" }).click();
  expect(sent).toEqual([]);
  await page.emulateMedia({ colorScheme: "light" });
  await expectAccessible(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectAccessible(page);
  await row.getByRole("button", { name: "Yes, queue 100" }).click();
  await expect(page.getByTestId("redo-status")).toContainText(
    "100 recordings queued for Board of County Commissioners. 74 more",
  );
  expect(sent).toEqual([{ bodyId: "body_01m9nvzyrnf25txmsjrdjbrec4" }]);
});

test("the meeting Admin controls meet WCAG 2.2 AA in both themes", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const page = await openAdminPage(browser, adminState);
  await expectMeetingControlsAccessible(page, "light");
  await expectMeetingControlsAccessible(page, "dark");
});
