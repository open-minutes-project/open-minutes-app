import { requestContributor } from "@pma/db";

/**
 * A reader asks to become a contributor. An admin decides on the people page.
 * @param event The current request: form field `why`.
 * @returns A redirect to the account page.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "contributor:request");
  const why = ((await readForm(event)).why ?? "").trim();
  if (!why || why.length > 2000) {
    return sendRedirect(event, "/account?error=why#contribute", 303);
  }
  await requestContributor(
    useDb(event),
    user.id,
    why,
    new Date().toISOString(),
  );
  return sendRedirect(event, "/account?requested=1#contribute", 303);
});
