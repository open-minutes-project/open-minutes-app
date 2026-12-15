/**
 * The full view of one body for its page: jurisdiction, parent,
 * subcommittees, other names, lifecycle links and legal basis.
 */
import { profileFor } from "@pma/legal";
import { sql } from "kysely";

import type { Db } from "./index.ts";
import type {
  BodyClassification,
  BodyRelationKind,
  SubjectKind,
} from "./schema.ts";
import { parseTypeId } from "./typeid.ts";

export interface BodyRef {
  id: string;
  name: string;
}

export interface BodyLegalBasis {
  subjectKind: SubjectKind;
  authority: {
    citation: string;
    label: string;
    sourceUrl: string | null;
  } | null;
  actsThrough: BodyRef | null;
  validFrom: string | null;
  validTo: string | null;
  evidenceUrl: string | null;
  note: string | null;
  verifiedAt: string | null;
}

export interface BodyDetail {
  id: string;
  name: string;
  classification: BodyClassification;
  description: string | null;
  url: string | null;
  foundingDate: string | null;
  dissolutionDate: string | null;
  /** Whether this is the only current body in its place. */
  isSoleBody: boolean;
  jurisdiction: BodyRef;
  parent: BodyRef | null;
  subcommittees: BodyRef[];
  otherNames: {
    name: string;
    startDate: string | null;
    endDate: string | null;
    note: string | null;
  }[];
  /** Lifecycle links, from this body's side: "succeeded by X", "merged into X". */
  relations: {
    kind: BodyRelationKind;
    direction: "to" | "from";
    body: BodyRef;
    date: string | null;
  }[];
  legalBasis: BodyLegalBasis[];
  /** The jurisdiction's IANA time zone. */
  timeZone: string;
  /** The open meetings law of the body's state, when in the US. */
  stateLaw: {
    state: string;
    name: string;
    citation: string;
    /** Whether the name and citation were checked against the law's text. */
    verified: boolean;
  } | null;
}

/**
 * The open meetings law of the state a division lies in.
 * @param divisionId The jurisdiction's division.
 * @returns The law, or null outside the US.
 */
function stateLaw(divisionId: string): BodyDetail["stateLaw"] {
  const profile = profileFor(divisionId);
  if (!profile) return null;
  return {
    state: profile.name,
    name: profile.act.name,
    citation: profile.act.citation,
    verified: profile.verifiedAt !== undefined,
  };
}

/**
 * Loads a body's own row with its jurisdiction and parent names.
 * @param db The database.
 * @param id A body TypeID.
 * @returns The row, or `undefined` if there's no such body.
 */
async function loadBodyRow(db: Db, id: string) {
  return await db
    .selectFrom("body as b")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .leftJoin("body as p", "p.id", "b.parent_id")
    .select([
      "b.id",
      "b.name",
      "b.classification",
      "b.description",
      "b.url",
      "b.founding_date as foundingDate",
      "b.dissolution_date as dissolutionDate",
      "j.id as jurisdictionId",
      "j.name as jurisdictionName",
      "j.division_id as divisionId",
      "j.time_zone as timeZone",
      sql<number>`(
        SELECT COUNT(*)
        FROM body AS active_body
        WHERE active_body.jurisdiction_id = b.jurisdiction_id
          AND active_body.dissolution_date IS NULL
      )`.as("activeBodyCount"),
      "p.id as parentId",
      "p.name as parentName",
    ])
    .where("b.id", "=", id)
    .executeTakeFirst();
}

/**
 * Loads a body's lifecycle links in both directions.
 * @param db The database.
 * @param id A body TypeID.
 * @returns Links from this body's side.
 */
