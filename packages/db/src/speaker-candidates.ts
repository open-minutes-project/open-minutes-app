/** Who may be speaking at a meeting (#179). */
import type { Db } from "./index.ts";
import { listCurrentMembers } from "./people.ts";
import type { SpeakerCandidate } from "./speaker-mentions.ts";

/** The most names from earlier meetings to offer. */
const EARLIER_NAMES = 200;

/**
 * Lists who may be speaking at a meeting: the members of its bodies that day,
 * then anyone named in the same bodies' transcripts before, such as staff.
 * @param db The database.
 * @param meetingId The meeting.
 * @returns Each person once.
 */
export async function listSpeakerCandidates(
  db: Db,
  meetingId: string,
): Promise<SpeakerCandidate[]> {
  const bodies = await db
    .selectFrom("meeting_body as mb")
    .innerJoin("meeting as m", "m.id", "mb.meeting_id")
    .select([
      "mb.body_id as id",
      "m.start_at as startAt",
      "m.time_zone as zone",
    ])
    .where("mb.meeting_id", "=", meetingId)
    .orderBy("mb.position")
    .execute();
  if (bodies.length === 0) return [];
  const [members, earlier] = await Promise.all([
    Promise.all(
      bodies.map((b) =>
        listCurrentMembers(db, b.id, localDate(b.startAt, b.zone)),
      ),
    ),
    listEarlierNames(
      db,
      bodies.map((b) => b.id),
    ),
  ]);
  const seen = new Set<string>();
  return [
    ...members.flat().map((m) => ({
      personId: m.person.id,
      name: m.person.name,
      role: m.role,
    })),
    ...earlier.map((e) => ({
      personId: e.personId,
      name: e.name ?? "",
      role: e.role,
    })),
  ].filter(({ name }) => {
    const key = name.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The date a meeting starts, where it's held.
 * @param at When it starts, ISO 8601.
 * @param timeZone Its time zone.
 * @returns `YYYY-MM-DD`.
 */
function localDate(at: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(at));
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/**
 * Lists the people named in bodies' transcripts before, latest first.
 * @param db The database.
 * @param bodyIds The bodies.
 * @returns Their names and titles; someone whose title changed is there twice.
 */
async function listEarlierNames(db: Db, bodyIds: string[]) {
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
    .where("mb.body_id", "in", bodyIds)
    .groupBy(["s.person_id", "s.name", "s.role"])
    .orderBy("at", "desc")
    .limit(EARLIER_NAMES)
    .execute();
}
