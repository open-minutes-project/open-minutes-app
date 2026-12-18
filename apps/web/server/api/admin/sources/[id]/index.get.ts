import {
  getSourceCoverage,
  getSourceDetail,
  listSourceRecordingChannels,
  type RecordingChannelRow,
  type SourceDetail,
  type SourceYear,
} from "@pma/db";

/** A source's page: its settings, runs, backfills, coverage and channels. */
type SourcePageResponse = SourceDetail & {
  coverageByYear: SourceYear[];
  recordingChannels: RecordingChannelRow[];
};

/**
 * One source with its settings, body mappings, latest runs, meetings by year
 * and the recording channels of its bodies.
 * @param event The current request; `id` is a source TypeID.
 * @returns The source.
 */
export default defineEventHandler(
  async (event): Promise<SourcePageResponse> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    const db = useDb(event);
    const source = await getSourceDetail(db, getRouterParam(event, "id") ?? "");
    if (!source) {
      throw createError({ statusCode: 404, statusMessage: "No such source" });
    }
    const [coverageByYear, recordingChannels] = await Promise.all([
      getSourceCoverage(db, source.id),
      listSourceRecordingChannels(db, source.id),
    ]);
    return { ...source, coverageByYear, recordingChannels };
  },
);
