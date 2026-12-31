/** Words for the changes on the approvals page (ADR 0025). */
import type { PlanField, PlanPreview, PlanTarget } from "@pma/db";

import { heldBy } from "./body-display.ts";
import { meetingStatusLabels } from "./contributions.ts";
import { formatDate, formatMeetingDate } from "./dates.ts";
import { bodyKindLabels, jurisdictionKindLabels } from "./labels.ts";

/** Titles for several changes of one kind. Others get a count after them. */
const severalTitles: Record<string, (count: number) => string> = {
  update_place: (n) => `Edit ${n} places`,
  update_body: (n) => `Edit ${n} public bodies`,
  update_meeting: (n) => `Edit ${n} meetings`,
  add_place: (n) => `Add ${n} places`,
  add_body: (n) => `Add ${n} public bodies`,
  add_source: (n) => `Add ${n} sources`,
  add_recording_channel: (n) => `Add ${n} recording channels`,
  remove_recording_channel: (n) => `Remove ${n} recording channels`,
  save_press_item: (n) => `Add or edit ${n} press items`,
  delete_press_item: (n) => `Delete ${n} press items`,
  set_transcript_start: (n) => `Link ${n} agenda items to their transcripts`,
  decide_review_item: (n) => `Decide ${n} review items`,
  run_import: (n) => `Import ${n} sources now`,
  retry_run: (n) => `Retry ${n} runs`,
  stop_run: (n) => `Stop ${n} runs`,
  transcribe_meeting: (n) => `Transcribe ${n} meetings`,
};

/** Labels for the fields whose names don't read as words by themselves. */
const fieldLabels: Record<string, string> = {
  date: "Start date",
  time: "Start time",
  classification: "Type",
  url: "Web address",
  closed: "Closed to the public",
  location: "Where",
  foundingDate: "Founded date",
  dissolutionDate: "Dissolved date",
  parentId: "Parent body",
  jurisdictionId: "Place",
  bodyId: "Public body",
  publishedOn: "Published",
  archiveUrl: "Archived copy",
  config: "Settings",
  enabled: "Scheduled imports on",
  pluginId: "Plugin",
  channelId: "YouTube channel or playlist",
  titleIncludes: "Words in every title",
  how: "How to stop it",
  requestIds: "Requests",
  offset: "Start in the recording (milliseconds)",
  artifactId: "Transcript",
  again: "Redo labeled ones too",
  census: "Census record",
};

/** Said of every change whose words visitors see. */
const publicNote = "Visitors will see this change.";

/** Values shown side by side are at most this long together. */
const SHORT = 60;

/** A field as the page shows it. */
export interface ShownField {
  label: string;
  /** Left out when there's no current value to compare. */
  before?: string;
  after: string;
  /** Whether both values fit on a line. */
  short: boolean;
}

/** One thing to know about a change. */
export interface PlanNote {
  /** Set in bold before the text. */
  lead?: string;
  text: string;
}

/**
 * Names a plan by what it does, counting repeated changes.
 * @param steps The plan's steps.
 * @returns Such as "Edit 3 meetings" or "Edit a meeting and add a source".
 */
export function planTitle(
  steps: readonly Pick<PlanPreview, "tool" | "title">[],
): string {
  const kinds = new Map<string, { title: string; count: number }>();
  for (const { tool, title } of steps) {
    const count = (kinds.get(tool)?.count ?? 0) + 1;
    kinds.set(tool, { title, count });
  }
  const titles = [...kinds].map(([tool, { title, count }], index) => {
    const words =
      count === 1
        ? title
        : (severalTitles[tool]?.(count) ?? `${title} (${count} times)`);
    return index === 0 ? words : words.charAt(0).toLowerCase() + words.slice(1);
  });
  return new Intl.ListFormat("en", { type: "conjunction" }).format(titles);
}

/**
 * Names a field for the admin.
 * @param name The tool's input name, such as `endTime`.
 * @returns Such as "End time".
 */
export function planFieldLabel(name: string): string {
  const words = name.replaceAll(/[A-Z]/gu, (c) => ` ${c.toLowerCase()}`);
  return fieldLabels[name] ?? words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Writes a wall-clock time the locale's way.
 * @param time `HH:mm`.
 * @param locale From `useLocale()`.
 * @returns Such as "9:30 AM"; other text unchanged.
 */
function clockTime(time: string, locale: string): string {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(time)) return time;
  return new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(`2000-01-01T${time}:00Z`));
}

