/**
 * Decides, for each meeting and kind of record, whether it's present,
 * missing, not yet due, or not expected (issue #24, ADR 0009). Pure, so the
 * rules can be tested without a database.
 */
import type {
  ArtifactRuleLevel,
  ArtifactType,
  JurisdictionClassification,
  MeetingStatus,
} from "./schema.ts";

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

export interface CoverageRule {
  /** Null for the app's default expectations. */
  id: number | null;
  types: ArtifactType[];
  level: ArtifactRuleLevel;
  /** Days after the meeting starts; 0 means before it; null for no deadline. */
  dueDays: number | null;
  online: boolean;
  jurisdictionClassification: JurisdictionClassification | null;
  citation: string | null;
  sourceUrl: string | null;
  evidenceUrl: string | null;
  note: string | null;
  /** Local meeting dates, inclusive. */
  validFrom: string | null;
  validTo: string | null;
}

export interface CoverageMeetingInput {
  id: string;
  title: string;
  status: MeetingStatus;
  /** UTC ISO 8601. */
  startAt: string;
  timeZone: string;
  closed: boolean;
  /** Local date, `YYYY-MM-DD`. */
  localDate: string;
  /** Types of the meeting's artifacts for this body. */
  types: ArtifactType[];
}

export interface CoverageCell {
  state: CellState;
  /** The strongest rule that expects it, when it's missing or pending. */
  level: "required" | "expected" | null;
  /** That rule's ID; null for a default expectation. */
  ruleId: number | null;
  /** When it's due, for a pending cell; UTC ISO 8601. */
  dueAt: string | null;
}

/**
 * The app's default expectations: every held meeting should have each kind
 * of record. Agendas and packets are due before the meeting; minutes within
 * 21 days and recordings within 7, the Attorney General's manual's reading of
 * "a reasonable time".
 */
export const defaultRules: CoverageRule[] = (
  [
    ["agenda", 0],
    ["packet", 0],
    ["minutes", 21],
    ["recording", 7],
  ] as const
).map(([column, dueDays]) => ({
  id: null,
  types: columnTypes[column],
  level: "expected",
  dueDays,
  online: true,
  jurisdictionClassification: null,
  citation: null,
  sourceUrl: null,
  evidenceUrl: null,
  note: null,
  validFrom: null,
  validTo: null,
}));

/**
 * Whether a rule is in force for a meeting.
 * @param rule The rule.
 * @param meeting The meeting.
 * @param classification The body's jurisdiction kind.
 * @returns True when it applies.
 */
function applies(
  rule: CoverageRule,
  meeting: CoverageMeetingInput,
  classification: JurisdictionClassification,
): boolean {
  if (rule.validFrom && meeting.localDate < rule.validFrom) return false;
  if (rule.validTo && meeting.localDate > rule.validTo) return false;
  return (
    !rule.jurisdictionClassification ||
    rule.jurisdictionClassification === classification
  );
}

const levelRank: Record<ArtifactRuleLevel, number> = {
  required: 2,
  expected: 1,
  voluntary: 0,
};

/**
 * The rule a missing record is judged by: the strongest unmet rule covering
 * the column, soonest due first.
 * @param column The column.
 * @param rules Rules in force for the meeting.
 * @param types The meeting's artifact types.
 * @returns The rule, or `undefined` when nothing expects it.
 */
function governingRule(
  column: CoverageColumn,
  rules: CoverageRule[],
  types: Set<ArtifactType>,
): CoverageRule | undefined {
  const covers = (rule: CoverageRule) =>
    columnTypes[column].some((t) => rule.types.includes(t));
  // A voluntary rule for the column turns off the default expectation.
  const voluntary = rules.some((r) => r.level === "voluntary" && covers(r));
  return rules
    .filter((r) => !(voluntary && r.id === null))
    .filter((r) => r.level !== "voluntary" && covers(r))
    .filter((r) => !r.types.some((t) => types.has(t)))
    .toSorted(
      (a, b) =>
        levelRank[b.level] - levelRank[a.level] ||
        (a.dueDays ?? Infinity) - (b.dueDays ?? Infinity),
    )[0];
}

/**
 * Judges one cell.
 * @param column The column.
 * @param meeting The meeting.
 * @param rules Rules in force for the meeting.
 * @param now The current moment, UTC ISO 8601.
 * @returns The cell.
 */
function judge(
  column: CoverageColumn,
  meeting: CoverageMeetingInput,
  rules: CoverageRule[],
  now: string,
): CoverageCell {
  const none = { level: null, ruleId: null, dueAt: null };
  const types = new Set(meeting.types);
  if (columnTypes[column].some((t) => types.has(t))) {
    return { state: "present", ...none };
  }
  const held =
    meeting.status !== "cancelled" && meeting.status !== "rescheduled";
  // Executive sessions keep their records, but they're not published.
  if (!held || meeting.closed) return { state: "not_expected", ...none };
  const rule = governingRule(column, rules, types);
  if (!rule) return { state: "not_expected", ...none };
  const start = Date.parse(meeting.startAt);
  const dueAt =
    rule.dueDays === null
      ? null
      : new Date(start + rule.dueDays * 86_400_000).toISOString();
  const level = rule.level === "required" ? "required" : "expected";
  const pending = dueAt === null ? meeting.startAt > now : dueAt > now;
  return {
    state: pending ? "pending" : "missing",
    level,
    ruleId: rule.id,
    dueAt: pending ? dueAt : null,
  };
}

/**
 * Judges every column for one meeting.
 * @param meeting The meeting.
 * @param rules The body's rules, without defaults.
 * @param classification The body's jurisdiction kind.
 * @param now The current moment, UTC ISO 8601.
 * @returns One cell per column.
 */
export function assessMeeting(
  meeting: CoverageMeetingInput,
  rules: CoverageRule[],
  classification: JurisdictionClassification,
  now: string,
): Record<CoverageColumn, CoverageCell> {
  const inForce = [...rules, ...defaultRules].filter((r) =>
    applies(r, meeting, classification),
  );
  return Object.fromEntries(
    coverageColumns.map((c) => [c, judge(c, meeting, inForce, now)]),
  ) as Record<CoverageColumn, CoverageCell>;
}

export interface ColumnSummary {
  present: number;
  missing: number;
  /** Missing where the law requires it. */
  requiredMissing: number;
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
          requiredMissing: cells.filter(
            (c) => c.state === "missing" && c.level === "required",
          ).length,
          pending: count("pending"),
          notExpected: count("not_expected"),
          percent: due ? Math.round((present / due) * 100) : null,
        },
      ];
    }),
  );
  return summaries as Record<CoverageColumn, ColumnSummary>;
}
