/** Admin MCP tools that edit places, bodies, meetings, press and channels. */
import { z } from "zod";

import { inputDateTime } from "../../app/utils/dates.ts";
import { dateInput, defineTool, typeId, type CallApi } from "./tool.ts";

/** Text that may be cleared. */
const clearable = z.string().nullable().optional();

/** A full or partial date that may be cleared. */
const partialDate = clearable.describe(
  "YYYY, YYYY-MM or YYYY-MM-DD; null to clear",
);

/**
 * Changes some fields of a record whose form saves all of them.
 * @param api Calls the API.
 * @param path The record's admin API path.
 * @param fields The form's fields.
 * @param changes The fields to change; undefined ones stay.
 * @returns The API's answer.
 */
async function editRecord(
  api: CallApi,
  path: string,
  fields: readonly string[],
  changes: Record<string, unknown>,
): Promise<unknown> {
  const current = (await api({ path })) as Record<string, unknown>;
  const body = Object.fromEntries(
    fields.map((field) => [
      field,
      (changes[field] === undefined ? current[field] : changes[field]) ?? "",
    ]),
  );
  return await api({ method: "PUT", path, body });
}

/** A meeting's editable fields, as the API returns them. */
interface MeetingValues {
  title: string;
  status: string;
  startAt: string;
  endAt: string | null;
  timeZone: string;
  location: string | null;
  closed: boolean;
  url: string | null;
}

const pressFields = z.object({
  url: z.url(),
  headline: z.string().min(1),
  outlet: z.string().min(1),
  author: z.string().optional(),
  publishedOn: dateInput,
  archiveUrl: z.url().optional(),
  links: z
    .array(z.string())
    .min(1)
    .describe("IDs of the meetings, agenda items or bodies it covers"),
});

