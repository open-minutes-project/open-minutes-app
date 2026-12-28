/**
 * The full view of one body for its page: jurisdiction, parent,
 * subcommittees, other names and lifecycle links.
 */
import { activeBodyCountInPlace, isSoleActiveBody } from "./body-sole.ts";
import type { Db } from "./index.ts";
import type { BodyClassification, BodyRelationKind } from "./schema.ts";
import { parseTypeId } from "./typeid.ts";

export interface BodyRef {
  id: string;
  name: string;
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
  /** The body whose members also meet as this one. */
  membersFrom: BodyRef | null;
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
  /** The jurisdiction's IANA time zone. */
  timeZone: string;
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
    .leftJoin("body as m", "m.id", "b.members_from_body_id")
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
      "j.time_zone as timeZone",
      activeBodyCountInPlace().as("activeBodyCount"),
      "p.id as parentId",
      "p.name as parentName",
      "m.id as membersFromId",
      "m.name as membersFromName",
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
 * One body with its jurisdiction, parent, subcommittees, other names
 * and lifecycle links.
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
    parentId,
    parentName,
    membersFromId,
    membersFromName,
    activeBodyCount,
    ...body
  } = row;
  const [subcommittees, otherNames, relations] = await Promise.all([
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
  ]);
  return Object.assign(body, {
    isSoleBody: isSoleActiveBody(body.dissolutionDate, activeBodyCount),
    jurisdiction: { id: jurisdictionId, name: jurisdictionName },
    parent: parentId && parentName ? { id: parentId, name: parentName } : null,
    membersFrom:
      membersFromId && membersFromName
        ? { id: membersFromId, name: membersFromName }
        : null,
    subcommittees,
    otherNames,
    relations,
  });
}
