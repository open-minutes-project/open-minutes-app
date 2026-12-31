import { buildSetReaderSuggestions } from "@pma/db";

/**
 * Stops or resumes suggestions from readers (ADR 0028). A plain form post
 * from `/review`.
 * @param event The current request; form field `open` ("1" or "0").
 * @returns A redirect back to the queue.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "review");
  const open = (await readForm(event)).open === "1";
  await runBatch(
    event,
    buildSetReaderSuggestions(
      useDb(event),
      open,
      actorOf(user),
      new Date().toISOString(),
    ),
  );
  return sendRedirect(event, `/review?done=${open ? "resume" : "stop"}`, 303);
});
