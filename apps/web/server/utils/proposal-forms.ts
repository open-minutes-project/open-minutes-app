import { MEETING_STATUSES, type MeetingChanges } from "@pma/db";
import { zonedToUtc } from "@pma/source-sdk";
import type { H3Event } from "h3";
import { z } from "zod";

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
      // Stored like imports write them: no milliseconds.
      start_at: zonedToUtc(`${date}T${time}`, timeZone).replace(".000Z", "Z"),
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
 * Sends a form back to its page with what was typed and the fields to fix.
 * @param event The current request.
 * @param page The form's page, such as `/records/suggest`.
 * @param form The posted fields.
 * @param fields The fields with problems.
 * @returns The redirect.
 */
export function backToForm(
  event: H3Event,
  page: string,
  form: Record<string, string>,
  fields: string[],
): ReturnType<typeof sendRedirect> {
  const query = new URLSearchParams({
    ...form,
    error: [...new Set(fields)].join(","),
  });
  return sendRedirect(event, `${page}?${query}`, 303);
}

/**
 * The fields a failed zod check named.
 * @param error The failed check.
 * @param error.issues Its issues.
 * @returns Field names.
 */
export function failedFields(error: {
  issues: { path: PropertyKey[] }[];
}): string[] {
  return error.issues.map((i) => String(i.path[0] ?? "form"));
}
