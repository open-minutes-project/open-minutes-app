import { can, type SessionUser } from "@pma/auth";
import {
  buildNameSpeakers,
  changedSpeakers,
  type SpeakerChanges,
  type SpeakerChoice,
  type SpeakerSheet,
} from "@pma/db";
import type { H3Event } from "h3";
import type { CompiledQuery } from "kysely";

const NAME_LENGTH = 100;

/** The most speakers a reader may name in one suggestion (ADR 0028). */
export const READER_SPEAKERS = 5;

/**
 * The error for names given to a transcript that was made again since, whose
 * numbers now belong to other voices.
 * @returns A 409 error to throw.
 */
export function transcriptRedone() {
  return createError({
    statusCode: 409,
    statusMessage:
      "This transcript was made again since, so its speaker numbers changed",
  });
}

/**
 * Reads who each speaker is from the form. `who-N` is empty to leave the
 * speaker alone, `none` for only a number, `commenter`, someone on the list
 * (`speakerOption`), or `other` with a name and title typed in.
 * @param form The posted fields.
 * @param sheet The transcript's speakers.
 * @returns The choices by speaker number, and the fields with problems.
 */
export function parseSpeakerForm(
  form: Record<string, string>,
  sheet: SpeakerSheet,
): { choices: Record<string, SpeakerChoice>; errors: string[] } {
  const choices: Record<string, SpeakerChoice> = {};
  const errors: string[] = [];
  for (const { speaker } of sheet.speakers) {
    const who = form[`who-${speaker}`] ?? "";
    if (who === "") continue;
    if (who === "none") choices[speaker] = { kind: "unnamed" };
    else if (who === "commenter") choices[speaker] = { kind: "commenter" };
    else if (who === "other") {
      const name = (form[`name-${speaker}`] ?? "").trim();
      const role = (form[`role-${speaker}`] ?? "").trim();
      if (!name || name.length > NAME_LENGTH) errors.push(`name-${speaker}`);
      // The title shows they're an official or staff, not a commenter.
      if (!role || role.length > NAME_LENGTH) errors.push(`role-${speaker}`);
      choices[speaker] = { kind: "named", name, role };
    } else {
      const person = sheet.people.find((p) => speakerOption(p) === who);
      if (person) {
        const { name, role } = person;
        choices[speaker] = { kind: "named", name, role };
      } else errors.push(`who-${speaker}`);
    }
  }
  return { choices, errors };
}

/**
 * Names speakers at once (admins) or saves the names as a proposal.
 * @param event The current request.
 * @param user The signed-in person, already allowed to propose.
 * @param sheet The transcript's speakers now.
 * @param choices Who they are, by speaker number.
 * @param reason How the person knows.
 * @returns `edited`, `proposed`, or `unchanged` when nothing differs; or why
 *   it wasn't saved: `many` speakers for a reader, or past a `limit`.
 */
export async function nameSpeakers(
  event: H3Event,
  user: SessionUser,
  sheet: SpeakerSheet,
  choices: Record<string, SpeakerChoice>,
  reason: string,
): Promise<"edited" | "proposed" | "unchanged" | "many" | "limit"> {
  const speakers = changedSpeakers(sheet, choices);
  if (Object.keys(speakers).length === 0) return "unchanged";
  const now = new Date().toISOString();
  const changes: SpeakerChanges = {
    artifactId: sheet.artifactId,
    versionId: sheet.versionId,
    speakers,
  };
  if (can(user, "edit")) {
    const statements = await buildNameSpeakers(useDb(event), changes, {
      actor: actorOf(user),
      note: reason || null,
      now,
    });
    if (!statements) throw transcriptRedone();
    await runBatch(event, statements);
    return "edited";
  }
  if (!can(user, "propose") && Object.keys(speakers).length > READER_SPEAKERS) {
    return "many";
  }
  const saved = await trySuggestion(event, user, {
    kind: "speakers",
    targetId: sheet.meetingId,
    changes: { ...changes },
    base: {},
    reason,
    evidenceUrl: null,
    now,
  });
  return saved ? "proposed" : "limit";
}

/**
 * Builds the statements that apply approved speaker names.
 * @param event The current request.
 * @param changes The proposal's changes.
 * @param context Who approved it, whose it was, why and when.
 * @returns The statements; throws when the transcript was made again.
 */
export async function buildSpeakersApproval(
  event: H3Event,
  changes: Record<string, unknown>,
  context: Parameters<typeof buildNameSpeakers>[2],
): Promise<CompiledQuery[]> {
  const statements = await buildNameSpeakers(
    useDb(event),
    changes as unknown as SpeakerChanges,
    context,
  );
  if (!statements) throw transcriptRedone();
  return statements;
}
