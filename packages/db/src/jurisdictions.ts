/**
 * Adding a place from the admin's "Add a place" flow: its division (an OCD
 * division), the jurisdiction, the bodies picked from its meeting platform, and
 * the source that imports them. Built as statements for one D1 batch.
 */
import { profileFor, stateDivisionId } from "@pma/legal";
import { sql, type CompiledQuery } from "kysely";

import { buildAuditEvent } from "./audit.ts";
import type { EditContext } from "./edit-utils.ts";
import type { Db } from "./index.ts";
import type {
  BodyClassification,
  JurisdictionClassification,
} from "./schema.ts";
import { buildSaveSource, type SourceInput } from "./source-save.ts";
import { newTypeId } from "./typeid.ts";

/** One body to add, with the identifier its platform uses. */
export interface NewBody {
  name: string;
  classification: BodyClassification;
  scheme: string;
  value: string;
}

/** What the admin enters for a place. */
export interface JurisdictionInput {
  /** Two-letter state code, lower case. */
  state: string;
  classification: JurisdictionClassification;
  name: string;
  divisionId: string;
  timeZone: string;
  url: string | null;
  bodies: NewBody[];
  /** The source importing the bodies; omit to add bodies only. */
  source?: Pick<SourceInput, "pluginId" | "name" | "config"> | undefined;
}

/** What the statements will create. */
export interface JurisdictionPlan {
  jurisdictionId: string;
  sourceId: string | null;
  statements: CompiledQuery[];
}

/**
 * The divisions a place needs: its state, and itself.
 * @param db The database, for building queries.
 * @param input The place.
 * @returns Inserts that skip divisions already stored.
 */
function divisionStatements(db: Db, input: JurisdictionInput): CompiledQuery[] {
  const stateId = stateDivisionId(input.state);
  const rows = [
    {
      id: stateId,
      parent_id: "ocd-division/country:us",
      name: profileFor(stateId)?.name ?? input.state.toUpperCase(),
      census_geoid: profileFor(stateId)?.fips ?? null,
    },
  ];
  if (input.divisionId !== stateId) {
    rows.push({
      id: input.divisionId,
      parent_id: stateId,
      name: input.name,
      census_geoid: null,
    });
  }
  return rows.map((row) =>
    db
      .insertInto("division")
      .values(row)
      .onConflict((oc) => oc.column("id").doNothing())
      .compile(),
  );
}

/**
 * The source importing the new bodies, mapped by their platform identifiers.
 * @param db The database, for building queries.
 * @param source The plugin and settings.
 * @param bodies The bodies, in input order.
 * @param bodyIds Each body's new ID.
 * @param now The current time, as ISO 8601.
 * @returns The source's ID and statements.
 */
function sourceStatements(
  db: Db,
  source: NonNullable<JurisdictionInput["source"]>,
  bodies: NewBody[],
  bodyIds: string[],
  now: string,
): ReturnType<typeof buildSaveSource> {
  return buildSaveSource(
    db,
    {
      ...source,
      enabled: true,
      lookbackDays: 30,
      lookaheadDays: 60,
      alertAfterRuns: 3,
      expectsMeetings: true,
      titleRules: [],
      bodies: bodies.map((b, i) => ({
        scheme: b.scheme,
        value: b.value,
        bodyId: bodyIds[i] ?? "",
      })),
    },
    { now },
  );
}

/**
 * Builds the statements that add a place.
 * @param db The database, for building queries.
 * @param input The place.
 * @param now The current time, as ISO 8601.
 * @returns The new IDs and the statements, to run in one batch.
 */
export function buildAddJurisdiction(
  db: Db,
  input: JurisdictionInput,
  now: string,
): JurisdictionPlan {
  const jurisdictionId = newTypeId("jurisdiction");
  const bodyIds = input.bodies.map(() => newTypeId("body"));
  const statements = [
    ...divisionStatements(db, input),
    db
      .insertInto("jurisdiction")
      .values({
        id: jurisdictionId,
        division_id: input.divisionId,
        name: input.name,
        classification: input.classification,
        time_zone: input.timeZone,
        url: input.url,
      })
      .compile(),
    ...input.bodies.map((b, i) =>
      db
        .insertInto("body")
        .values({
          id: bodyIds[i] ?? "",
          jurisdiction_id: jurisdictionId,
          name: b.name,
          classification: b.classification,
        })
        .compile(),
    ),
  ];
  if (!input.source) return { jurisdictionId, sourceId: null, statements };
  const source = sourceStatements(db, input.source, input.bodies, bodyIds, now);
  return {
    jurisdictionId,
    sourceId: source.id,
    statements: [...statements, ...source.statements],
  };
}

/** A body to add to a place that's already here. */
export interface AddBodyInput {
  jurisdictionId: string;
  name: string;
  classification: BodyClassification;
  url: string | null;
}

/** Why a body can't be added. */
export type AddBodyProblem = "no_place" | "duplicate";

/**
 * Builds the statements that add one body to an existing place, audited.
 * Map it to a source separately to import its meetings.
 * @param db The database.
 * @param input The body.
 * @param context Who is adding it, and when.
 * @returns The new ID and statements, or why it can't be added.
 */
export async function buildAddBody(
  db: Db,
  input: AddBodyInput,
  context: Pick<EditContext, "actor" | "now">,
): Promise<
  { id: string; statements: CompiledQuery[] } | { problem: AddBodyProblem }
> {
  const [place, duplicate] = await Promise.all([
    db
      .selectFrom("jurisdiction")
      .select("id")
      .where("id", "=", input.jurisdictionId)
      .executeTakeFirst(),
    db
      .selectFrom("body")
      .select("id")
      .where("jurisdiction_id", "=", input.jurisdictionId)
      .where(sql`lower(name)`, "=", input.name.toLowerCase())
      .executeTakeFirst(),
  ]);
  if (!place) return { problem: "no_place" };
  if (duplicate) return { problem: "duplicate" };
  const id = newTypeId("body");
  const { jurisdictionId, ...fields } = input;
  return {
    id,
    statements: [
      db
        .insertInto("body")
        .values({ id, jurisdiction_id: jurisdictionId, ...fields })
        .compile(),
      buildAuditEvent(db, {
        action: "body.create",
        targetId: id,
        actor: context.actor,
        after: { jurisdictionId, ...fields },
        now: context.now,
      }),
    ],
  };
}
