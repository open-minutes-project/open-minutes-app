import type { MeetingStatus } from "~/components/MeetingStatusTag.vue";
import type { TranscriptStatus } from "~/components/TranscriptStatusTag.vue";

/** Tag colors. Each tone pairs dark text with a pale tint (8:1 or better). */
export type TagTone = "blue" | "green" | "red" | "yellow" | "gray";

/**
 * How a status looks. A tag marks an exception, so usual states are plain
 * text, or muted when there's nothing to act on.
 */
export type StatusLook = "plain" | "muted" | TagTone;

/** A status in words, and how to show it. */
export interface StatusDisplay {
  label: string;
  look: StatusLook;
}

/** Where a status shows: a row in a list, or a meeting's own page. */
export type StatusPlace = "list" | "page";

/** Every transcript status in words. */
export const transcriptStatusLabels: Record<TranscriptStatus, string> = {
  official: "Official transcript",
  captions: "Automatic captions",
  machine: "Computer transcript",
  transcribing: "Transcribing now",
  waiting: "Waiting to be transcribed",
  unavailable: "Audio not available",
  no_recording: "No recording found",
  upcoming: "After the meeting",
  not_held: "Not held",
};

const transcriptLooks: Record<
  StatusPlace,
  Partial<Record<TranscriptStatus, StatusLook>>
> = {
  list: {
    official: "plain",
    captions: "plain",
    machine: "plain",
    transcribing: "blue",
    waiting: "muted",
    unavailable: "muted",
  },
  page: {
    official: "plain",
    captions: "plain",
    machine: "plain",
    transcribing: "blue",
  },
};

/**
 * Picks how to show a meeting's transcript status.
 * @param status Whether it has a transcript, or why not.
 * @param place Where it shows.
 * @returns The status to show, or null where the words around it cover it.
 */
export function transcriptStatusDisplay(
  status: TranscriptStatus,
  place: StatusPlace,
): StatusDisplay | null {
  const look = transcriptLooks[place][status];
  return look ? { label: transcriptStatusLabels[status], look } : null;
}

/**
 * Picks how to show a meeting's status. Lists leave out the usual states, so
 * a list of past meetings needs a note saying they were held unless marked.
 * @param status The meeting's status.
 * @param past Whether its start has passed. A past meeting that's still
 * scheduled is never assumed held (ADR 0003), so it always says so.
 * @param place Where it shows.
 * @returns The status to show, or null for a usual state in a list.
 */
export function meetingStatusDisplay(
  status: MeetingStatus,
  past: boolean,
  place: StatusPlace,
): StatusDisplay | null {
  if (status === "cancelled") return { label: "Cancelled", look: "red" };
  if (status === "rescheduled") return { label: "Rescheduled", look: "blue" };
  if (status === "scheduled" && past) {
    return { label: "Not confirmed as held", look: "gray" };
  }
  if (place === "list") return null;
  return { label: status === "held" ? "Held" : "Scheduled", look: "plain" };
}
