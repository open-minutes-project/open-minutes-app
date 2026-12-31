import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { expectAccessible, signInAsAdmin } from "./admin-helpers.ts";

// Every page added to the site should be listed here, so axe checks it
// against WCAG 2.2 A and AA in CI.
const pages = [
  { name: "home", path: "/" },
  { name: "national directory", path: "/find" },
  { name: "place results", path: "/find?q=Kansas+City&state=mo" },
  { name: "body and place results", path: "/find?q=Clackamas" },
  { name: "design system", path: "/design-system" },
  { name: "privacy", path: "/privacy" },
  { name: "API documentation", path: "/api-docs" },
  { name: "unknown address", path: "/no-such-page" },
  {
    name: "missing meeting",
    path: "/meetings/meeting_00000000000000000000000000/nothing",
  },
  { name: "jurisdiction list", path: "/find?show=places&state=or" },
  { name: "body directory", path: "/find?show=bodies" },
  {
    name: "body directory filtered",
    path: "/find?show=bodies&q=ZZ+E2E&dissolved=1&page=2",
  },
  {
    name: "jurisdiction",
    path: "/jurisdictions/jurisdiction_01m9nvzyrmf25txmqrqmgdywqe/clackamas-county",
  },
  {
    name: "body",
    path: "/bodies/body_01m9nvzyrnf25txmtaj79548ze/housing-authority-board-of-commissioners",
  },
  {
    name: "sole-body place body",
    path: "/bodies/body_01m9nvzyrnf25txmvrys5agerp/school-board",
  },
  {
    name: "body month",
    path: "/bodies/body_01m9nvzyrnf25txmv53yycr8b6/city-council?year=2026&month=11",
  },
  {
    name: "body with later meetings",
    path: "/bodies/body_01kcfedjcsebarhwb31asygras/zz-e2e-directory-board-26",
  },
  {
    name: "body coverage",
    path: "/bodies/body_01m9nvzyrnf25txmsjrdjbrec4/coverage",
  },
  {
    name: "meeting",
    path: "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03",
  },
  {
    name: "meeting with speaker names",
    path: "/meetings/meeting_01m9nx1hnafqv8dves3cspeak0/speaker-names-meeting-2019-03-07",
  },
  {
    name: "meeting with transcript versions",
    path: "/meetings/meeting_01ma30ev32f53sa6pvbbhawn7c/work-session-2026-11-12",
  },
  {
    name: "meeting with a sectioned agenda",
    path: "/meetings/meeting_01ma30ev39q5v459a725akjt1t/budget-hearing-2026-11-08",
  },
  {
    name: "cancelled meeting",
    path: "/meetings/meeting_01mayvkdtffqxbr6twtqj0dx42",
  },
  {
    name: "meeting without a transcript",
    path: "/meetings/meeting_01ma30ev4c5t9x2wq7m8zkd3ha",
  },
  { name: "search", path: "/search" },
  {
    name: "search results",
    path: "/search?q=bridge&jurisdiction=jurisdiction_01m9nvzyrmf25txmqrqmgdywqe",
  },
  { name: "admin sign-in", path: "/admin/sign-in" },
  { name: "sign-in", path: "/sign-in?error=email" },
  { name: "create account", path: "/sign-in/create" },
  { name: "recovery code sign-in", path: "/sign-in/recovery" },
  { name: "sign-in sent", path: "/sign-in/sent" },
  { name: "account deleted", path: "/account/deleted" },
  { name: "sign-in confirm", path: "/sign-in/confirm?token=unknown" },
  {
    name: "email sign-up",
    path: "/subscriptions/new?body=body_01m9nvzyrnf25txmtaj79548ze&error=email",
  },
  {
    name: "email check",
    path: "/subscriptions/sent?body=body_01m9nvzyrnf25txmtaj79548ze",
  },
  { name: "email confirm", path: "/subscriptions/confirm?token=unknown" },
  {
    name: "unsubscribed",
    path: "/subscriptions/unsubscribe?done=1&body=body_01m9nvzyrnf25txmtaj79548ze",
  },
];

// Checked in light and dark mode, which follows the device setting.
for (const colorScheme of ["light", "dark"] as const) {
  for (const { name, path } of pages) {
    test(`${name} page has no detectable WCAG 2.2 AA violations (${colorScheme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`home page's place section and form are accessible (${colorScheme})`, async ({
    page,
    context,
    baseURL,
  }) => {
    await context.addCookies([
      { name: "place", value: "or~Happy%20Valley", url: baseURL! },
    ]);
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    await page.getByRole("button", { name: "Change place" }).click();
    await expect(page.getByLabel("Your state")).toBeVisible();
    await expectAccessible(page);
  });
}

test("skip link is the first stop and moves focus to the main content", async ({
  page,
}) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", { name: "Skip to main content" });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
});

test("layout has the expected landmarks", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("CC-BY");
  await expect(page.getByRole("contentinfo")).toContainText("not relicensed");
});

test("breadcrumbs mark the current page", async ({ page }) => {
  await page.goto("/design-system");
  const trail = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(trail.getByRole("link", { name: "Home" })).toBeVisible();
  await expect(trail.locator('[aria-current="page"]')).toHaveText(
    "Design system",
  );
});

test("admin device page has no detectable WCAG 2.2 AA violations", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signInAsAdmin(page, "/admin/device");
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Approve a transcription worker",
    }),
  ).toBeVisible();
  await expectAccessible(page);

  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Approve a transcription worker",
    }),
  ).toBeVisible();
  await expectAccessible(page);
});

test("the private tracking request form works in both themes", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signInAsAdmin(page, "/admin");
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/request-tracking?census=186236");
  await expect(page.getByLabel("Public body")).toBeVisible();
  await expectAccessible(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(page.getByLabel("Public body")).toBeVisible();
  await expectAccessible(page);
});
