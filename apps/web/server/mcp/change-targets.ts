/** How each change reads the records it affects (ADR 0025). */
import { inputDateTime } from "../../app/utils/dates.ts";
import type { TargetRead } from "./policy.ts";

/** A tool's checked input, or a record. */
export type Input = Record<string, unknown>;

/** The parts of a review item an approval depends on. */
interface ReviewItem {
  id: string;
  requests: { id: string }[];
  /** Set for reports of one record's wrong link. */
  link?: { currentUrl: string | null; reports: { id: string }[] } | null;
}

/**
 * Reads one record by its ID.
 * @param label What it is.
 * @param base Its admin API path, before the ID.
 * @param key The input field that names it.
 * @param pick The parts that matter.
 * @returns A reader for the policy.
 */
export function record(
  label: string,
  base: string,
  key = "id",
  pick?: TargetRead["pick"],
): (input: Input) => TargetRead {
  return (input) => ({
    id: String(input[key]),
    label,
    read: { path: `${base}/${String(input[key])}` },
    ...(pick ? { pick } : {}),
  });
}

/**
 * Something that doesn't exist yet.
 * @param label What it will be.
 * @returns The target.
 */
export function created(label: string): TargetRead {
  return { id: "new", label };
}

/**
 * Finds a row of a list by its ID.
 * @param id The ID.
 * @returns A picker.
 */
export function rowById(id: unknown): (answer: unknown) => unknown {
  return (answer) => (answer as { id: string }[]).find((row) => row.id === id);
}

/**
 * A source by its edit version, which changes with every save.
 * @param answer The source.
 * @returns The parts that matter.
 */
export function sourceState(answer: unknown): Input {
  const { name, enabled, editVersion } = answer as Input;
  return { name, enabled, editVersion };
}

/**
 * A run by what decides whether it can be stopped or retried.
 * @param answer The run's page.
 * @returns The parts that matter.
 */
export function runState(answer: unknown): Input {
  const { run } = answer as { run: Input };
  return { kind: run.kind, status: run.status, targetId: run.targetId };
}

/**
 * Reads a meeting by whether there's anything to transcribe.
 * @param meetingId The meeting.
 * @returns The target.
 */
export function transcription(meetingId: unknown): TargetRead {
  return {
    id: String(meetingId),
    label: "Meeting",
    read: { path: `/api/admin/meetings/${String(meetingId)}/transcription` },
    pick: (answer) => {
      const { meeting, eligible, redo } = answer as {
        meeting: { title?: string };
        eligible: boolean;
        redo: unknown;
      };
      return { title: meeting.title, eligible, redo };
    },
  };
}

export const place = record("Place", "/api/admin/jurisdictions");
export const body = record("Public body", "/api/admin/bodies");
export const source = record("Source", "/api/admin/sources", "id", sourceState);
export const sourceOf = record(
  "Source",
  "/api/admin/sources",
  "sourceId",
  sourceState,
);

/**
 * Reads the review items an input names.
 * @param ids Their IDs.
 * @returns One target each.
 */
export function reviewItems(ids: readonly unknown[]): TargetRead[] {
  return ids.map((id) => ({
    id: String(id),
    label: "Review item",
    read: { path: "/api/review", query: { status: "pending" } },
    pick: (answer) => {
      const item = (answer as ReviewItem[]).find(
        (i) =>
          i.id === id ||
          i.requests.some((r) => r.id === id) ||
          i.link?.reports.some((r) => r.id === id),
      );
      const report = item?.link?.reports.find((r) => r.id === id);
      if (report) return { ...report, currentUrl: item?.link?.currentUrl };
      // Others may join a group of requests without changing this one.
      return item?.requests.find((r) => r.id === id) ?? item;
    },
  }));
}

/**
 * A record whose fields have the same names as the tool's input.
 * @param answer The record.
 * @returns Its fields.
 */
export function sameFields(answer: unknown): Input {
  return answer as Input;
}

/**
 * A meeting's fields as the tool takes them: local dates and times.
 * @param answer The meeting.
 * @returns Its fields.
 */
export function meetingFields(answer: unknown): Input {
  const meeting = answer as {
    startAt: string;
    endAt: string | null;
    timeZone: string;
  };
  const start = inputDateTime(meeting.startAt, meeting.timeZone);
  const end = meeting.endAt
    ? inputDateTime(meeting.endAt, meeting.timeZone)
    : { date: null, time: null };
  return { ...meeting, ...start, endDate: end.date, endTime: end.time };
}

/**
 * A source's fields, with its settings as an object.
 * @param answer The source.
 * @returns Its fields.
 */
export function sourceFields(answer: unknown): Input {
  const { config, ...rest } = answer as Input & { config: string };
  return { ...rest, config: JSON.parse(config) as unknown };
}
