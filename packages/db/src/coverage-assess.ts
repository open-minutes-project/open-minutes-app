/**
 * Decides, for each meeting and kind of record, whether it's present,
 * missing, not yet due, or not expected (ADR 0009). Pure, so it can be tested without a database.
 */
import type { ArtifactType, MeetingStatus } from "./schema.ts";

/** The columns of the coverage table. A recording is a video or audio. */
export const coverageColumns = [
  "agenda",
  "packet",
  "minutes",
  "recording",
] as const;

export type CoverageColumn = (typeof coverageColumns)[number];

const columnTypes: Record<CoverageColumn, ArtifactType[]> = {
  agenda: ["agenda"],
  packet: ["packet"],
  minutes: ["minutes"],
  recording: ["video", "audio"],
};

export type CellState = "present" | "missing" | "pending" | "not_expected";

export interface CoverageMeetingInput {
  id: string;
  title: string;
  status: MeetingStatus;
  /** UTC ISO 8601. */
  startAt: string;
  /** Whether only its date is known; `startAt` is then local midnight. */
  startTimeUnknown: boolean;
  timeZone: string;
  closed: boolean;
  /** Local date, `YYYY-MM-DD`. */
  localDate: string;
  /** Types of the meeting's artifacts for this body. */
  types: ArtifactType[];
}

export interface CoverageCell {
  state: CellState;
  /** When it's due, for a pending cell; UTC ISO 8601. */
  dueAt: string | null;
}

/**
 * Days after a meeting starts that each record is due; 0 means before it.
 * Every held meeting is expected to have all four.
 */
const dueDays: Record<CoverageColumn, number> = {
  agenda: 0,
  packet: 0,
  minutes: 21,
  recording: 7,
};

/**
 * Judges one cell.
 * @param column The column.
 * @param meeting The meeting.
 * @param now The current moment, UTC ISO 8601.
 * @returns The cell.
 */
function judge(
  column: CoverageColumn,
  meeting: CoverageMeetingInput,
  now: string,
): CoverageCell {
  if (columnTypes[column].some((t) => meeting.types.includes(t))) {
    return { state: "present", dueAt: null };
  }
  const held =
    meeting.status !== "cancelled" && meeting.status !== "rescheduled";
  // Closed sessions keep their records, but they're not published.
  if (!held || meeting.closed) return { state: "not_expected", dueAt: null };
  const dueAt = new Date(
    Date.parse(meeting.startAt) + dueDays[column] * 86_400_000,
  ).toISOString();
  return dueAt > now
    ? { state: "pending", dueAt }
    : { state: "missing", dueAt: null };
}

/**
 * Judges every column for one meeting.
 * @param meeting The meeting.
 * @param now The current moment, UTC ISO 8601.
 * @returns One cell per column.
 */
export function assessMeeting(
  meeting: CoverageMeetingInput,
  now: string,
): Record<CoverageColumn, CoverageCell> {
  return Object.fromEntries(
    coverageColumns.map((c) => [c, judge(c, meeting, now)]),
  ) as Record<CoverageColumn, CoverageCell>;
}

export interface ColumnSummary {
  present: number;
  missing: number;
  pending: number;
  notExpected: number;
  /** Present out of present plus missing, 0–100; null when nothing is due. */
  percent: number | null;
}

/**
 * Counts each column's cells and its coverage percentage.
 * @param rows Cells per meeting.
 * @returns One summary per column.
 */
export function summarizeCoverage(
  rows: Record<CoverageColumn, CoverageCell>[],
): Record<CoverageColumn, ColumnSummary> {
  const summaries = Object.fromEntries(
    coverageColumns.map((column) => {
      const cells = rows.map((r) => r[column]);
      const count = (state: CellState) =>
        cells.filter((c) => c.state === state).length;
      const present = count("present");
      const missing = count("missing");
      const due = present + missing;
      return [
        column,
        {
          present,
          missing,
          pending: count("pending"),
          notExpected: count("not_expected"),
          percent: due ? Math.round((present / due) * 100) : null,
        },
      ];
    }),
  );
  return summaries as Record<CoverageColumn, ColumnSummary>;
}
