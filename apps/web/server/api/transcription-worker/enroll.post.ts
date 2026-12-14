import {
  enrollTranscriptionWorker,
  TranscriptionEnrollmentError,
} from "../../utils/transcription-enrollment";

/**
 * Exchanges an approved device session for one named transcription worker and
 * its dedicated worker token. Only the bearer header is consulted.
 * @param event The current request.
 * @returns The new worker and its one-time token.
 */
export default defineEventHandler(async (event) => {
  const body = (await readBody(event)) as { name?: unknown } | null;
  try {
    return await enrollTranscriptionWorker({
      auth: useAuth(event),
      db: useDb(event),
      authorization: getRequestHeader(event, "authorization"),
      name: body?.name,
    });
  } catch (error) {
    if (error instanceof TranscriptionEnrollmentError) {
      throw createError({
        statusCode: error.statusCode,
        statusMessage: error.message,
        data:
          error.statusCode === 422
            ? { error: error.code, issues: [error.message] }
            : { error: error.code },
      });
    }
    throw error;
  }
});
