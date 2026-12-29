import type { MeetingStatus } from "../components/MeetingStatusTag.vue";

/** A body's upcoming meetings, sorted for its page. */
export interface UpcomingMeetings<M> {
  /** The next one going ahead, or the soonest cancelled one if none is. */
  next: M | null;
  /** Whether `next` is going ahead. */
  goingAhead: boolean;
  /** Ones that aren't going ahead, before `next` or in its place. */
  calledOff: M[];
  /** Everything after `next`. */
  later: M[];
}

/**
 * Finds a body's next meeting, keeping the cancelled and rescheduled ones
 * before it in sight, so nobody misses a cancellation.
 * @param meetings Upcoming meetings, soonest first.
 * @returns The meetings, sorted.
 */
export function sortUpcoming<M extends { status: MeetingStatus }>(
  meetings: readonly M[],
): UpcomingMeetings<M> {
  const at = meetings.findIndex(
    (m) => m.status !== "cancelled" && m.status !== "rescheduled",
  );
  if (at === -1) {
    const [next = null, ...calledOff] = meetings;
    return { next, goingAhead: false, calledOff, later: [] };
  }
  return {
    next: meetings[at]!,
    goingAhead: true,
    calledOff: meetings.slice(0, at),
    later: meetings.slice(at + 1),
  };
}
