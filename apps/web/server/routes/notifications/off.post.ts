import { buildRemovePushDevices, removePushDevice } from "@pma/db";

/**
 * Turns notifications off for this browser, another device or all of them. A
 * plain form post, so it works without JavaScript.
 * @param event The current request: form fields `device` ("this", "all" or a
 *   device's ID) and, from the account page, `from`.
 * @returns A redirect back to the page the form was on.
 */
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "cache-control", "private, no-store");
  const { device = "", from } = await readForm(event);
  const back = from === "account" ? "/account" : "/favorites";
  if (device === "this") {
    await forgetThisDevice(event);
    return sendRedirect(event, `${back}?notifications=off`, 303);
  }
  if (!(await getSignIn(event))) {
    return sendRedirect(event, `/sign-in?next=${back}`, 303);
  }
  const user = await favoritesOwner(event);
  if (device === "all") {
    await forgetThisDevice(event);
    await runBatch(event, [buildRemovePushDevices(useDb(event), user.id)]);
  } else {
    await removePushDevice(useDb(event), device, user.id);
  }
  return sendRedirect(event, `${back}?notifications=off`, 303);
});
