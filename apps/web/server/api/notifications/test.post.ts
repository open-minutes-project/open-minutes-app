import { takeRateLimit } from "@pma/db";

/**
 * Queues a test notification for this browser.
 * @param event The current request.
 * @returns Nothing; 409 when notifications are off here.
 */
export default defineEventHandler(async (event) => {
  const user = await favoritesOwner(event);
  const limit = { windowMs: 60 * 60_000, max: 10, now: new Date() };
  const key = `notification-test:${user.id}`;
  if (!(await takeRateLimit(useDb(event), key, limit))) {
    throw createError({ statusCode: 429, statusMessage: "Too many tests" });
  }
  const here = (await myDevices(event, user.id)).find((d) => d.current);
  if (!here) {
    throw createError({
      statusCode: 409,
      statusMessage: "Notifications are off on this device",
    });
  }
  const queue = event.context.cloudflare?.env.PUSH_QUEUE;
  if (!queue) {
    throw createError({ statusCode: 503, statusMessage: "No queue here" });
  }
  await queue.send({ kind: "test", deviceId: here.id });
  setResponseStatus(event, 204);
  return null;
});
