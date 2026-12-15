import {
  archiveDownloadUrl,
  authenticateTranscriptionWorker,
  youtubeWatchUrl,
  type ClaimedJob,
  type TranscriptionAudioSource,
} from "@pma/db";
import type { H3Event } from "h3";
import { z } from "zod";

const claimBody = z
  .object({
    capabilities: z
      .object({
        audioSources: z
          .array(z.enum(["archive", "youtube"]))
          .min(1)
          .max(2),
      })
      .strict()
      .optional(),
  })
  .strict();

/** What a worker may ask to claim. */
export type ClaimCapabilities =
  | { ok: true; audioSources: TranscriptionAudioSource[] }
  | { ok: false; issues: string[] };

/**
 * Reads the optional audio-source capabilities in a claim request.
 * @param body The parsed JSON body, or undefined when it is empty.
 * @returns The requested sources, Archive only for a legacy worker.
 */
export function readClaimCapabilities(body?: unknown): ClaimCapabilities {
  if (body === undefined || body === null) {
    return { ok: true, audioSources: ["archive"] };
  }
  const parsed = claimBody.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => issue.message),
    };
  }
  return {
    ok: true,
    audioSources: parsed.data.capabilities?.audioSources ?? ["archive"],
  };
}

/** The audio fields a claimed job returns. */
type ClaimedAudio =
  | { audioSource: "archive"; audioUrl: string }
  | { audioSource: "youtube"; sourceUrl: string };

/** What a worker gets for a claimed job. */
export type ClaimedJobResponse = {
  id: string;
  audioSeconds: number;
  language: string;
  leaseUntil: string;
} & ClaimedAudio;

/**
 * Shapes a claimed job for the worker API.
 * @param job The claimed database job.
 * @returns The response for an Archive or YouTube source.
 */
export function workerClaimResponse(job: ClaimedJob): ClaimedJobResponse {
  const common = {
    id: job.youtubeId,
    audioSeconds: job.audioSeconds,
    language: "en",
    leaseUntil: job.leaseUntil,
  };
  return job.audioSource === "archive"
    ? {
        ...common,
        audioSource: "archive",
        audioUrl: archiveDownloadUrl(job.archiveItem, job.audioFile),
      }
    : {
        ...common,
        audioSource: "youtube",
        sourceUrl: youtubeWatchUrl(job.youtubeId),
      };
}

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
