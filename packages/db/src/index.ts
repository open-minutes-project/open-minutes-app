import type { D1Database } from "@cloudflare/workers-types";
import { Kysely } from "kysely";

import { d1Dialect } from "./d1-dialect.ts";
import type { Database } from "./schema.ts";

export type * from "./schema.ts";
export * from "./bodies.ts";
export * from "./body-directory.ts";
export * from "./accounts.ts";
export * from "./account-data.ts";
export * from "./account-deletion.ts";
export * from "./account-email.ts";
export * from "./account-export.ts";
export * from "./account-security.ts";
export * from "./admin-activity.ts";
export * from "./admin-jobs.ts";
export * from "./admin-overview.ts";
export * from "./admin-panels.ts";
export * from "./artifacts.ts";
export * from "./record-provenance.ts";
export * from "./agenda-transcript-start.ts";
export * from "./audit.ts";
export * from "./auth-cleanup.ts";
export * from "./backfills.ts";
export * from "./backfill-actions.ts";
export * from "./backfill-list.ts";
export * from "./backfill-rechecks.ts";
export * from "./backfill-runs.ts";
export * from "./body-detail.ts";
export * from "./body-edits.ts";
export * from "./body-parents.ts";
export * from "./body-sole.ts";
export * from "./contributed-records.ts";
export * from "./coverage.ts";
export * from "./coverage-assess.ts";
export * from "./directory.ts";
export * from "./tracking.ts";
export * from "./email-log.ts";
export * from "./edit-utils.ts";
export * from "./jurisdiction-edits.ts";
export * from "./limits.ts";
export * from "./archive-lookups.ts";
export * from "./link-corrections.ts";
export * from "./link-health.ts";
export * from "./link-reports.ts";
export type { FeedBody } from "./feed-bodies.ts";
export * from "./favorite-list.ts";
export * from "./favorite-news.ts";
export * from "./favorites.ts";
export * from "./feeds.ts";
export * from "./jurisdictions.ts";
export * from "./job-run-actions.ts";
export * from "./job-run-changes.ts";
export * from "./job-run-page.ts";
export * from "./job-run-progress.ts";
export * from "./job-run-queries.ts";
export * from "./job-run-steps.ts";
export * from "./job-run-types.ts";
export * from "./job-runs.ts";
export * from "./mcp-connections.ts";
export * from "./mcp-plan-read.ts";
export * from "./mcp-plans.ts";
export * from "./meeting-detail.ts";
export * from "./meeting-admin-edits.ts";
export * from "./meeting-admin-form.ts";
export * from "./meeting-transcription.ts";
export * from "./meeting-edits.ts";
export * from "./meeting-label.ts";
export * from "./meeting-neighbors.ts";
export * from "./meeting-title.ts";
export * from "./meetings.ts";
export * from "./meeting-downloads.ts";
export * from "./nav.ts";
export * from "./nearby.ts";
export * from "./youtube.ts";
export type { County, ZipCounty } from "./zip-county.ts";
export * from "./news-rule.ts";
export * from "./notices.ts";
export * from "./plugin-versions.ts";
export * from "./press.ts";
export * from "./press-links.ts";
export * from "./press-list.ts";
export * from "./press-save.ts";
export * from "./proposal-limits.ts";
export * from "./proposal-wording.ts";
export * from "./proposals.ts";
export * from "./provenance.ts";
export * from "./push-devices.ts";
export { maxPushesPerDay, pushWindowEnd } from "./push-limits.ts";
export * from "./push-news.ts";
export * from "./reader-suggestions.ts";
export * from "./rate-limits.ts";
export * from "./recording-channels.ts";
export * from "./recovery-codes.ts";
export * from "./local-dates.ts";
export * from "./schedules.ts";
export * from "./schedule-pauses.ts";
export * from "./schedule-page.ts";
export * from "./saved.ts";
export * from "./saved-list.ts";
export * from "./saved-searches.ts";
export * from "./search.ts";
export * from "./search-count.ts";
export type { SearchParams } from "./search-conditions.ts";
export type {
  SearchGroup,
  SearchMeeting,
  SearchResult,
} from "./search-result.ts";
export * from "./sitemap.ts";
export * from "./search-text.ts";
export * from "./source-alerts.ts";
export * from "./source-list.ts";
export * from "./source-overview.ts";
export * from "./source-save.ts";
export * from "./sources.ts";
export * from "./speaker-label-redo.ts";
export * from "./speaker-candidates.ts";
export * from "./speaker-changes.ts";
export * from "./speaker-mentions.ts";
export * from "./speaker-sheet.ts";
export * from "./speaker-suggest.ts";
export * from "./source-runs.ts";
export * from "./subscriptions.ts";
export * from "./title-rules.ts";
export * from "./transcription.ts";
export * from "./transcription-admin.ts";
export * from "./transcription-budget.ts";
export * from "./transcription-claim.ts";
export * from "./transcription-failure.ts";
export * from "./transcription-progress.ts";
export * from "./transcription-queue.ts";
export * from "./transcription-workers.ts";
export * from "./transcript-save.ts";
export * from "./transcript-status.ts";
export * from "./transcript-lines.ts";
export * from "./transcript-speakers.ts";
export * from "./transcripts.ts";
export * from "./typeid.ts";
export * from "./video-backfill.ts";

export type Db = Kysely<Database>;

/**
 * Wraps a D1 binding in a typed Kysely instance. Reads it runs in the same
 * turn, such as under one `Promise.all`, go to D1 as one batch
 * (`d1-dialect.ts`), so make one per request and share it.
 * @param database A D1 binding, such as `env.DB`.
 * @returns A Kysely instance typed with this package's schema.
 */
export function createDb(database: D1Database): Db {
  return new Kysely<Database>({ dialect: d1Dialect(database) });
}

/**
 * Reads one `app_meta` value.
 * @param db The database.
 * @param key The setting to read, such as `"site_name"`.
 * @returns The value, or `undefined` if the key isn't set.
 */
export async function getMeta(
  db: Db,
  key: string,
): Promise<string | undefined> {
  const row = await db
    .selectFrom("app_meta")
    .select("value")
    .where("key", "=", key)
    .executeTakeFirst();
  return row?.value;
}
