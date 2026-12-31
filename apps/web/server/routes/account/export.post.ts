import { exportAccount } from "@pma/db";

/**
 * Downloads everything stored about the signed-in person's account, except
 * secrets (ADR 0027). A plain form post, so it works without JavaScript.
 * @param event The current request.
 * @returns A JSON file, or a redirect to sign in again.
 */
export default defineEventHandler(async (event) => {
  const user = await recentUserOrRedirect(event, "/account#your-data");
  if (!user) return;
  const now = new Date().toISOString();
  const file = await exportAccount(
    useDb(event),
    { userId: user.id, siteUrl: siteOrigin(event) },
    now,
  );
  setResponseHeaders(event, {
    "content-type": "application/json; charset=utf-8",
    "content-disposition": `attachment; filename="open-minutes-account-${now.slice(0, 10)}.json"`,
  });
  return `${JSON.stringify(file, null, 2)}\n`;
});