export const contentTools = [
  defineTool({
    name: "update_place",
    title: "Edit a place",
    description:
      "Changes a place's details. Fields left out stay as they are. Changed fields are locked against imports.",
    effect: "write",
    input: z.object({
      id: typeId("jurisdiction"),
      name: z.string().min(1).optional(),
      classification: z.string().optional(),
      description: clearable,
      url: clearable,
      timeZone: z.string().optional(),
      foundingDate: partialDate,
      dissolutionDate: partialDate,
    }),
    run: ({ id, ...changes }, api) =>
      editRecord(
        api,
        `/api/admin/jurisdictions/${id}`,
        [
          "name",
          "classification",
          "description",
          "url",
          "timeZone",
          "foundingDate",
          "dissolutionDate",
        ],
        changes,
      ),
  }),
  defineTool({
    name: "update_body",
    title: "Edit a public body",
    description:
      "Changes a public body's details. Fields left out stay as they are. Changed fields are locked against imports.",
    effect: "write",
    input: z.object({
      id: typeId("body"),
      name: z.string().min(1).optional(),
      classification: z
        .enum(["council", "board", "commission", "committee", "subcommittee"])
        .optional(),
      description: clearable,
      url: clearable,
      foundingDate: partialDate,
      dissolutionDate: partialDate,
      parentId: typeId("body")
        .nullable()
        .optional()
        .describe("The body it belongs to, or null for none"),
    }),
    run: ({ id, ...changes }, api) =>
      editRecord(
        api,
        `/api/admin/bodies/${id}`,
        [
          "name",
          "classification",
          "description",
          "url",
          "foundingDate",
          "dissolutionDate",
          "parentId",
        ],
        changes,
      ),
  }),
  defineTool({
    name: "update_meeting",
    title: "Edit a meeting",
    description:
      "Corrects a meeting. Fields left out stay as they are. Dates and times are local to the meeting's time zone. Changed fields are locked against imports, and the correction is shown on the meeting's page.",
    effect: "write",
    input: z.object({
      id: typeId("meeting"),
      title: z.string().min(1).max(300).optional(),
      status: z
        .enum(["scheduled", "held", "cancelled", "rescheduled"])
        .optional(),
      timeZone: z.string().optional(),
      date: dateInput.optional(),
      time: z.string().optional().describe("24-hour, such as 18:30"),
      endDate: clearable.describe("YYYY-MM-DD; null to clear the end"),
      endTime: clearable.describe("24-hour; null to clear the end"),
      location: clearable,
      closed: z
        .boolean()
        .optional()
        .describe("Whether it's closed to the public"),
      url: clearable.describe("Its official page"),
    }),
    run: async ({ id, ...changes }, api) => {
      const path = `/api/admin/meetings/${id}`;
      const now = (await api({ path })) as MeetingValues;
      const start = inputDateTime(now.startAt, now.timeZone);
      const end = now.endAt
        ? inputDateTime(now.endAt, now.timeZone)
        : { date: "", time: "" };
      const given = Object.fromEntries(
        Object.entries(changes)
          .filter(([, value]) => value !== undefined)
          .map(([field, value]) => [field, value ?? ""]),
      );
      return await api({
        method: "PUT",
        path,
        body: {
          title: now.title,
          status: now.status,
          timeZone: now.timeZone,
          date: start.date,
          time: start.time,
          endDate: end.date,
          endTime: end.time,
          location: now.location ?? "",
          closed: now.closed,
          url: now.url ?? "",
          ...given,
        },
      });
    },
  }),
  defineTool({
    name: "set_transcript_start",
    title: "Link an agenda item to its transcript",
    description:
      "Records where an agenda item's discussion starts in one of its meeting's transcripts, or clears it with a null artifactId.",
    effect: "write",
    input: z.object({
      agendaItemId: typeId("agenda_item"),
      artifactId: typeId("artifact").nullable(),
      offset: z.int().min(0).optional().describe("Milliseconds from the start"),
      note: z.string().optional(),
    }),
    run: ({ agendaItemId, ...body }, api) =>
      api({
        method: "PUT",
        path: `/api/admin/agenda-items/${agendaItemId}/transcript-start`,
        body,
      }),
  }),
  defineTool({
    name: "save_press_item",
    title: "Add or edit press coverage",
    description:
      "Adds a news article, or replaces an existing one's details and links when given its ID.",
    effect: "write",
    input: pressFields.extend({ id: typeId("press_item").optional() }),
    run: ({ id, ...item }, api) =>
      api({
        method: id ? "PUT" : "POST",
        path: id ? `/api/admin/press/${id}` : "/api/admin/press",
        body: { author: "", archiveUrl: "", ...item },
      }),
  }),
  defineTool({
    name: "delete_press_item",
    title: "Delete press coverage",
    description: "Deletes a news article and its links. It can't be undone.",
    effect: "destroy",
    input: z.object({ id: typeId("press_item") }),
    run: ({ id }, api) =>
      api({ method: "DELETE", path: `/api/admin/press/${id}` }),
  }),
  defineTool({
    name: "add_recording_channel",
    title: "Add a recording channel",
    description:
      "Checks a YouTube channel or playlist for a public body's recordings after each import round. Only 15 videos are checked: a channel's newest, or a playlist's first. Use a playlist when the channel posts a lot besides meetings.",
    effect: "write",
    input: z.object({
      bodyId: typeId("body"),
      channelId: z
        .string()
        .describe(
          "The channel's ID, starting UC, or a playlist's, starting PL",
        ),
      titleIncludes: z
        .string()
        .min(1)
        .describe("Text every recording's title contains"),
      lookbackDays: z.int().min(1).max(365).default(60),
    }),
    run: (body, api) =>
      api({ method: "POST", path: "/api/admin/recordings", body }),
  }),
  defineTool({
    name: "remove_recording_channel",
    title: "Remove a recording channel",
    description:
      "Stops checking a YouTube channel or playlist. Recordings it already linked stay.",
    effect: "destroy",
    input: z.object({ id: typeId("recording_channel") }),
    run: ({ id }, api) =>
      api({ method: "DELETE", path: `/api/admin/recordings/${id}` }),
  }),
];
