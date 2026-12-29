import type { Page } from "@playwright/test";

/**
 * The open player.
 * @param page The page.
 * @returns Its element.
 */
export const player = (page: Page) => page.getByTestId("recording");

/**
 * The link that opens the player.
 * @param page The page.
 * @returns The link.
 */
export const playLink = (page: Page) =>
  page.getByRole("link", { name: "Play the recording", exact: true });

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
export async function stubYoutube(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route("https://www.youtube-nocookie.com/**", (route) => {
    asked.push(route.request().url());
    return route.fulfill({ contentType: "text/html", body: youtubeStub });
  });
  return asked;
}
