/**
 * People and memberships (issue #16): who sits on a body, and every seat a
 * person has held.
 */
import type { BodyRef } from "./body-detail.ts";
import type { Db } from "./index.ts";
import { parseTypeId } from "./typeid.ts";

export interface Member {
  membershipId: string;
  person: { id: string; name: string };
  role: string;
  /** The jurisdiction the person represents, when not the body's own. */
  onBehalfOf: BodyRef | null;
  startDate: string | null;
  endDate: string | null;
}

export interface PersonDetail {
  id: string;
  name: string;
  url: string | null;
  memberships: {
    id: string;
    body: BodyRef;
    jurisdiction: BodyRef;
    role: string;
    onBehalfOf: BodyRef | null;
    startDate: string | null;
    endDate: string | null;
  }[];
}

/**
 * A body's members on a date: seats with no end date, or ending on or after
 * it. Ordered by role (chairs first) and then name.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param today The date to check, `YYYY-MM-DD`; defaults to today in UTC.
 * @returns Current members, or an empty list when none are known.
 */
export async function listCurrentMembers(
  db: Db,
  bodyId: string,
  today = new Date().toISOString().slice(0, 10),
): Promise<Member[]> {
  const rows = await db
    .selectFrom("membership as m")
    .innerJoin("person as p", "p.id", "m.person_id")
    .leftJoin("jurisdiction as j", "j.id", "m.on_behalf_of_id")
    .select([
      "m.id as membershipId",
      "p.id as personId",
      "p.name as personName",
      "m.role",
      "j.id as jId",
      "j.name as jName",
      "m.start_date as startDate",
      "m.end_date as endDate",
    ])
    .where("m.body_id", "=", bodyId)
    .where((eb) =>
      eb.or([eb("m.end_date", "is", null), eb("m.end_date", ">=", today)]),
    )
    .where((eb) =>
      eb.or([eb("m.start_date", "is", null), eb("m.start_date", "<=", today)]),
    )
    .orderBy((eb) =>
      eb.case().when("m.role", "like", "%chair%").then(0).else(1).end(),
    )
    .orderBy((eb) => eb.fn.coalesce("p.sort_name", "p.name"))
    .execute();
  return rows.map(({ personId, personName, jId, jName, ...rest }) =>
    Object.assign(rest, {
      person: { id: personId, name: personName },
      onBehalfOf: jId && jName ? { id: jId, name: jName } : null,
    }),
  );
}

/**
 * One person with every membership, current ones first.
 * @param db The database.
 * @param id A person TypeID, such as from a URL.
 * @returns The person, or `undefined` if the ID is malformed or unknown.
 */
export async function getPerson(
  db: Db,
  id: string,
): Promise<PersonDetail | undefined> {
  if (!parseTypeId(id, "person")) return undefined;
  const person = await db
    .selectFrom("person")
    .select(["id", "name", "url"])
    .where("id", "=", id)
    .executeTakeFirst();
  if (!person) return undefined;
  const rows = await db
    .selectFrom("membership as m")
    .innerJoin("body as b", "b.id", "m.body_id")
    .innerJoin("jurisdiction as bj", "bj.id", "b.jurisdiction_id")
    .leftJoin("jurisdiction as j", "j.id", "m.on_behalf_of_id")
    .select([
      "m.id",
      "b.id as bodyId",
      "b.name as bodyName",
      "bj.id as bjId",
      "bj.name as bjName",
      "m.role",
      "j.id as jId",
      "j.name as jName",
      "m.start_date as startDate",
      "m.end_date as endDate",
    ])
    .where("m.person_id", "=", id)
    .orderBy((eb) => eb.fn.coalesce("m.end_date", eb.val("9999")), "desc")
    .orderBy("m.start_date", "desc")
    .execute();
  return Object.assign(person, {
    memberships: rows.map(
      ({ bodyId, bodyName, bjId, bjName, jId, jName, ...rest }) =>
        Object.assign(rest, {
          body: { id: bodyId, name: bodyName },
          jurisdiction: { id: bjId, name: bjName },
          onBehalfOf: jId && jName ? { id: jId, name: jName } : null,
        }),
    ),
  });
}
