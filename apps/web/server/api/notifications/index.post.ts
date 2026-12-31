import { addPushDevice, isPushEndpoint, takeRateLimit } from "@pma/db";
import { z } from "zod";

const subscription = z.object({
  endpoint: z.string().refine((value) => isPushEndpoint(value)),
  keys: z.object({
    // An uncompressed P-256 point (65 bytes), and 16 random bytes.
    p256dh: z.string().regex(/^B[\w-]{86}=?$/u),
    auth: z.string().regex(/^[\w-]{22}(?:==)?$/u),
  }),
});

/**
 * Turns notifications on for the signed-in person's browser. Errors never
 * repeat the address, which would put it in logs.
 * @param event The current request; the body is the browser's subscription.
 * @returns Nothing; 409 when the account has no room for another device.
 */
export default defineEventHandler(async (event) => {
  const user = await favoritesOwner(event);
  const db = useDb(event);
  const limit = { windowMs: 60 * 60_000, max: 20, now: new Date() };
  if (!(await takeRateLimit(db, `notifications:${user.id}`, limit))) {
    throw createError({ statusCode: 429, statusMessage: "Too many changes" });
  }
  const parsed = subscription.safeParse(await readBody(event));
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: "Not a subscription from a known push service",
    });
  }
  const { endpoint, keys } = parsed.data;
  await forgetThisDevice(event);
  const id = await addPushDevice(
    db,
    user.id,
    { endpoint, ...keys },
    new Date(),
  );
  if (!id) {
    throw createError({ statusCode: 409, statusMessage: "Too many devices" });
  }
  rememberDevice(event, id);
  setResponseStatus(event, 204);
  return null;
});
