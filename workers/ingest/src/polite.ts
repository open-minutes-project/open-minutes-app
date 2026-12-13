/**
 * The polite fetch every plugin and job in this Worker uses, one per isolate
 * so per-host rate limits hold across imports. Meeting records are fetched
 * even where robots.txt disallows them (ADR 0010).
 */
import { createPoliteFetch } from "@pma/source-sdk";

/** Origins already logged as fetched despite robots.txt, per isolate. */
const overriddenOrigins = new Set<string>();

export const politeFetch = createPoliteFetch({
  robots: "public-records",
  onRobotsOverride(url) {
    if (overriddenOrigins.has(url.origin)) return;
    overriddenOrigins.add(url.origin);
    console.log("Fetching public records despite robots.txt", url.href);
  },
});
