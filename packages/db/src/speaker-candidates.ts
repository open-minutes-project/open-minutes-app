/** Who may be speaking at a meeting (#179, ADR 0021). */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import {
  nameParts,
  sameSurname,
  type SpeakerCandidate,
} from "./speaker-mentions.ts";

/** The most names to take from each place. */
const MOST_NAMES = 200;

/**
 * How far away another meeting's documents still say who is on a body, in
 * days. Seats change, so old names shouldn't come back.
 */
const NEARBY_DAYS = 180;

/**
 * Lists who may be speaking at a meeting: the officials and staff its own
 * agenda and minutes name, then those named in the same bodies' documents
 * around that time, or by a person in their transcripts. A name worked out
 * from a transcript is never a source, so a mistake can't spread.
 * @param db The database.
 * @param meetingId The meeting.
 * @returns Each person once, the meeting's own first.
 */
export async function listSpeakerCandidates(
  db: Db,
  meetingId: string,
): Promise<SpeakerCandidate[]> {
  const [own, nearby, named] = await Promise.all([
    listInDocuments(db, meetingId),
    listNearby(db, meetingId),
    listNamed(db, meetingId),
  ]);
  return mergePeople([
    ...own.map((o) => ({
      personId: null,
      name: o.name,
      role: o.title,
      listed: true,
      presided: o.presided === 1,
    })),
    ...named.flatMap(({ personId, name, role }) =>
      name ? [{ personId, name, role }] : [],
    ),
    ...nearby.map((o) => ({ personId: null, name: o.name, role: o.title })),
  ]);
}

/**
 * Joins what several places say about one person, such as "Schrader" in the
 * minutes and "Martha Schrader" on the agenda, or a name misspelled once.
 * @param people Everyone found, the best source of a spelling first.
 * @returns Each person once, by their fullest name.
 */
export function mergePeople(people: SpeakerCandidate[]): SpeakerCandidate[] {
  const kept: SpeakerCandidate[] = [];
  const fullestFirst = [
    ...people.filter((p) => p.name.includes(" ")),
    ...people.filter((p) => !p.name.includes(" ")),
  ];
  for (const p of fullestFirst) {
    const { first } = nameParts(p.name);
    const same = kept.filter(
      (k) =>
        sameSurname(k.name, p.name) &&
        (first === undefined || first === nameParts(k.name).first),
    );
    // A surname alone that two people share says nothing new.
    if (same.length > 1) continue;
    const [known] = same;
    if (known) {
      if (p.listed) known.listed = true;
      if (p.presided) known.presided = true;
    } else {
      kept.push({ ...p });
    }
  }
  return kept;
}

/**
 * Lists who a meeting's own documents name.
 * @param db The database.
 * @param meetingId The meeting.
 * @returns Names and titles, minutes before agendas.
 */
async function listInDocuments(db: Db, meetingId: string) {
  return await db
    .selectFrom("document_official as o")
    .innerJoin("artifact as a", "a.id", "o.artifact_id")
    .select(["o.name", "o.title", "o.presided"])
    .where("a.meeting_id", "=", meetingId)
    .orderBy("a.type", "desc")
    .orderBy("o.name")
    .execute();
}

/**
 * Lists who the same bodies' documents name around the time of a meeting.
 * @param db The database.
 * @param meetingId The meeting.
 * @returns Names and titles, those in the most documents first.
 */
async function listNearby(db: Db, meetingId: string) {
  return await db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .innerJoin("meeting_body as other", "other.body_id", "mb.body_id")
    .innerJoin("meeting as near", "near.id", "other.meeting_id")
    .innerJoin("artifact as a", "a.meeting_id", "near.id")
    .innerJoin("document_official as o", "o.artifact_id", "a.id")
    .select(["o.name", "o.title"])
    .where("m.id", "=", meetingId)
    .where("near.id", "<>", meetingId)
    .where(
      sql<boolean>`abs(julianday(near.start_at) - julianday(m.start_at)) <= ${NEARBY_DAYS}`,
    )
    .groupBy("o.name")
    .orderBy((eb) => eb.fn.countAll(), "desc")
    .orderBy("o.name")
    .limit(MOST_NAMES)
    .execute();
}

/**
 * Lists the people someone has named in the same bodies' transcripts.
 * @param db The database.
 * @param meetingId The meeting.
 * @returns Names and titles, the latest named first.
 */
async function listNamed(db: Db, meetingId: string) {
  return await db
    .selectFrom("transcript_speaker as s")
    .innerJoin("artifact_version as v", "v.id", "s.artifact_version_id")
    .innerJoin("artifact as a", "a.id", "v.artifact_id")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "a.meeting_id")
    .leftJoin("person as p", "p.id", "s.person_id")
    .select((eb) => [
      "s.person_id as personId",
      eb.fn.coalesce("p.name", "s.name").as("name"),
      "s.role",
      eb.fn.max("s.confirmed_at").as("at"),
    ])
    .where("s.kind", "=", "named")
    .where("mb.body_id", "in", (eb) =>
      eb
        .selectFrom("meeting_body")
        .select("body_id")
        .where("meeting_id", "=", meetingId),
    )
    .groupBy(["s.person_id", "s.name", "s.role"])
    .orderBy("at", "desc")
    .limit(MOST_NAMES)
    .execute();
}
