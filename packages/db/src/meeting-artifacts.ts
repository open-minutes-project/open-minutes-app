/**
 * A meeting's artifacts and their versions, for the meeting page.
 */
import type { Db } from "./index.ts";
import type { Artifact, ArtifactVersion } from "./meeting-detail.ts";
import { recordProvenance } from "./record-provenance.ts";

/**
 * Loads a meeting's artifacts with every version, newest first.
 * @param db The database.
 * @param id A meeting TypeID.
 * @returns Artifacts ordered by type and sequence.
 */
export async function loadArtifacts(db: Db, id: string): Promise<Artifact[]> {
  const [artifacts, versions] = await Promise.all([
    db
      .selectFrom("artifact")
      .leftJoin("transcript as t", "t.artifact_id", "artifact.id")
      .select([
        "id",
        "agenda_item_id as agendaItemId",
        "body_id as bodyId",
        "type",
        "title",
        "sequence",
        "origin",
        "artifact.source_id as sourceId",
        "artifact.content_checked_at as contentCheckedAt",
        "t.model",
        "t.artifact_version_id as parsedVersion",
      ])
      .where("meeting_id", "=", id)
      .orderBy("type")
      .orderBy("sequence")
      .execute(),
    loadVersions(db, id),
  ]);
  const byArtifact = Map.groupBy(versions, (v) => v.artifactId);
  return artifacts.map(
    ({ sourceId, contentCheckedAt, model, parsedVersion, ...artifact }) => {
      const history = byArtifact.get(artifact.id) ?? [];
      const version = parsedVersion
        ? history.find((v) => v.id === parsedVersion)
        : history[0];
      return Object.assign(artifact, {
        versions: history,
        provenance: recordProvenance(artifact.type, {
          sourceId,
          contentCheckedAt,
          model,
          origin: artifact.origin,
          versionId: version?.id ?? null,
          sourceUrl: version?.sourceUrl ?? null,
          retrievedAt: version?.retrievedAt ?? null,
          stage: version?.stage ?? null,
          linkCheckedAt: version?.link?.checkedAt ?? null,
        }),
      });
    },
  );
}

/**
 * Loads every version of a meeting's artifacts, newest first, with what
 * link-health checks found about each URL.
 * @param db The database.
 * @param id A meeting TypeID.
 * @returns The versions.
 */
async function loadVersions(db: Db, id: string): Promise<ArtifactVersion[]> {
  const rows = await db
    .selectFrom("artifact_version as v")
    .innerJoin("artifact as a", "a.id", "v.artifact_id")
    .leftJoin("link_check as c", "c.url", "v.source_url")
    .select([
      "c.status as linkStatus",
      "c.checked_at as linkCheckedAt",
      "c.final_url as linkFinalUrl",
      "c.archive_url as linkArchiveUrl",
      "v.id",
      "v.artifact_id as artifactId",
      "v.source_url as sourceUrl",
      "v.retrieved_at as retrievedAt",
      "v.media_type as mediaType",
      "v.byte_size as byteSize",
      "v.content_hash as contentHash",
      "v.stage",
    ])
    .where("a.meeting_id", "=", id)
    .orderBy("v.retrieved_at", "desc")
    .orderBy("v.created_at", "desc")
    .orderBy("v.id", "desc")
    .execute();
  return rows.map(
    ({ linkStatus, linkCheckedAt, linkFinalUrl, linkArchiveUrl, ...v }) =>
      Object.assign(v, {
        link: linkStatus
          ? {
              status: linkStatus,
              checkedAt: linkCheckedAt,
              finalUrl: linkFinalUrl,
              archiveUrl: linkArchiveUrl,
            }
          : null,
      }),
  );
}
