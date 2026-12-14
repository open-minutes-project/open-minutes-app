import { authenticateTranscriptionWorker } from "@pma/db";
import type { H3Event } from "h3";

/**
 * Stops the request unless it carries a transcription worker's token, made
 * at /admin/transcription.
 * @param event The current request.
 * @returns The worker.
 */
export async function requireWorker(
  event: H3Event,
): Promise<{ id: string; name: string }> {
  const header = getRequestHeader(event, "authorization") ?? "";
  const token = /^Bearer\s+(\S+)$/iu.exec(header)?.[1];
  const worker = token
    ? await authenticateTranscriptionWorker(useDb(event), token, new Date())
    : undefined;
  if (!worker) {
    setResponseHeader(event, "www-authenticate", "Bearer");
    throw createError({
      statusCode: 401,
      statusMessage: "A transcription worker token is required",
    });
  }
  return worker;
}
