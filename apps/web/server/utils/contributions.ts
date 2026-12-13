import { can, type SessionUser } from "@pma/auth";
import {
  buildDecision,
  buildMeetingEdit,
  buildSavePressItem,
  countProposals,
  createProposal,
  listProposals,
  MEETING_FIELDS,
  MEETING_STATUSES,
  meetingFieldValues,
  parseTypeId,
  type MeetingChanges,
  type PressInput,
  type ProposalKind,
  type ProposalView,
} from "@pma/db";
import {
  cloudflareSender,
  decisionEmail,
  sendAndLog,
  SITE_NAME,
} from "@pma/email";
import { zonedToUtc } from "@pma/source-sdk";
import type { H3Event } from "h3";
import { z } from "zod";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Limits per person (ADR 0012). Admins' own edits aren't limited. */
export const LIMITS = {
  proposalsPerDay: 50,
  pendingProposals: 25,
  reportsPerDay: 10,
} as const;

const httpsUrl = z.url({ protocol: /^https$/u }).max(2000);

/** What the meeting form posts, before checking. */
const meetingForm = z.strictObject({
  meeting: z.string(),
  title: z.string().trim().min(1).max(300),
  status: z.enum(MEETING_STATUSES as [string, ...string[]]),
  date: z.iso.date(),
  time: z.string().regex(/^\d{2}:\d{2}$/u),
  location: z.string().trim().max(500),
  reason: z.string().trim().max(2000),
  evidence: z.union([z.literal(""), httpsUrl]),
});

/** Problems with a form, keyed by field, for the page to show. */
export type FormErrors = Partial<Record<string, string>>;

/**
 * Reads the posted form as plain strings.
 * @param event The current request.
 * @returns Field → value; repeated fields keep the last.
 */
export async function readForm(
  event: H3Event,
): Promise<Record<string, string>> {
  const body: unknown = await readBody(event);
  if (typeof body !== "object" || body === null) return {};
  return Object.fromEntries(
    Object.entries(body).map(([k, v]) => [k, typeof v === "string" ? v : ""]),
  );
}

/**
 * The meeting form's values as fields to change, with the start time turned
 * from the meeting's local time into UTC.
 * @param form The posted fields.
 * @param timeZone The meeting's time zone.
 * @returns The changes, reason and evidence; or errors by field.
 */
export function parseMeetingForm(
  form: Record<string, string>,
  timeZone: string,
):
  | {
      ok: true;
      changes: MeetingChanges;
      reason: string;
      evidenceUrl: string | null;
    }
  | { ok: false; errors: FormErrors } {
  const parsed = meetingForm.safeParse(form);
  if (!parsed.success) {
    const errors: FormErrors = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? "form");
      errors[field] ??= fieldMessages[field] ?? "Check this field";
    }
    return { ok: false, errors };
  }
  const { title, status, date, time, location, reason, evidence } = parsed.data;
  return {
    ok: true,
    changes: {
      title,
      status,
      start_at: zonedToUtc(`${date}T${time}`, timeZone),
      location: location || null,
    },
    reason,
    evidenceUrl: evidence || null,
  };
}

const fieldMessages: Record<string, string> = {
  title: "Enter the meeting's title",
  status: "Choose a status",
  date: "Enter the date",
  time: "Enter the time, such as 18:30",
  location: "Shorten the location",
  reason: "Shorten the reason",
  evidence: "Enter a link starting with https://",
  note: "Describe the problem",
};

/**
 * Stops the request when a person has proposed too much.
 * @param event The current request.
 * @param user Who.
 * @param kind What they're proposing.
 * @returns Nothing; throws 429 past a limit.
 */
async function checkLimits(
  event: H3Event,
  user: SessionUser,
  kind: ProposalKind,
): Promise<void> {
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const kinds: ProposalKind[] =
    kind === "report" ? ["report"] : ["meeting", "press"];
  const counts = await countProposals(useDb(event), user.id, since, kinds);
  const perDay =
    kind === "report" ? LIMITS.reportsPerDay : LIMITS.proposalsPerDay;
  if (
    counts.recent >= perDay ||
    (kind !== "report" && counts.pending >= LIMITS.pendingProposals)
  ) {
    throw createError({
      statusCode: 429,
      statusMessage: "You've reached today's limit. Try again tomorrow.",
    });
  }
}

