import { expect, test, type Page } from "@playwright/test";

// Meetings from e2e/fixtures/reading.sql: one with a recording that plays as
// a file, one with a YouTube recording for each of its two transcripts, and
// one with no recording.
const policy = "/meetings/meeting_01ma30ev2vft7tde4b9kb6kaac";
const work = "/meetings/meeting_01ma30ev32f53sa6pvbbhawn7c";
const special = "/meetings/meeting_01ma30ev33frk9r6w9wfcxqn4x";
const workMachine = "artifact_01ma30ev37eqba81wqvevbavwv";

const player = (page: Page) => page.getByTestId("recording");
const playLink = (page: Page) =>
  player(page).getByRole("link", { name: "Play the recording" });

/** Stands in for YouTube's player: says it's ready, and lists what it hears. */
const youtubeStub = `<ol id="heard"></ol><script>
  addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    heard.append(Object.assign(document.createElement("li"), {
      textContent: m.func ? m.func + " " + m.args.join(" ") : m.event,
    }));
    if (m.event === "listening") {
      e.source.postMessage(JSON.stringify({ event: "onReady" }), e.origin);
    }
    if (m.args?.[0] === 60) {
      e.source.postMessage(JSON.stringify({ event: "onError", info: 150 }), e.origin);
    }
  });
</script>`;

/**
 * Answers for YouTube's player.
 * @param page The page.
 * @returns The addresses asked for so far.
 */
async function stubYoutube(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route("https://www.youtube-nocookie.com/**", (route) => {
    asked.push(route.request().url());
    return route.fulfill({ contentType: "text/html", body: youtubeStub });
  });
  return asked;
}

/**
 * Three minutes of silence, as a WAV file: PCM, mono, 8 bits a sample.
 * @returns The file.
 */
function silence(): Buffer {
  const rate = 8000;
  const size = rate * 180;
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + size, 4);
  head.write("WAVE", 8);
  head.write("fmt ", 12);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write("data", 36);
  head.writeUInt32LE(size, 40);
  return Buffer.concat([head, Buffer.alloc(size, 128)]);
}

test("nothing loads from the publisher until it's asked to play", async ({
  page,
}) => {
  const asked = await stubYoutube(page);
  await page.goto(work, { waitUntil: "networkidle" });
  await expect(playLink(page)).toBeVisible();
  expect(asked).toEqual([]);

  await playLink(page).click();
  await expect(player(page).locator("iframe")).toBeFocused();
  // This meeting starts 30 seconds into its first video.
  await expect.poll(() => asked).toHaveLength(1);
  const url = new URL(asked[0]!);
  expect(url.pathname).toBe("/embed/e2eVideoOne");
  expect(url.searchParams.get("start")).toBe("30");
  const box = await player(page).locator("iframe").boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(200);
  expect(box!.height).toBeGreaterThanOrEqual(200);

  await page.getByRole("button", { name: "Close the recording" }).click();
  await expect(player(page).locator("iframe")).toHaveCount(0);
  await expect(playLink(page)).toBeFocused();
});

test("how recordings play is behind an info icon", async ({ page }) => {
  await page.goto(work, { waitUntil: "networkidle" });
  const icon = player(page).getByRole("button", {
    name: "About playing recordings",
  });
  const link = player(page).getByRole("link", { name: "How recordings play" });
  await expect(link).toBeHidden();

  await icon.hover();
  await expect(link).toBeVisible();
  // The link can be reached without the note closing on the way.
  await link.hover();
  await expect(link).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(link).toBeHidden();

  await icon.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(link).toBeHidden();
  await expect(icon).toBeFocused();
});

test("a tap opens and closes the info note", async ({ browser }) => {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 320, height: 640 },
  });
  const page = await context.newPage();
  await page.goto(work, { waitUntil: "networkidle" });
  const icon = player(page).getByRole("button", {
    name: "About playing recordings",
  });
  const link = player(page).getByRole("link", { name: "How recordings play" });
  await icon.tap();
  await expect(link).toBeInViewport({ ratio: 1 });
  await page.getByRole("heading", { name: "Transcript" }).first().tap();
  await expect(link).toBeHidden();
  await icon.tap();
  await link.tap();
  await expect(page).toHaveURL(/\/privacy#recordings$/u);
  await context.close();
});