/**
 * Writes a field's value for the admin.
 * @param name The field.
 * @param value Its value.
 * @param locale From `useLocale()`.
 * @returns Text; anything it has no words for as JSON.
 */
export function planValue(
  name: string,
  value: unknown,
  locale: string,
): string {
  if (value === null || value === undefined || value === "") return "(none)";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value !== "string") return JSON.stringify(value, null, 2);
  if (name === "time" || name === "endTime") return clockTime(value, locale);
  if (/^(?:date|endDate|from|to|publishedOn|\w+Date)$/u.test(name)) {
    return formatDate(value, locale);
  }
  if (name === "status") return meetingStatusLabels[value] ?? value;
  if (name === "classification") {
    return bodyKindLabels[value] ?? jurisdictionKindLabels[value] ?? value;
  }
  return value;
}

/**
 * Whether a field only repeats the ID of a record the step already names.
 * @param field The field.
 * @param targets The step's records.
 * @returns True when showing it would add nothing.
 */
function namesTarget(
  field: PlanField,
  targets: readonly PlanTarget[],
): boolean {
  const ids = Array.isArray(field.after) ? field.after : [field.after];
  return (
    ids.length > 0 &&
    !("before" in field) &&
    ids.every((id) => targets.some((t) => t.id === id && t.version !== null))
  );
}

/**
 * The fields a step sets, in words.
 * @param step The step.
 * @param locale From `useLocale()`.
 * @returns Each field to show.
 */
export function planFields(step: PlanPreview, locale: string): ShownField[] {
  return step.fields
    .filter((field) => !namesTarget(field, step.targets))
    .map((field) => {
      const after = planValue(field.name, field.after, locale);
      const label = planFieldLabel(field.name);
      if (!("before" in field)) {
        const short = after.length <= SHORT && !after.includes("\n");
        return { label, after, short };
      }
      const before = planValue(field.name, field.before, locale);
      const both = before + after;
      const short = both.length <= SHORT && !both.includes("\n");
      return { label, before, after, short };
    });
}

/**
 * What tells a meeting from others with its name.
 * @param target The record.
 * @param locale From `useLocale()`.
 * @returns Such as "Clackamas County, December 3, 2026"; undefined for
 *   anything but a meeting.
 */
export function targetContext(
  target: PlanTarget,
  locale: string,
): string | undefined {
  if (!target.meeting) return undefined;
  const { bodyName, placeName, startAt, timeZone } = target.meeting;
  const holder =
    bodyName && placeName
      ? heldBy(target.name ?? "", {
          name: bodyName,
          jurisdiction: { name: placeName },
        })
      : undefined;
  const date = formatMeetingDate(startAt, timeZone, locale);
  return holder ? `${holder}, ${date}` : date;
}

/**
 * What to know about one step before approving it.
 * @param step The step.
 * @returns Its notes.
 */
function stepNotes(step: PlanPreview): PlanNote[] {
  return [
    ...(step.public ? [{ text: publicNote }] : []),
    ...(step.jobs ? [{ lead: "Starts work:", text: step.jobs }] : []),
    ...(step.irreversible
      ? [{ lead: "Can't be undone:", text: step.irreversible }]
      : []),
    ...(step.cost ? [{ lead: "Limits:", text: step.cost }] : []),
    ...(step.note ? [{ text: step.note }] : []),
  ];
}

/**
 * Splits a plan's notes into those every step shares, to say once, and the
 * rest, which stay with their step.
 * @param steps The plan's steps.
 * @returns The shared notes, and each step's own.
 */
export function planNotes(steps: readonly PlanPreview[]): {
  shared: PlanNote[];
  own: PlanNote[][];
} {
  const all = steps.map((step) => stepNotes(step));
  const same = (a: PlanNote) => (b: PlanNote) =>
    a.lead === b.lead && a.text === b.text;
  const shared = (all[0] ?? []).filter((note) =>
    all.every((notes) => notes.some(same(note))),
  );
  return {
    shared: shared.map((note) =>
      note.text === publicNote && steps.length > 1
        ? { text: "Visitors will see these changes." }
        : note,
    ),
    own: all.map((notes) => notes.filter((n) => !shared.some(same(n)))),
  };
}
