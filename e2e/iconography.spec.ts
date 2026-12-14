import { expect, test, type Locator } from "@playwright/test";

const meetingPath =
  "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03";

/**
 * Checks one record link's decorative leading icon and visible text name.
 * @param link The link to inspect.
 * @param kind The expected record-link kind.
 */
async function expectLeadingIcon(link: Locator, kind: string) {
  await expect(link).toHaveCount(1);
  await expect(link).toBeVisible();
  const icon = link.locator("svg");
  await expect(icon).toHaveCount(1);
  await expect(icon).toHaveAttribute("aria-hidden", "true");
  await expect(icon).toHaveAttribute("focusable", "false");
  await expect(icon).toHaveClass(
    new RegExp(`external-doc__icon--${kind}\\b`, "u"),
  );
  expect(
    await link.evaluate((element) => element.firstElementChild?.tagName),
  ).toBe("svg");
}

/**
 * Reads the link's and its icon's computed visual styles.
 * @param link The external link to inspect.
 * @returns The computed color and size values.
 */
function iconMetrics(link: Locator) {
  return link.evaluate((element) => {
    const svg = element.querySelector("svg")!;
    const linkStyle = getComputedStyle(element);
    const iconStyle = getComputedStyle(svg);
    return {
      linkColor: linkStyle.color,
      iconColor: iconStyle.color,
      fontSize: Number(linkStyle.fontSize),
      width: Number(iconStyle.width),
      height: Number(iconStyle.height),
      verticalAlign: Number(iconStyle.verticalAlign),
    };
  });
}

test("the design system shows an icon for every record-link kind", async ({
  page,
}) => {
  await page.goto("/design-system");

  const examples = [
    ["Agenda (PDF, clackamas.us)", "pdf"],
    ["Staff report (clackamas.us)", "document"],
    ["Meeting recording (web.archive.org)", "video"],
    ["Audio recording (Audio, clackamas.us)", "audio"],
    ["County website (clackamas.us)", "link"],
  ] as const;

  await Promise.all(
    examples.map(([name, kind]) =>
      expectLeadingIcon(page.getByRole("link", { name, exact: true }), kind),
    ),
  );

  await expect(
    page
      .getByRole("link", {
        name: "Internet Archive copy of Agenda",
        exact: true,
      })
      .locator("svg"),
  ).toHaveCount(0);
  await expect(
    page
      .getByRole("link", {
        name: "Original link of Meeting recording",
        exact: true,
      })
      .locator("svg"),
  ).toHaveCount(0);

  const table = page.getByRole("table", { name: "Recent meetings" });
  const agendaLinks = table.getByRole("link", {
    name: "Agenda (clackamas.us)",
    exact: true,
  });
  await expect(agendaLinks).toHaveCount(2);
  await Promise.all(
    (await agendaLinks.all()).map((link) =>
      expectLeadingIcon(link, "document"),
    ),
  );
});

test("record-link icons are server-rendered without the Iconify API", async ({
  page,
}) => {
  const iconifyRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("iconify.design")) {
      iconifyRequests.push(request.url());
    }
  });

  const response = await page.request.get("/design-system");
  expect(response.ok()).toBe(true);
  const html = await response.text();
  for (const kind of ["pdf", "document", "video", "audio", "link"]) {
    expect(html).toMatch(
      new RegExp(`<svg[^>]*external-doc__icon--${kind}\\b`, "u"),
    );
  }

  await page.goto("/design-system");
  expect(iconifyRequests).toEqual([]);
});

test("record-link icons inherit link color and scale with text", async ({
  page,
}) => {
  await page.goto("/design-system");
  const link = page.getByRole("link", {
    name: "Agenda (PDF, clackamas.us)",
    exact: true,
  });
  const icon = link.locator("svg");

  await page.emulateMedia({ colorScheme: "light" });
  const light = await iconMetrics(link);
  expect(light.iconColor).toBe(light.linkColor);
  expect(light.width).toBeCloseTo(light.fontSize, 1);
  expect(light.height).toBeCloseTo(light.fontSize, 1);
  expect(light.verticalAlign).toBeLessThan(0);

  await page.emulateMedia({ colorScheme: "dark" });
  const dark = await iconMetrics(link);
  expect(dark.iconColor).toBe(dark.linkColor);
  expect(dark.width).toBeCloseTo(dark.fontSize, 1);
  expect(dark.height).toBeCloseTo(dark.fontSize, 1);
  expect(dark.verticalAlign).toBeLessThan(0);

  await page.emulateMedia({ forcedColors: "active" });
  const forcedColors = await iconMetrics(link);
  expect(forcedColors.iconColor).toBe(forcedColors.linkColor);

  await page.emulateMedia({ forcedColors: "none", colorScheme: "light" });
  const normal = await iconMetrics(link);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  const enlarged = await iconMetrics(link);
  expect(enlarged.fontSize).toBeGreaterThan(normal.fontSize);
  expect(enlarged.width).toBeGreaterThan(normal.width);
  expect(enlarged.width).toBeCloseTo(enlarged.fontSize, 1);
  expect(enlarged.height).toBeCloseTo(enlarged.fontSize, 1);
  await expect(icon).toBeVisible();
});

test("meeting records and agenda documents carry their inferred icons", async ({
  page,
}) => {
  await page.goto(meetingPath);

  const records = page.getByTestId("records");
  await Promise.all(
    (
      [
        ["Agenda (clackamas.us)", "document"],
        ["Draft minutes (clackamas.us)", "document"],
        ["Video (youtu.be)", "video"],
      ] as const
    ).map(([name, kind]) =>
      expectLeadingIcon(records.getByRole("link", { name, exact: true }), kind),
    ),
  );

  const item = page
    .locator("[id^=agenda_item_]")
    .filter({ hasText: "III.A" })
    .last();
  await expectLeadingIcon(
    item.getByRole("link", {
      name: "Land Use Issue #1 - 2026.12.03 Z0155-26.pdf (PDF, docs.clackamas.us)",
      exact: true,
    }),
    "pdf",
  );
});

test("meeting version history gives its primary link the record icon", async ({
  page,
}) => {
  await page.goto(meetingPath);

  const versions = page.getByTestId("records").locator("details.versions");
  await expect(versions).toHaveCount(1);
  await versions.locator("summary").click();

  await expectLeadingIcon(
    versions.getByRole("link", {
      name: "Agenda, December 1, 2026 (clackamas.us)",
      exact: true,
    }),
    "pdf",
  );
});
