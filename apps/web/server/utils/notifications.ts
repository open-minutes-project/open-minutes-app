import { listPushDevices, removePushDevice } from "@pma/db";
import type { H3Event } from "h3";

/**
 * Remembers which device this browser is, so that signing out can turn its
 * notifications off, even without JavaScript or after the sign-in ends.
 */
const deviceCookie = "notification_device";

const cookieRules = {
  path: "/",
  httpOnly: true,
  sameSite: "lax",
} as const;

/**
 * Marks this browser as a device with notifications.
 * @param event The current request.
 * @param id The device.
 */
export function rememberDevice(event: H3Event, id: string): void {
  setCookie(event, deviceCookie, id, {
    ...cookieRules,
    secure: getRequestURL(event).protocol === "https:",
    // The longest that browsers keep one.
    maxAge: 400 * 24 * 60 * 60,
  });
}

/**
 * Turns notifications off for this browser, whoever turned them on.
 * @param event The current request.
 * @returns Nothing.
 */
export async function forgetThisDevice(event: H3Event): Promise<void> {
  const id = getCookie(event, deviceCookie);
  if (!id) return;
  await removePushDevice(useDb(event), id);
  deleteCookie(event, deviceCookie, cookieRules);
}

/**
 * An account's devices with notifications, and which one this is.
 * @param event The current request.
 * @param userId The account.
 * @returns Each device's ID and date, newest first.
 */
export async function myDevices(
  event: H3Event,
  userId: string,
): Promise<{ id: string; addedOn: string; current: boolean }[]> {
  const here = getCookie(event, deviceCookie);
  const devices = await listPushDevices(useDb(event), userId);
  return devices.map((d) => Object.assign(d, { current: d.id === here }));
}
