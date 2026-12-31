/** Reports of wrong links, and deciding them (ADR 0028). */
import { can, type SessionUser } from "@pma/auth";
import {
  buildCorrectLink,
  buildDecision,
  buildRemoveWording,
  getReportableLink,
  isKnownRecordSite,
  listProposals,
  requestLinkCheck,
  type LinkProblem,
  type LinkReport,
  type ProposalView,
  type ReportableLink,
} from "@pma/db";
import type { H3Event } from "h3";
import { z } from "zod";

/** A right address: `https`, with no sign-in details hidden in it. */
export const correctAddress = z
  .url({ protocol: /^https$/u })
  .trim()
  .max(2000)
  .refine((address) => {
    if (!URL.canParse(address)) return false;
    const { username, password } = new URL(address);
    return username === "" && password === "";
  });

/** What a person says about a wrong link. */
export interface LinkReportInput {
  problem: LinkProblem;
  /** The right address, if they gave one. Never requested before approval. */
  url: string | null;
  note: string;
}

/** Kept when nothing was written, since a proposal says why. */
const NO_NOTE = "(no note)";

/**
 * Corrects a link at once (admins) or saves the report for review.
 * @param event The current request.
 * @param user The signed-in person, already allowed to report links.
 * @param link The record and its current link.
 * @param input What's wrong.
 * @returns `edited`, `reported`, or `limit` when they've sent too many.
 */
export async function reportLink(
  event: H3Event,
  user: SessionUser,
  link: ReportableLink,
  input: LinkReportInput,
): Promise<"edited" | "reported" | "limit"> {
  const now = new Date().toISOString();
  const { artifactId, meetingId } = link;
  const { problem, url, note } = input;
  if (can(user, "edit") && url) {
    const statements = await buildCorrectLink(
      useDb(event),
      { artifactId, url, sameDocument: problem === "broken" },
      { actor: actorOf(user), note: note || null, now },
    );
    await runBatch(event, statements ?? []);
    return "edited";
  }
  const report: LinkReport = { artifactId, problem, url };
  const saved = await trySuggestion(event, user, {
    kind: "link",
    targetId: meetingId,
    changes: { ...report },
    base: { url: link.url },
    reason: note || NO_NOTE,
    evidenceUrl: null,
    now,
  });
  if (!saved) return "limit";
  // The link already on the page, so the reviewer sees whether it opens.
  if (!url) await requestLinkCheck(useDb(event), link.url, now);
  return "reported";
}

/**
 * The record a report is about.
 * @param proposal A `link` proposal.
 * @returns Its artifact ID.
 */
export function reportedRecord(proposal: ProposalView): string {
  return String(proposal.changes.artifactId);
}

/**
 * Describes reports of one link for the reviewer: the link now, what link
 * checks found, and what each person said.
 * @param event The current request.
 * @param reports The reports, oldest first.
 * @returns The link and its reports.
 */
export async function describeLinkReports(
  event: H3Event,
  reports: ProposalView[],
) {
  const db = useDb(event);
  const link = await getReportableLink(db, reportedRecord(reports[0]!));
  const suggested = [
    ...new Set(reports.flatMap((r) => (r.changes.url as string | null) ?? [])),
  ];
  return {
    record: link
      ? { type: link.type, title: link.title, stage: link.stage }
      : null,
    currentUrl: link?.url ?? null,
    check: link?.check ?? null,
    addresses: await Promise.all(
      suggested.map(async (url) => ({
        url,
        known: await isKnownRecordSite(db, url),
      })),
    ),
    reports: reports.map((r) => ({
      id: r.id,
      by: r.proposedBy.name || r.proposedBy.email,
      from: r.from,
      createdAt: r.createdAt,
      problem: String(r.changes.problem),
      url: r.changes.url as string | null,
      /** The link when they reported it, which an import may have changed. */
      reportedUrl: (r.base.url as string | undefined) ?? null,
      note: r.reason === NO_NOTE ? null : r.reason,
    })),
  };
}

/** What a reviewer decided, ready to apply. */
export interface ReviewDecision {
  status: "approved" | "rejected" | "closed";
  /** Take out what was written. */
  removeWording: boolean;
  note: string | null;
  /** For a wrong link, the address to use. */
  url: string;
  actor: { id: string; role: string };
  now: string;
}

/**
 * The address an approval uses: what the admin chose, or the only one that
 * was suggested.
 * @param chosen What the admin chose, if anything.
 * @param reports The reports.
 * @returns The address; throws 422 when there is none to use.
 */
function addressToUse(chosen: string, reports: ProposalView[]): string {
  const suggested = new Set(
    reports.flatMap((r) => (r.changes.url as string | null) ?? []),
  );
  const only = suggested.size === 1 ? [...suggested][0] : undefined;
  const parsed = correctAddress.safeParse(chosen || only);
  if (parsed.success) return parsed.data;
  throw createError({
    statusCode: 422,
    statusMessage: "Choose the right address, starting with https://",
    data: { field: "address" },
  });
}

/**
 * Decides reports of one link together. Approving gives the record its right
 * address, in the name of whoever suggested it first.
 * @param event The current request.
 * @param first The report the reviewer decided.
 * @param ids The other reports they were shown.
 * @param decision What they decided.
 * @returns The reports decided.
 */
export async function decideLinkReports(
  event: H3Event,
  first: ProposalView,
  ids: readonly string[],
  decision: ReviewDecision,
): Promise<ProposalView[]> {
  const db = useDb(event);
  const record = reportedRecord(first);
  const waiting = await listProposals(db, {
    status: "pending",
    kind: "link",
    targetId: first.targetId,
  });
  const reports = waiting.filter(
    (p) =>
      reportedRecord(p) === record && (p.id === first.id || ids.includes(p.id)),
  );
  const { status, actor, note, now } = decision;
  const statements = reports.flatMap((p) => [
    ...buildDecision(db, p, { status, actor, note, now }),
    ...(decision.removeWording ? [buildRemoveWording(db, p.id)] : []),
  ]);
  if (status === "approved") {
    const url = addressToUse(decision.url, reports);
    const credited =
      reports.find((p) => p.changes.url === url) ?? reports[0] ?? first;
    const apply = await buildCorrectLink(
      db,
      {
        artifactId: record,
        url,
        sameDocument: reports.every((p) => p.changes.problem === "broken"),
      },
      {
        actor,
        proposal: { id: credited.id, proposedBy: credited.proposedBy.id },
        now,
      },
    );
    if (!apply) {
      throw createError({
        statusCode: 410,
        statusMessage: "The record it was about is gone",
      });
    }
    statements.push(...apply);
  }
  await runBatch(event, statements);
  return reports;
}
