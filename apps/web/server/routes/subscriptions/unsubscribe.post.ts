import { unsubscribe } from "@pma/db";

/**
 * Unsubscribes, deleting the address. Serves both the button on the
 * unsubscribe page and RFC 8058 one-click requests from mail clients, which
 * POST `List-Unsubscribe=One-Click` to the link in the header.
 * @param event The current request: `token` in the query or the form.
 * @returns For one-click, a plain 200; otherwise a redirect to the page.
 */
export default defineEventHandler(async (event) => {
  const form: unknown = await readBody(event);
  const queryToken = getQuery(event).token;
  const token =
    typeof queryToken === "string" ? queryToken : formField(form, "token");
  const found = await unsubscribe(useDb(event), token);
  if (formField(form, "List-Unsubscribe") === "One-Click") {
    return "Unsubscribed.";
  }
  const body = found ? `&body=${encodeURIComponent(found.id)}` : "";
  return sendRedirect(event, `/subscriptions/unsubscribe?done=1${body}`, 303);
});
