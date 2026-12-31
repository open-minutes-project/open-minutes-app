import { getMeta, PUSH_PUBLIC_KEY } from "@pma/db";

/**
 * The signed-in person's devices with notifications, for their pages only.
 * @param event The current request.
 * @returns The key a browser subscribes with, null while notifications can't
 *   be sent; and each device's date, newest first.
 */
export default defineEventHandler(async (event) => {
  const user = await favoritesOwner(event);
  const [publicKey, devices] = await Promise.all([
    getMeta(useDb(event), PUSH_PUBLIC_KEY),
    myDevices(event, user.id),
  ]);
  return { publicKey: publicKey ?? null, devices };
});
