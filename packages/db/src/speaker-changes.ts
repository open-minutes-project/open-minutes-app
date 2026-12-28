/**
 * Recording who a transcript's speakers are: an admin's choice, or a
 * contributor's once approved (ADR 0012).
 */
import type { CompiledQuery } from "kysely";

import { buildAuditEvent } from "./audit.ts";
import type { EditContext } from "./edit-utils.ts";
import type { Db } from "./index.ts";
import { getSpeakerSheet, type SpeakerSheet } from "./speaker-sheet.ts";
import type { SpeakerChoice } from "./transcript-speakers.ts";

/** Choices for some of a transcript's speakers, by number. */
export interface SpeakerChanges {
  artifactId: string;
  /** The version the numbers belong to. */
  versionId: string;
  speakers: Record<string, SpeakerChoice>;
}

/**
 * Leaves out choices that say what is already recorded.
 * @param sheet The transcript's speakers now.
 * @param choices The choices, by speaker number.
 * @returns Those that would change something.
 */
export function changedSpeakers(
  sheet: SpeakerSheet,
  choices: Record<string, SpeakerChoice>,
): Record<string, SpeakerChoice> {
  return Object.fromEntries(
    Object.entries(choices).filter(([number, choice]) => {
      const now = sheet.speakers.find((s) => s.speaker === Number(number));
      return now !== undefined && !sameChoice(now.current, choice);
    }),
  );
}

/**
 * Whether two choices say the same.
 * @param a One, or null when nothing was decided.
 * @param b The other.
 * @returns True when they do.
 */
function sameChoice(a: SpeakerChoice | null, b: SpeakerChoice): boolean {
  if (a?.kind !== b.kind) return false;
  if (a.kind !== "named" || b.kind !== "named") return true;
  return a.personId === b.personId && a.name === b.name && a.role === b.role;
}

/**
 * Builds the statements that record who speakers are, each in the audit trail
 * of the meeting.
 * @param db The database.
 * @param changes Who they are.
 * @param context Who says so, why and when.
 * @returns The statements, empty when nothing changes; undefined when the
 *   transcript is gone or was made again, so its numbers mean other people.
 */
export async function buildNameSpeakers(
  db: Db,
  changes: SpeakerChanges,
  context: EditContext,
): Promise<CompiledQuery[] | undefined> {
  const sheet = await getSpeakerSheet(db, changes.artifactId);
  if (!sheet || sheet.versionId !== changes.versionId) return undefined;
  return Object.entries(changedSpeakers(sheet, changes.speakers)).flatMap(
    ([number, choice]) => {
      const speaker = Number(number);
      const named = choice.kind === "named" ? choice : null;
      const values = {
        kind: choice.kind,
        person_id: named?.personId ?? null,
        name: named?.name ?? null,
        role: named?.role ?? null,
        confirmed_at: context.now,
      };
      return [
        db
          .insertInto("transcript_speaker")
          .values({
            artifact_version_id: sheet.versionId,
            speaker,
            ...values,
          })
          .onConflict((oc) =>
            oc.columns(["artifact_version_id", "speaker"]).doUpdateSet(values),
          )
          .compile(),
        buildAuditEvent(db, {
          actor: context.actor,
          action: "speaker.name",
          targetId: sheet.meetingId,
          field: `${sheet.artifactId}#${speaker}`,
          before: sheet.speakers.find((s) => s.speaker === speaker)!.current,
          after: choice,
          proposalId: context.proposal?.id ?? null,
          note: context.note ?? null,
          now: context.now,
        }),
      ];
    },
  );
}
