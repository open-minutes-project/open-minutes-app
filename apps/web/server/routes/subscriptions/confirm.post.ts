import { confirmSubscription } from "@pma/db";

/**
 * Confirms a subscription from the button on its confirm page. Confirming
 * takes a POST, so link scanners that open the emailed link don't confirm.
 * @param event The current request: form field `token`.
 * @returns A redirect back to the confirm page, which now says it's done.
 */
export default defineEventHandler(async (event) => {
  const token = formField(await readBody(event), "token");
  await confirmSubscription(useDb(event), token, new Date().toISOString());
  return sendRedirect(
    event,
    `/subscriptions/confirm?token=${encodeURIComponent(token)}`,
    303,
  );
});
