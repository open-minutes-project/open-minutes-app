/**
 * A body's coverage: which meetings are missing which records.
 */
import { sql } from "kysely";

import {
  assessMeeting,
  summarizeCoverage,
  type ColumnSummary,
  type CoverageCell,
  type CoverageColumn,
  type CoverageMeetingInput,
  type CoverageRule,
} from "./coverage-assess.ts";
import type { Db } from "./index.ts";
import { localDate } from "./local-dates.ts";
import { conveningBodyName, meetingDisplayTitle } from "./meeting-title.ts";
import type {
  ArtifactType,
  JurisdictionClassification,
  MeetingStatus,
} from "./schema.ts";
import { parseTypeId } from "./typeid.ts";

export interface BodyCoverage {
  /** Whether the body has a recorded legal basis, so state rules apply. */
  hasLegalBasis: boolean;
  /** Rules in force for the body, besides the app's defaults. */
  rules: CoverageRule[];
  meetings: (Omit<CoverageMeetingInput, "types" | "localDate"> & {
    /** The title to show; see `meetingDisplayTitle`. */
    displayTitle: string;
    cells: Record<CoverageColumn, CoverageCell>;
  })[];
  summary: Record<CoverageColumn, ColumnSummary>;
}

/**
 * Loads the rules for a body: its own, plus those of the divisions its
 * jurisdiction lies in (such as its state) when it has a recorded legal basis.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param divisionId The division of the body's jurisdiction.
 * @param classification The kind of jurisdiction, for rules limited to one.
 * @param hasLegalBasis Whether state rules apply.
 * @returns The rules, in ID order.
 */
async function loadRules(
  db: Db,
  bodyId: string,
  divisionId: string,
  classification: JurisdictionClassification,
  hasLegalBasis: boolean,
): Promise<CoverageRule[]> {
  const rows = await db
    .selectFrom("artifact_rule as r")
    .leftJoin("legal_authority as a", "a.id", "r.legal_authority_id")
    .selectAll("r")
    .select(["a.citation", "a.source_url as sourceUrl"])
    .where((eb) =>
      hasLegalBasis
        ? eb.or([
            eb("r.body_id", "=", bodyId),
            eb("r.division_id", "=", divisionId),
            sql<boolean>`substr(${divisionId}, 1, length(r.division_id) + 1) = r.division_id || '/'`,
          ])
        : eb("r.body_id", "=", bodyId),
    )
    .where((eb) =>
      eb.or([
        eb("r.jurisdiction_classification", "is", null),
        eb("r.jurisdiction_classification", "=", classification),
      ]),
    )
    .orderBy("r.id")
    .execute();
  return rows.map((r) => ({
    id: r.id,
    types: JSON.parse(r.artifact_types) as ArtifactType[],
    level: r.level,
    dueDays: r.due_days,
    online: r.online === 1,
    jurisdictionClassification: r.jurisdiction_classification,
    citation: r.citation,
    sourceUrl: r.sourceUrl,
    evidenceUrl: r.evidence_url,
    note: r.note,
    validFrom: r.valid_from,
    validTo: r.valid_to,
  }));
}

/**
 * Finds the state a body's jurisdiction is in, and whether the body has a
 * recorded legal basis.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @returns The context, or `undefined` for an unknown body.
 */
async function loadBodyContext(db: Db, bodyId: string) {
  return await db
    .selectFrom("body as b")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .select([
      "j.classification",
      "j.division_id as divisionId",
      sql<number>`EXISTS (SELECT 1 FROM body_legal_basis AS l WHERE l.body_id = b.id)`.as(
        "hasLegalBasis",
      ),
    ])
    .where("b.id", "=", bodyId)
    .executeTakeFirst();
}

/**
 * A body's meetings up to a moment, latest first, with the types of their
 * meeting-level artifacts that belong to this body or to the whole meeting.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param until UTC ISO 8601; later meetings are left out.
 * @param year Only meetings held in this local calendar year.
 * @returns The meetings: the latest 200, or all of the year's.
 */
async function loadMeetings(
  db: Db,
  bodyId: string,
  until: string,
  year: number | undefined,
): Promise<(CoverageMeetingInput & { displayTitle: string })[]> {
  const rows = await db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .select([
      "m.id",
      "m.title",
      "m.status",
      "m.start_at as startAt",
      "m.time_zone as timeZone",
      "m.closed",
      conveningBodyName().as("conveningBody"),
      sql<string | null>`(
        SELECT group_concat(DISTINCT a.type) FROM artifact AS a
        WHERE a.meeting_id = m.id AND a.type <> 'attachment'
          AND (a.body_id IS NULL OR a.body_id = ${bodyId})
      )`.as("types"),
    ])
    .where("mb.body_id", "=", bodyId)
    .where("m.start_at", "<=", until)
    // A day either side, since the year is local; narrowed below.
    .$if(year !== undefined, (q) =>
      q
        .where("m.start_at", ">=", `${year! - 1}-12-31`)
        .where("m.start_at", "<", `${year! + 1}-01-02`),
    )
    .orderBy("m.start_at", "desc")
    .limit(year === undefined ? 200 : 1000)
    .execute();
  const meetings = rows.map(({ closed, types, conveningBody, ...m }) =>
    Object.assign(m, {
      displayTitle: meetingDisplayTitle(m, conveningBody),
      status: m.status as MeetingStatus,
      closed: closed === 1,
      localDate: localDate(m.startAt, m.timeZone),
      types: types ? (types.split(",") as ArtifactType[]) : [],
    }),
  );
  return year === undefined
    ? meetings
    : meetings.filter((m) => m.localDate.startsWith(`${year}-`));
}

/**
 * Which of a body's meetings are missing which records, judged by its rules
 * and the app's defaults, with a summary per kind of record. Includes
 * meetings up to two weeks ahead, whose agendas may already be due.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param now The current moment, UTC ISO 8601.
 * @param year Only this local calendar year; the latest 200 meetings if left out.
 * @returns The coverage, or `undefined` for an unknown body.
 */
export async function getBodyCoverage(
  db: Db,
  bodyId: string,
  now = new Date().toISOString(),
  year?: number,
): Promise<BodyCoverage | undefined> {
  if (!parseTypeId(bodyId, "body")) return undefined;
  const context = await loadBodyContext(db, bodyId);
  if (!context) return undefined;
  const hasLegalBasis = context.hasLegalBasis === 1;
  const until = new Date(Date.parse(now) + 14 * 86_400_000).toISOString();
  const [rules, meetings] = await Promise.all([
    loadRules(
      db,
      bodyId,
      context.divisionId,
      context.classification,
      hasLegalBasis,
    ),
    loadMeetings(db, bodyId, until, year),
  ]);
  const assessed = meetings.map((m) => ({
    id: m.id,
    title: m.title,
    displayTitle: m.displayTitle,
    status: m.status,
    startAt: m.startAt,
    timeZone: m.timeZone,
    closed: m.closed,
    cells: assessMeeting(m, rules, context.classification, now),
  }));
  return {
    hasLegalBasis,
    rules,
    meetings: assessed,
    summary: summarizeCoverage(assessed.map((m) => m.cells)),
  };
}
