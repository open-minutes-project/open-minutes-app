/** A meeting with a wrong link and someone to report it, for tests. */
import {
  addAccount,
  MEETING,
  NOW,
  openAccounts,
  type Accounts,
} from "./accounts.fixture.ts";
import type { ProposalInput } from "./index.ts";

export const VIDEO = "artifact_01m9pc0000000000000000000v";
export const AGENDA = "artifact_01m9pc0000000000000000000a";
export const WRONG = "https://www.youtube.com/watch?v=aaaaaaaaaaa";
export const RIGHT = "https://www.youtube.com/watch?v=bbbbbbbbbbb";
export const admin = { id: "boss", role: "admin" };

/**
 * Starts a database with an admin, a reader and two linked records.
 * @returns The database.
 */
export async function openReports(): Promise<Accounts> {
  const world = await openAccounts();
  await addAccount(world, "boss", "admin");
  await addAccount(world, "ruth");
  const { db } = world;
  await db
    .insertInto("artifact")
    .values([
      {
        id: VIDEO,
        meeting_id: MEETING,
        type: "video",
        extras: JSON.stringify({
          youtubeId: "aaaaaaaaaaa",
          granicus: { a: 1 },
        }),
      },
      { id: AGENDA, meeting_id: MEETING, type: "agenda", extras: "{}" },
    ])
    .execute();
  await db
    .insertInto("artifact_version")
    .values([
      {
        id: "artifact_version_01m9pc0000000000000000000v",
        artifact_id: VIDEO,
        source_url: WRONG,
        retrieved_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "artifact_version_01m9pc0000000000000000000a",
        artifact_id: AGENDA,
        source_url: "https://records.example.org/agenda.pdf",
        // Later than the correction, as a clock that's ahead would leave it.
        retrieved_at: "2027-01-01T00:00:00.000Z",
      },
    ])
    .execute();
  return world;
}

/**
 * A report that the video is wrong.
 * @param proposedBy Who sent it.
 * @returns The proposal to save.
 */
export function report(proposedBy: string): ProposalInput {
  return {
    kind: "link",
    targetId: MEETING,
    changes: { artifactId: VIDEO, problem: "other_meeting", url: RIGHT },
    base: { url: WRONG },
    reason: "My neighbor told me",
    evidenceUrl: null,
    proposedBy,
    now: NOW,
  };
}
