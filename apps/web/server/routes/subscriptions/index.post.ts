import { isPlaceholderEmail } from "@pma/db";
import { z } from "zod";

const email = z
  .email()
  .max(254)
  .refine((address) => !isPlaceholderEmail(address));

/**
 * Signs an address up for a body's email updates and sends the confirmation.
 * A plain form post, so it works without JavaScript.
 * @param event The current request: form fields `email` and `body`.
 * @returns A redirect to the "check your email" page, or back to the form's
 *   page, which says so when sign-ups are closed.
 */
export default defineEventHandler(async (event) => {
  const form: unknown = await readBody(event);
  const address = formField(form, "email").trim();
  const bodyId = formField(form, "body");
  const query = `body=${encodeURIComponent(bodyId)}`;
  // Pages cached or left open from before sign-ups closed still post here.
  if (!emailSignUpsOpen) {
    return sendRedirect(event, `/subscriptions/new?${query}`, 303);
  }
  if (!email.safeParse(address).success) {
    return sendRedirect(event, `/subscriptions/new?${query}&error=email`, 303);
  }
  if (!(await signUp(event, address, bodyId))) {
    throw createError({ statusCode: 404, statusMessage: "No such body" });
  }
  return sendRedirect(event, `/subscriptions/sent?${query}`, 303);
});
