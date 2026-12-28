/**
 * Who a transcript's numbered speakers are (#179, ADR 0021): names a person
 * confirmed, and names worked out from the meeting's words. Officials
 * and staff are named; members of the public never are.
 */
import type { Db } from "./index.ts";
import type { SpeakerKind } from "./schema-transcripts.ts";
import type { SpeakerCandidate } from "./speaker-mentions.ts";
import { suggestSpeakers, type SpeakerSuggestion } from "./speaker-suggest.ts";
import type { TranscriptSegment } from "./transcript-lines.ts";

/** What to show for a numbered speaker, when more than the number is known. */
export interface SpeakerLabel {
  speaker: number;
  /**
   * `confirmed` by a person; `matched` when the meeting's words and its agenda
   * or minutes agree; `likely` from weaker signs; or a member of the public
   * (`commenter`), numbered but not named.
   */
  status: "confirmed" | "matched" | "likely" | "commenter";
  /** The person's name, or such as "Public commenter 2". */
  name: string;
  role: string | null;
  /** The person's record, when there is one. */
  personId: string | null;
}

/** Who someone says a numbered speaker is. */
export type SpeakerChoice =
  | {
      kind: "named";
      personId: string | null;
      name: string;
      role: string | null;
    }
  | { kind: Exclude<SpeakerKind, "named"> };

/** A speaker a person has already said something about. */
export type ConfirmedSpeaker = SpeakerChoice & { speaker: number };

/**
 * Lists what people have said about a transcript version's speakers.
 * @param db The database.
 * @param versionId The version its lines came from.
 * @returns The speakers, by number.
 */
export async function listConfirmed(
  db: Db,
  versionId: string,
): Promise<ConfirmedSpeaker[]> {
  const rows = await db
    .selectFrom("transcript_speaker as s")
    .leftJoin("person as p", "p.id", "s.person_id")
    .select((eb) => [
      "s.speaker",
      "s.kind",
      "s.person_id as personId",
      eb.fn.coalesce("p.name", "s.name").as("name"),
      "s.role",
    ])
    .where("s.artifact_version_id", "=", versionId)
    .orderBy("s.speaker")
    .execute();
  return rows.map(({ speaker, kind, personId, name, role }) =>
    kind === "named"
      ? { speaker, kind, personId, name: name ?? "", role }
      : { speaker, kind },
  );
}

/**
 * Suggests names for the speakers nobody has decided on, leaving out people
 * already confirmed as another speaker.
 * @param segments The transcript's lines.
 * @param people Who may be speaking.
 * @param confirmed What people have said.
 * @returns The suggestions.
 */
export function suggestRest(
  segments: TranscriptSegment[],
  people: SpeakerCandidate[],
  confirmed: ConfirmedSpeaker[],
): SpeakerSuggestion[] {
  const decided = new Set(confirmed.map((c) => c.speaker));
  const taken = new Set(
    confirmed.flatMap((c) => (c.kind === "named" ? [c.name] : [])),
  );
  return suggestSpeakers(segments, people).filter(
    (s) => !decided.has(s.speaker) && !taken.has(s.name),
  );
}

/**
 * Works out what to show for each of a transcript's speakers.
 * @param db The database.
 * @param transcript The transcript.
 * @param transcript.versionId The version its lines came from.
 * @param transcript.segments Its lines.
 * @param people Who may be speaking, from `listSpeakerCandidates`.
 * @returns Labels by speaker number; a speaker without one is only a number.
 */
export async function labelSpeakers(
  db: Db,
  transcript: { versionId: string; segments: TranscriptSegment[] },
  people: SpeakerCandidate[],
): Promise<SpeakerLabel[]> {
  const confirmed = await listConfirmed(db, transcript.versionId);
  const labels: SpeakerLabel[] = suggestRest(
    transcript.segments,
    people,
    confirmed,
  ).map(({ speaker, name, role, personId, sure }) => ({
    speaker,
    status: sure ? "matched" : "likely",
    name,
    role,
    personId,
  }));
  let commenters = 0;
  for (const c of confirmed) {
    if (c.kind === "named") {
      labels.push({
        speaker: c.speaker,
        status: "confirmed",
        name: c.name,
        role: c.role,
        personId: c.personId,
      });
    } else if (c.kind === "commenter") {
      commenters += 1;
      labels.push({
        speaker: c.speaker,
        status: "commenter",
        name: `Public commenter ${commenters}`,
        role: null,
        personId: null,
      });
    }
  }
  return labels.toSorted((a, b) => a.speaker - b.speaker);
}