test("a transcript's times play the recording it was made from", async ({
  page,
}) => {
  const asked = await stubYoutube(page);
  await page.goto(`${work}?transcript=${workMachine}`, {
    waitUntil: "networkidle",
  });
  const transcript = page.locator("#transcript");
  await transcript
    .getByRole("link", { name: "Play the recording from 2:00" })
    .click();
  await expect.poll(() => asked).toHaveLength(1);
  expect(asked[0]).toContain("/embed/e2eVideoTwo?");
  expect(new URL(asked[0]!).searchParams.get("start")).toBe("120");
  // The address names the paragraph, ready to share.
  await expect(page).toHaveURL(
    new RegExp(`\\?transcript=${workMachine}#t-${workMachine}-120000$`, "u"),
  );

  // Another time moves the open player rather than loading it again.
  const heard = page.frameLocator("iframe").locator("#heard");
  await expect(heard).toContainText("listening");
  await transcript
    .getByRole("link", { name: "Play the recording from 3:00" })
    .click();
  await expect(heard).toContainText("seekTo 180 true");
  await expect(heard).toContainText("playVideo");
  expect(asked).toHaveLength(1);
});

test("switching transcripts switches recordings", async ({ page }) => {
  await stubYoutube(page);
  await page.goto(work, { waitUntil: "networkidle" });
  await expect(playLink(page)).toHaveAttribute("href", /e2eVideoOne/u);
  await playLink(page).click();
  await page
    .getByLabel(/This meeting has 2 transcripts/u)
    .selectOption(workMachine);
  await page.getByRole("button", { name: "Show" }).click();
  await expect(playLink(page)).toHaveAttribute("href", /e2eVideoTwo/u);
});

test("a video YouTube won't play here says so and links to it", async ({
  page,
}) => {
  await stubYoutube(page);
  await page.goto(work, { waitUntil: "networkidle" });
  await playLink(page).click();
  await expect(page.frameLocator("iframe").locator("#heard")).toContainText(
    "listening",
  );
  // The stand-in refuses this one moment.
  await page
    .locator("#transcript")
    .getByRole("link", { name: "Play the recording from 1:00" })
    .click();
  await expect(player(page).getByRole("alert")).toContainText(
    "can't be played here",
  );
  await expect(
    player(page).getByRole("link", { name: "Open on YouTube" }),
  ).toHaveAttribute("href", /e2eVideoOne/u);
});

test("a file plays, and is asked for again when its address expires", async ({
  page,
}) => {
  const file = silence();
  let expired = false;
  let asked = 0;
  await page.route("https://e2e.new.swagit.com/videos/1/download", (route) => {
    asked += 1;
    if (expired) return route.fulfill({ status: 403 });
    const range = /bytes=(\d+)-/u.exec(route.request().headers().range ?? "");
    const from = Number(range?.[1] ?? 0);
    return route.fulfill({
      status: 206,
      contentType: "audio/wav",
      headers: {
        "accept-ranges": "bytes",
        "content-range": `bytes ${from}-${file.length - 1}/${file.length}`,
      },
      body: file.subarray(from),
    });
  });
  await page.goto(policy, { waitUntil: "networkidle" });
  // Its transcripts aren't matched to it, so their times stay links.
  await expect(
    page.locator("#transcript").getByRole("link", { name: /^Play/u }),
  ).toHaveCount(0);
  await playLink(page).click();
  const video = player(page).locator("video");
  const time = () => video.evaluate((v: HTMLVideoElement) => v.currentTime);
  await expect.poll(time).toBeGreaterThan(0);

  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = 90;
  });
  await expect.poll(time).toBeGreaterThan(90.3);
  const before = asked;
  // What the browser reports when a file stops loading.
  await video.evaluate((v) => v.dispatchEvent(new Event("error")));
  await expect.poll(() => asked).toBeGreaterThan(before);
  await expect.poll(time).toBeGreaterThan(90);

  expired = true;
  await video.evaluate((v) => v.dispatchEvent(new Event("error")));
  await expect(player(page).getByRole("alert")).toContainText(
    "Try it on Swagit",
  );
});

test("the open player stays in view without covering a paragraph", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubYoutube(page);
  await page.goto(work, { waitUntil: "networkidle" });
  await playLink(page).click();
  await page.evaluate((id) => {
    // Makes the short fixture long enough to scroll.
    document.querySelector<HTMLElement>("#transcript")!.style.paddingBottom =
      "200vh";
    document.querySelector(`[id^="${id}"]`)!.scrollIntoView();
  }, "t-artifact");
  const frame = await player(page).boundingBox();
  const bar = await page.locator(".meeting-sections").boundingBox();
  const paragraph = await page
    .locator("[id^='t-artifact']")
    .first()
    .boundingBox();
  expect(frame!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height - 1);
  expect(paragraph!.y).toBeGreaterThanOrEqual(frame!.y + frame!.height);
});

test("without JavaScript, or a recording, there's no player", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(work);
  await expect(playLink(page)).toHaveAttribute(
    "href",
    "https://www.youtube.com/watch?v=e2eVideoOne&t=30s",
  );
  await page.goto(special);
  await expect(player(page)).toHaveCount(0);
  await context.close();
});