async function loadRelations(
  db: Db,
  id: string,
): Promise<BodyDetail["relations"]> {
  const [outgoing, incoming] = await Promise.all([
    db
      .selectFrom("body_relation as r")
      .innerJoin("body as o", "o.id", "r.other_body_id")
      .select(["r.kind", "r.date", "o.id", "o.name"])
      .where("r.body_id", "=", id)
      .execute(),
    db
      .selectFrom("body_relation as r")
      .innerJoin("body as o", "o.id", "r.body_id")
      .select(["r.kind", "r.date", "o.id", "o.name"])
      .where("r.other_body_id", "=", id)
      .execute(),
  ]);
  return [
    ...outgoing.map((r) => toRelation(r, "to")),
    ...incoming.map((r) => toRelation(r, "from")),
  ];
}

/**
 * Shapes one relation row.
 * @param row The joined row.
 * @param row.kind The relation kind.
 * @param row.date When it took effect.
 * @param row.id The other body's ID.
 * @param row.name The other body's name.
 * @param direction Whether this body is the subject (`to`) or the object.
 * @returns The relation as seen from this body.
 */
function toRelation(
  row: {
    kind: BodyRelationKind;
    date: string | null;
    id: string;
    name: string;
  },
  direction: "to" | "from",
): BodyDetail["relations"][number] {
  return {
    kind: row.kind,
    direction,
    body: { id: row.id, name: row.name },
    date: row.date,
  };
}

/**
 * Loads a body's legal basis rows with their citations.
 * @param db The database.
 * @param id A body TypeID.
 * @returns Legal basis entries in the order they were recorded.
 */
async function loadLegalBasis(db: Db, id: string): Promise<BodyLegalBasis[]> {
  const rows = await db
    .selectFrom("body_legal_basis as l")
    .leftJoin("legal_authority as a", "a.id", "l.legal_authority_id")
    .leftJoin("body as t", "t.id", "l.acts_through_body_id")
    .select([
      "l.subject_kind as subjectKind",
      "a.citation",
      "a.label",
      "a.source_url as sourceUrl",
      "t.id as actsThroughId",
      "t.name as actsThroughName",
      "l.valid_from as validFrom",
      "l.valid_to as validTo",
      "l.evidence_url as evidenceUrl",
      "l.note",
      "l.verified_at as verifiedAt",
    ])
    .where("l.body_id", "=", id)
    .orderBy("l.id")
    .execute();
  return rows.map(
    ({ citation, label, sourceUrl, actsThroughId, actsThroughName, ...rest }) =>
      Object.assign(rest, {
        authority: citation && label ? { citation, label, sourceUrl } : null,
        actsThrough:
          actsThroughId && actsThroughName
            ? { id: actsThroughId, name: actsThroughName }
            : null,
      }),
  );
}

/**
 * One body with its jurisdiction, parent, subcommittees, other names,
 * lifecycle links and legal basis.
 * @param db The database.
 * @param id A body TypeID, such as from a URL.
 * @returns The body, or `undefined` if the ID is malformed or unknown.
 */
export async function getBody(
  db: Db,
  id: string,
): Promise<BodyDetail | undefined> {
  if (!parseTypeId(id, "body")) return undefined;
  const row = await loadBodyRow(db, id);
  if (!row) return undefined;
  const {
    jurisdictionId,
    jurisdictionName,
    divisionId,
    parentId,
    parentName,
    activeBodyCount,
    ...body
  } = row;
  const [subcommittees, otherNames, relations, legalBasis] = await Promise.all([
    db
      .selectFrom("body")
      .select(["id", "name"])
      .where("parent_id", "=", id)
      .orderBy("name")
      .execute(),
    db
      .selectFrom("body_other_name")
      .select([
        "name",
        "start_date as startDate",
        "end_date as endDate",
        "note",
      ])
      .where("body_id", "=", id)
      .orderBy("end_date", "desc")
      .execute(),
    loadRelations(db, id),
    loadLegalBasis(db, id),
  ]);
  return Object.assign(body, {
    isSoleBody: body.dissolutionDate === null && Number(activeBodyCount) === 1,
    jurisdiction: { id: jurisdictionId, name: jurisdictionName },
    parent: parentId && parentName ? { id: parentId, name: parentName } : null,
    subcommittees,
    otherNames,
    relations,
    legalBasis,
    stateLaw: stateLaw(divisionId),
  });
}
