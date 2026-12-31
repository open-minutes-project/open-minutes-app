import { isPlaceholderEmail } from "@pma/db";
import { z } from "zod";

const email = z
  .email()
  .max(254)
  .refine((address) => !isPlaceholderEmail(address));

/**
 * Asks Better Auth to email a sign-in link (ADR 0012). A plain form post, so
 * it works without JavaScript. Goes through Better Auth's HTTP handler so its
 * per-IP rate limit applies.
 * @param event The current request: form fields `email` and `next`.
 * @returns A redirect to "check your email", or back to the form.
 */
export default defineEventHandler(async (event) => {
  const form = await readForm(event);
  const address = (form.email ?? "").trim();
  const next = safeNext(form.next);
  const back = (error: string) =>
    sendRedirect(
      event,
      `/sign-in?error=${error}&next=${encodeURIComponent(next)}`,
      303,
    );
  if (!email.safeParse(address).success) return back("email");
  if (!(await passesTurnstile(event, form[TURNSTILE_FIELD]))) {
    return back("check");
  }
  const origin = getRequestURL(event).origin;
  const response = await useAuth(event).handler(
    new Request(`${origin}/api/auth/sign-in/magic-link`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        "cf-connecting-ip": getRequestHeader(event, "cf-connecting-ip") ?? "",
      },
      body: JSON.stringify({
        email: address,
        callbackURL: next,
        newUserCallbackURL: next,
        errorCallbackURL: `/sign-in?error=link&next=${encodeURIComponent(next)}`,
      }),
    }),
  );
  if (response.status === 429) return back("limit");
  if (!response.ok) return back("unavailable");
  return sendRedirect(
    event,
    `/sign-in/sent?next=${encodeURIComponent(next)}`,
    303,
  );
});
