import { expect, test } from "@playwright/test";

const hacc = "body_01m9nvzyrnf25txmtaj79548ze";
const haccPath = `/bodies/${hacc}/housing-authority-board-of-commissioners`;

test("signing up from a body page asks you to check your email", async ({
  page,
}) => {
  await page.goto(haccPath);
  await page.getByLabel("Email address").fill("e2e-subscriber@example.org");
  await page.getByRole("button", { name: "Get email updates" }).click();
  await expect(page).toHaveURL(/\/subscriptions\/sent\?body=/u);
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();
  await expect(page.getByRole("main")).toContainText(
    "Housing Authority Board of Commissioners",
  );
});

test("an invalid address comes back with an error", async ({ request }) => {
  const response = await request.post("/subscriptions", {
    form: { email: "not an address", body: hacc },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(303);
  expect(response.headers().location).toBe(
    `/subscriptions/new?body=${hacc}&error=email`,
  );
});

test("the sign-up page shows the error next to the field", async ({ page }) => {
  await page.goto(`/subscriptions/new?body=${hacc}&error=email`);
  await expect(page.getByLabel("Email address")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.getByText("Enter an email address")).toBeVisible();
});

test("an unknown confirm link says it doesn't work", async ({ page }) => {
  await page.goto("/subscriptions/confirm?token=nope");
  await expect(
    page.getByRole("heading", { name: "This link doesn't work" }),
  ).toBeVisible();
});

test("one-click unsubscribe answers 200", async ({ request }) => {
  const response = await request.post("/subscriptions/unsubscribe?token=nope", {
    form: { "List-Unsubscribe": "One-Click" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(200);
});
