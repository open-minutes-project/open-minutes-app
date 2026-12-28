import { expect, test } from "@playwright/test";

test("home page renders the site name read from D1", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "What did they decide?" }),
  ).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText(
    "Open Minutes Project",
  );
  await expect(page.getByTestId("site-name")).toHaveAttribute(
    "data-from-db",
    "true",
  );
});

test("the first browsing task opens the public body directory", async ({
  page,
}) => {
  await page.goto("/");
  const tasks = page.locator(".tasks .task__link");
  await expect(tasks).toHaveText([
    "Browse public bodies",
    "Search the records",
  ]);
  await expect(tasks.first()).toHaveAttribute("href", "/find?show=bodies");
  await expect(page.getByRole("link", { name: "Browse places" })).toHaveCount(
    0,
  );
});

test("pages name openminutesproject.org as canonical", async ({ page }) => {
  await page.goto("/search");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://openminutesproject.org/search",
  );
  await expect(page).toHaveTitle(/Open Minutes Project$/u);
});

test("pages link the site icons and manifest, and each one loads", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "#ffd52e",
  );
  const links = await page
    .locator(
      'link[rel="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]',
    )
    .evaluateAll((elements) =>
      elements.map((link) => link.getAttribute("href")),
    );
  expect(links).toEqual([
    "/favicon.ico",
    "/favicon.svg",
    "/apple-touch-icon.png",
    "/site.webmanifest",
  ]);
  const responses = await Promise.all(
    links.map((href) => request.get(href ?? "")),
  );
  expect(responses.map((response) => response.status())).toEqual(
    links.map(() => 200),
  );
  const manifest = (await (await request.get("/site.webmanifest")).json()) as {
    icons: { src: string; purpose?: string }[];
  };
  expect(manifest.icons.map((icon) => icon.purpose ?? "any")).toEqual([
    "any",
    "any",
    "maskable",
  ]);
  const icons = await Promise.all(
    manifest.icons.map((icon) => request.get(icon.src)),
  );
  expect(icons.map((icon) => icon.headers()["content-type"])).toEqual(
    manifest.icons.map(() => "image/png"),
  );
});