/**
 * Changes a meeting at once (admins) or saves a proposal (contributors).
 * @param event The current request.
 * @param user The signed-in person, already allowed to propose.
 * @param meetingId The meeting.
 * @param input What to change, why, and where it can be seen.
 * @param input.changes The new values.
 * @param input.reason Why.
 * @param input.evidenceUrl Where the right value can be seen.
 * @returns `edited`, `proposed`, or `unchanged` when nothing differs.
 */
export async function changeMeeting(
  event: H3Event,
  user: SessionUser,
  meetingId: string,
  input: {
    changes: MeetingChanges;
    reason: string;
    evidenceUrl: string | null;
  },
): Promise<"edited" | "proposed" | "unchanged"> {
  const db = useDb(event);
  const current = await meetingFieldValues(db, meetingId);
  if (!current) {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  const changes = Object.fromEntries(
    MEETING_FIELDS.filter(
      (f) => f in input.changes && input.changes[f] !== current[f],
    ).map((f) => [f, input.changes[f] ?? null]),
  ) as MeetingChanges;
  if (Object.keys(changes).length === 0) return "unchanged";
  const now = new Date().toISOString();
  if (can(user, "edit")) {
    const statements = await buildMeetingEdit(db, meetingId, changes, {
      actor: actorOf(user),
      note: input.reason || null,
      evidenceUrl: input.evidenceUrl,
      now,
    });
    await runBatch(event, statements ?? []);
    return "edited";
  }
  await checkLimits(event, user, "meeting");
  await createProposal(db, {
    kind: "meeting",
    targetId: meetingId,
    changes,
    base: Object.fromEntries(
      Object.keys(changes).map((f) => [f, current[f as keyof typeof current]]),
    ),
    reason: input.reason,
    evidenceUrl: input.evidenceUrl,
    proposedBy: user.id,
    now,
  });
  return "proposed";
}

/**
 * Saves a contributor's suggested news article as a proposal.
 * @param event The current request.
 * @param user The contributor.
 * @param input The article, already checked, linked to one record.
 * @returns Nothing.
 */
export async function proposePress(
  event: H3Event,
  user: SessionUser,
  input: PressInput,
): Promise<void> {
  await checkLimits(event, user, "press");
  const db = useDb(event);
  const duplicate = await db
    .selectFrom("press_item")
    .select("id")
    .where("url", "=", input.url)
    .executeTakeFirst();
  if (duplicate) {
    throw createError({
      statusCode: 409,
      statusMessage: "That article has already been added",
    });
  }
  await createProposal(db, {
    kind: "press",
    targetId: input.targets[0] ?? "",
    changes: { ...input },
    base: {},
    reason: "Suggested news article",
    evidenceUrl: input.url,
    proposedBy: user.id,
    now: new Date().toISOString(),
  });
}

/**
 * Saves a report of a problem on a page.
 * @param event The current request.
 * @param user The reader.
 * @param targetId The meeting or body.
 * @param note What's wrong, in their words.
 * @returns Nothing.
 */
export async function reportProblem(
  event: H3Event,
  user: SessionUser,
  targetId: string,
  note: string,
): Promise<void> {
  await checkLimits(event, user, "report");
  await createProposal(useDb(event), {
    kind: "report",
    targetId,
    changes: {},
    base: {},
    reason: note,
    evidenceUrl: null,
    proposedBy: user.id,
    now: new Date().toISOString(),
  });
}

/** Where a record lives on the site, and what to call it. */
export interface TargetSummary {
  label: string;
  path: string;
  /** The meeting's time zone, to show times in. */
  timeZone: string | null;
  /** Current values of the fields a proposal would change. */
  current: Record<string, unknown>;
}

/**
 * Names the record a proposal is about and gives its page.
 * @param event The current request.
 * @param targetId A meeting or body TypeID.
 * @returns Its label and path; undefined when it's gone.
 */
export async function describeProposalTarget(
  event: H3Event,
  targetId: string,
): Promise<TargetSummary | undefined> {
  const db = useDb(event);
  if (parseTypeId(targetId, "meeting")) {
    const row = await db
      .selectFrom("meeting")
      .select(["id", "title", "start_at", "time_zone", "status", "location"])
      .where("id", "=", targetId)
      .executeTakeFirst();
    if (!row) return undefined;
    return {
      label: row.title,
      path: meetingPath({
        id: row.id,
        title: row.title,
        startAt: row.start_at,
        timeZone: row.time_zone,
      }),
      timeZone: row.time_zone,
      current: {
        title: row.title,
        status: row.status,
        start_at: row.start_at,
        location: row.location,
      },
    };
  }
  if (parseTypeId(targetId, "body")) {
    const row = await db
      .selectFrom("body")
      .select(["id", "name"])
      .where("id", "=", targetId)
      .executeTakeFirst();
    if (!row) return undefined;
    return {
      label: row.name,
      path: bodyPath(row),
      timeZone: null,
      current: {},
    };
  }
  return undefined;
}

/**
 * Emails a contributor that their proposal was decided, if they want that.
 * Never throws.
 * @param event The current request.
 * @param proposal The proposal.
 * @param approved Whether it was approved.
 * @param note The reviewer's note.
 * @returns Nothing.
 */
async function emailDecision(
  event: H3Event,
  proposal: ProposalView,
  approved: boolean,
  note: string | null,
): Promise<void> {
  const env = event.context.cloudflare?.env;
  if (!env?.EMAIL || !env.NOTICES_FROM || proposal.kind === "report") return;
  const db = useDb(event);
  const person = await db
    .selectFrom("auth_user")
    .select(["email", "notify_decisions"])
    .where("id", "=", proposal.proposedBy.id)
    .executeTakeFirst();
  if (!person || person.notify_decisions !== 1) return;
  const target = await describeProposalTarget(event, proposal.targetId);
  const origin = siteOrigin(event);
  await sendAndLog(
    db,
    cloudflareSender(env.EMAIL),
    "decision",
    {
      from: { email: env.NOTICES_FROM, name: SITE_NAME },
      to: person.email,
      ...decisionEmail({
        approved,
        what: target?.label ?? "a page",
        note,
        pageUrl: `${origin}${target?.path ?? "/"}`,
        accountUrl: `${origin}/account`,
      }),
    },
    new Date().toISOString(),
  );
}

/** What a reviewer decided. */
export type Decision = "approve" | "reject" | "close";

/**
 * Applies an admin's decision on a pending proposal or report. Approving a
 * meeting change applies it as the proposer's (locked against imports);
 * approving a news article adds it.
 * @param event The current request.
 * @param reviewer The admin.
 * @param id The proposal.
 * @param decision What they decided.
 * @param note Why; required to reject.
 * @returns Nothing.
 */
export async function decideProposal(
  event: H3Event,
  reviewer: SessionUser,
  id: string,
  decision: Decision,
  note: string,
): Promise<void> {
  const db = useDb(event);
  const [proposal] = await listProposals(db, { id });
  if (!proposal) {
    throw createError({ statusCode: 404, statusMessage: "No such proposal" });
  }
  if (proposal.status !== "pending") {
    throw createError({
      statusCode: 409,
      statusMessage: "Someone has already decided this one",
    });
  }
  if (decision === "reject" && !note) {
    throw createError({
      statusCode: 422,
      statusMessage: "Say why it's rejected",
    });
  }
  const actor = actorOf(reviewer);
  const now = new Date().toISOString();
  const status =
    decision === "approve"
      ? "approved"
      : decision === "reject"
        ? "rejected"
        : "closed";
  const close = buildDecision(
    db,
    { id: proposal.id, targetId: proposal.targetId },
    { status, actor, note: note || null, now },
  );
  if (decision !== "approve" || proposal.kind === "report") {
    await runBatch(event, close);
    if (decision !== "close") await emailDecision(event, proposal, false, note);
    return;
  }
  let apply;
  if (proposal.kind === "meeting") {
    apply = await buildMeetingEdit(
      db,
      proposal.targetId,
      proposal.changes as MeetingChanges,
      {
        actor,
        proposal: { id: proposal.id, proposedBy: proposal.proposedBy.id },
        note: proposal.reason,
        evidenceUrl: proposal.evidenceUrl,
        now,
      },
    );
  } else {
    const press = proposal.changes as unknown as PressInput;
    apply = (
      await buildSavePressItem(db, press, {
        userId: proposal.proposedBy.id,
        now,
      })
    ).statements;
  }
  if (!apply) {
    throw createError({
      statusCode: 410,
      statusMessage: "The page it was about is gone",
    });
  }
  await runBatch(event, [...close, ...apply]);
  await emailDecision(event, proposal, true, note || null);
}
