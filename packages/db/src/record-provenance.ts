import type { ArtifactType, MinutesStage, TranscriptOrigin } from "./schema.ts";

/** Public fields only. A link check says nothing about the accuracy of a record. */
export interface RecordProvenance {
  type: ArtifactType;
  origin: TranscriptOrigin | "publisher" | null;
  model: string | null;
  versionId: string | null;
  stage: MinutesStage | null;
  sourceUrl: string | null;
  retrievedAt: string | null;
  contentCheckedAt: string | null;
  linkCheckedAt: string | null;
}

/**
 * Project only citable data, even when the input also holds raw import fields.
 * @param type The type of record.
 * @param row The version used for the text or document.
 * @returns An explicit null for each unknown or inapplicable field.
 */
export function recordProvenance(
  type: ArtifactType,
  row: Omit<RecordProvenance, "type"> & { sourceId: string | null },
): RecordProvenance {
  return {
    type,
    origin:
      type === "transcript" ? row.origin : row.sourceId ? "publisher" : null,
    model: type === "transcript" ? row.model : null,
    versionId: row.versionId,
    stage: row.stage,
    sourceUrl: row.sourceUrl,
    retrievedAt: row.retrievedAt,
    contentCheckedAt: row.contentCheckedAt,
    linkCheckedAt: row.linkCheckedAt,
  };
}

/** Columns shared by transcript and search queries. Source ownership stays internal. */
export const provenanceColumns = [
  "a.origin",
  "a.source_id as sourceId",
  "a.content_checked_at as contentCheckedAt",
  "v.source_url as sourceUrl",
  "v.retrieved_at as retrievedAt",
  "v.id as versionId",
  "v.stage",
  "t.model",
  "c.checked_at as linkCheckedAt",
] as const;
