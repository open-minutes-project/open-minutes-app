/**
 * Saving transcripts lives in `@pma/db` (`transcript-save.ts`), so the web
 * app can save what transcription workers post. Re-exported for the ingest
 * Worker's modules.
 */
export {
  storeTranscript,
  type TranscriptFile,
  type TranscriptStoreDeps,
} from "@pma/db";
