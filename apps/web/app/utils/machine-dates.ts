import { inputDateTime } from "./dates";

/**
 * When a meeting starts, for machines: `<time>` elements and structured data.
 * @param meeting The meeting.
 * @param meeting.startAt UTC ISO 8601.
 * @param meeting.timeZone Its IANA time zone.
 * @param meeting.startTimeUnknown Whether only its date is known.
 * @returns Its start, or just its local date when that's all that's known.
 */
export function machineStart(meeting: {
  startAt: string;
  timeZone: string;
  startTimeUnknown: boolean;
}): string {
  return meeting.startTimeUnknown
    ? inputDateTime(meeting.startAt, meeting.timeZone).date
    : meeting.startAt;
}
