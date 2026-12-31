import { savedInMeeting } from "@pma/db";

/**
 * What the signed-in person saved from one meeting. Its page asks for this
 * apart from the meeting, which is cached for everyone.
 * @param event The current request; `id` is a meeting TypeID.
 * @returns Whether the meeting is saved, and which moments are.
 */
export default defineEventHandler(async (event) => {
  const user = await savedOwner(event);
  const id = getRouterParam(event, "id") ?? "";
  return await savedInMeeting(useDb(event), user.id, id);
});
