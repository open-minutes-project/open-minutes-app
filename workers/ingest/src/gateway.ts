/**
 * The polite-fetch gateway every plugin sandbox's network goes through
 * (`globalOutbound`), so rate limits, robots.txt handling and the
 * User-Agent hold for code the host didn't review.
 */
import { WorkerEntrypoint } from "cloudflare:workers";

import { politeFetch } from "./polite.ts";

/** Every outbound request from a sandbox: sent through the polite fetch. */
export class PoliteGateway extends WorkerEntrypoint {
  /**
   * @param request The sandbox's request.
   * @returns The response.
   */
  override async fetch(request: Request): Promise<Response> {
    const init: RequestInit = {
      method: request.method,
      headers: request.headers,
      redirect: request.redirect,
    };
    if (request.method !== "GET" && request.method !== "HEAD") {
      init.body = await request.arrayBuffer();
    }
    return await politeFetch(request.url, init);
  }
}
