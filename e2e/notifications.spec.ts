/** Browser notifications about favorites, with a stand-in push service. */
import { expect, test, type Page, type Worker } from "@playwright/test";

import { expectAccessible } from "./admin-helpers.ts";
import { signInAsReader } from "./reader-helpers.ts";

const address = (name: string) =>
  `e2e-notifications-${name}-${Date.now()}-${process.pid}@example.org`;
const section = (page: Page) =>
  page.getByRole("region", { name: "Notifications on this device" });
const button = (page: Page, name: string) =>
  section(page).getByRole("button", { name });

/**
 * Stands in for the browser's push service and permission prompt, which a
 * test can't reach. The subscription lasts across pages, as a real one does.
 * @param page The page.
 * @param answer What the person answers when asked.
 * @returns Nothing.
 */
async function standIn(
  page: Page,
  answer: "granted" | "denied" = "granted",
): Promise<void> {
  const id = crypto.randomUUID();
  await page.addInitScript(
    ({ answer: reply, id: device }) => {
      const store = globalThis.localStorage;
      Object.defineProperty(Notification, "permission", {
        get: () => store.getItem("test-permission") ?? "default",
      });
      Notification.requestPermission = () => {
        store.setItem("test-permission", reply);
        return Promise.resolve(reply);
      };
      const made = {
        toJSON: () => ({
          endpoint: `https://fcm.googleapis.com/fcm/send/${device}`,
          keys: { p256dh: `B${"A".repeat(86)}`, auth: "A".repeat(22) },
        }),
        unsubscribe: () => {
          store.removeItem("test-subscribed");
          return Promise.resolve(true);
        },
      } as unknown as PushSubscription;
      PushManager.prototype.subscribe = () => {
        store.setItem("test-subscribed", "1");
        return Promise.resolve(made);
      };
      PushManager.prototype.getSubscription = () =>
        Promise.resolve(store.getItem("test-subscribed") ? made : null);
    },
    { answer, id },
  );
}

/**
 * Records what a service worker asks to show, instead of showing it: Chrome's
 * headless shell, which CI uses, never allows notifications.
 * @param worker The service worker.
 * @returns Nothing.
 */
async function recordNotes(worker: Worker): Promise<void> {
  await worker.evaluate(() => {
    const scope = globalThis as unknown as {
      registration: ServiceWorkerRegistration;
      shown: unknown[];
    };
    scope.shown = [];
    scope.registration.showNotification = (title, options) => {
      scope.shown.push([title, options?.body, options?.data]);
      return Promise.resolve();
    };
  });
}

test("someone turns notifications on, sends a test, and turns them off", async ({
  page,
}) => {
  await standIn(page);
  await signInAsReader(page, address("on"));
  await page.goto("/favorites");
  await expect(section(page)).toContainText("we store an address");
  await expectAccessible(page);
  await button(page, "Turn on").click();
  await expect(section(page)).toContainText("Notifications are on");
  await expectAccessible(page);
  await button(page, "Send a test").click();
  await expect(section(page)).toContainText("Test sent");

  await page.goto("/account");
  await expect(page.getByText("(this device)")).toBeVisible();
  await expectAccessible(page);

  await page.goto("/favorites");
  await button(page, "Turn off").click();
  await expect(
    page.getByText("Notifications are off on this device"),
  ).toBeVisible();
  await expect(button(page, "Turn on")).toBeEnabled();
  const left = await page.evaluate(() =>
    globalThis.localStorage.getItem("test-subscribed"),
  );
  expect(left).toBeNull();
});

test("signing out turns them off on this device", async ({ page }) => {
  await standIn(page);
  const who = address("out");
  await signInAsReader(page, who);
  await page.goto("/favorites");
  await button(page, "Turn on").click();
  await expect(section(page)).toContainText("Notifications are on");
  await page.request.post("/sign-out");
  const cookies = await page.context().cookies();
  expect(cookies.map((c) => c.name)).not.toContain("notification_device");

  await signInAsReader(page, who);
  await expect(page.getByText("No device gets notifications")).toBeVisible();
});

test("the account page turns them off everywhere", async ({ page }) => {
  await standIn(page);
  await signInAsReader(page, address("all"));
  await page.goto("/favorites");
  await button(page, "Turn on").click();
  await expect(section(page)).toContainText("Notifications are on");
  await page.goto("/account");
  await page.getByRole("button", { name: "Turn off everywhere" }).click();
  await expect(page.getByText("Notifications turned off")).toBeVisible();
  await expect(page.getByText("No device gets notifications")).toBeVisible();
});

test("the service worker shows what arrives", async ({ page, context }) => {
  await page.goto("/privacy");
  const devtools = await context.newCDPSession(page);
  const registered = new Promise<string>((resolve) => {
    devtools.on("ServiceWorker.workerRegistrationUpdated", (event) => {
      const [first] = event.registrations;
      if (first) resolve(first.registrationId);
    });
  });
  await devtools.send("ServiceWorker.enable");
  const started = context.waitForEvent("serviceworker");
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/notifications.js");
    await navigator.serviceWorker.ready;
  });
  const worker = await started;
  await recordNotes(worker);
  await devtools.send("ServiceWorker.deliverPushMessage", {
    origin: new URL(page.url()).origin,
    registrationId: await registered,
    data: JSON.stringify({
      title: "City Council, Happy Valley",
      body: "Posted an agenda",
      path: "/favorites/new",
    }),
  });
  const shown = async () =>
    await worker.evaluate(
      () => (globalThis as unknown as { shown: unknown[] }).shown,
    );
  await expect
    .poll(shown)
    .toEqual([
      [
        "City Council, Happy Valley",
        "Posted an agenda",
        { path: "/favorites/new" },
      ],
    ]);
});

test("a browser that blocks them says so", async ({ page }) => {
  await standIn(page, "denied");
  await signInAsReader(page, address("blocked"));
  await page.goto("/favorites");
  await button(page, "Turn on").click();
  await expect(section(page)).toContainText("This browser blocks");
});

test("the site only takes addresses of known push services", async ({
  page,
}) => {
  await signInAsReader(page, address("unknown"));
  const keys = { p256dh: `B${"A".repeat(86)}`, auth: "A".repeat(22) };
  const refused = await page.request.post("/api/notifications", {
    data: { endpoint: "https://example.org/x", keys },
  });
  expect(refused.status()).toBe(400);
  expect(await refused.text()).not.toContain("example.org/x");
});

test.describe("on an iPhone", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1",
  });

  test("the page explains the Home Screen", async ({ page }) => {
    await page.addInitScript(() => {
      Reflect.deleteProperty(globalThis, "PushManager");
    });
    await signInAsReader(page, address("iphone"));
    await page.goto("/favorites");
    await expect(section(page)).toContainText("Add to Home Screen");
  });
});
