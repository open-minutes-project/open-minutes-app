import { expect, test, type Locator } from "@playwright/test";

/**
 * Checks that a record link keeps its visible text and has one decorative icon.
 * @param link The primary link.
 * @param kind The expected kind of record.
 * @param name Its visible and accessible name.
 */
async function expectRecord(link: Locator, kind: string, name: string) {
  await expect(link).toHaveText(name);
  await expect(link).toHaveAccessibleName(name);
  const icon = link.locator("svg");
  await expect(icon).toHaveCount(1);
  await expect(icon).toBeVisible();
  await expect(icon).toHaveAttribute("data-kind", kind);
  await expect(icon).toHaveAttribute("aria-hidden", "true");
  await expect(icon).toHaveAttribute("focusable", "false");
  expect(await link.evaluate((el) => el.firstChild?.nodeName)).toBe("svg");
}

test("the initial HTML includes five distinct icons and text-only secondary links", async ({
  browser,
}) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto("/design-system");
  const examples = [
    ["Agenda (PDF, clackamas.us)", "pdf"],
    ["Staff report (clackamas.us)", "document"],
    ["Meeting recording (web.archive.org)", "video"],
    ["Public comment (Audio, clackamas.us)", "audio"],
    ["County website (clackamas.us)", "link"],
  ] as const;
  const shapes = await Promise.all(
    examples.map(async ([name, kind]) => {
      const link = page.getByRole("link", { name, exact: true });
      await expectRecord(link, kind, name);
      return link.locator("svg").innerHTML();
    }),
  );
  expect(new Set(shapes).size).toBe(examples.length);
  const agenda = page.getByRole("listitem").filter({
    has: page.getByRole("link", {
      name: "Agenda (PDF, clackamas.us)",
      exact: true,
    }),
  });
  await expect(agenda).toHaveCSS("list-style-type", "none");
  const copies = page.getByRole("link", {
    name: /^(Internet Archive copy of Agenda|Original link of Meeting recording)$/u,
  });
  await expect(copies).toHaveCount(2);
  await expect(copies.locator("svg")).toHaveCount(0);
  const table = page.getByRole("table", { name: "Recent meetings" });
  await expect(table.locator('a svg[data-kind="document"]')).toHaveCount(2);
  await page.close();
});

test("record icons scale with the link and inherit its color without network requests for icons", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("iconify.design")) requests.push(request.url());
  });
  await page.goto("/design-system");
  const link = page.getByRole("link", {
    name: "Agenda (PDF, clackamas.us)",
    exact: true,
  });
  const checkColor = async () => {
    const color = await link.evaluate((el) => getComputedStyle(el).color);
    await expect(link.locator("svg path").first()).toHaveCSS("stroke", color);
  };
  await page.emulateMedia({ colorScheme: "light" });
  await checkColor();
  await page.emulateMedia({ colorScheme: "dark" });
  await checkColor();
  await page.emulateMedia({ forcedColors: "active" });
  await checkColor();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  const size = await link.evaluate((el) => getComputedStyle(el).fontSize);
  await expect(link.locator("svg")).toHaveCSS("width", size);
  await expect(link.locator("svg")).toHaveCSS("height", size);
  expect(requests).toEqual([]);
});

test("the actions, records and earlier versions use each version's metadata", async ({
  page,
}) => {
  await page.goto("/meetings/meeting_01ma30ev2vft7tde4b9kb6kaac#records", {
    waitUntil: "networkidle",
  });
  const name = "Agenda packet (PDF, example.org)";
  await Promise.all(
    ["meeting-actions", "records"].map((id) =>
      expectRecord(
        page.getByTestId(id).getByRole("link", { name }),
        "pdf",
        name,
      ),
    ),
  );
  const history = page.getByTestId("records").locator("details.versions");
  await history.locator("summary").click();
  await expect(history.getByRole("listitem")).toHaveCSS(
    "list-style-type",
    "none",
  );
  await expect(history.getByRole("link").locator("svg")).toHaveAttribute(
    "data-kind",
    "document",
  );
});
