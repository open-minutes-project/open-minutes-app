import { expect, test } from "@playwright/test";

import { emailSignUpsOpen } from "../apps/web/shared/utils/email-sign-ups.ts";

const hacc = "body_01m9nvzyrnf25txmtaj79548ze";
const haccPath = `/bodies/${hacc}/housing-authority-board-of-commissioners`;

test.describe("while sign-ups are open", () => {
  test.skip(!emailSignUpsOpen, "Email sign-ups are closed");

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

  test("the sign-up page shows the error next to the field", async ({
    page,
  }) => {
    await page.goto(`/subscriptions/new?body=${hacc}&error=email`);
    await expect(page.getByLabel("Email address")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(page.getByText("Enter an email address")).toBeVisible();
  });
});

test.describe("while sign-ups are closed", () => {
  test.skip(emailSignUpsOpen, "Email sign-ups are open");

  test("a body page offers its calendar and RSS but no email", async ({
    page,
  }) => {
    await page.goto(haccPath);
    await expect(page.getByRole("link", { name: "RSS feed" })).toBeVisible();
    await expect(page.getByText("Email updates")).toHaveCount(0);
    await expect(page.getByLabel("Email address")).toHaveCount(0);
  });

  test("posting the old form signs nobody up and says why", async ({
    page,
    request,
  }) => {
    const response = await request.post("/subscriptions", {
      form: { email: "e2e-closed@example.org", body: hacc },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(303);
    const { location } = response.headers();
    expect(location).toBe(`/subscriptions/new?body=${hacc}`);
    await page.goto(location ?? "");
    await expect(page.getByRole("main")).toContainText(
      "Email updates aren't open for sign-up right now",
    );
    await expect(page.getByLabel("Email address")).toHaveCount(0);
  });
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
