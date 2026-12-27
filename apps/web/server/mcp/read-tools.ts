/** Admin MCP tools that only look things up. */
import { z } from "zod";

import {
  activityKinds,
  activitySince,
  activityStatuses,
  activityTriggers,
} from "../../shared/utils/activity-query.ts";
import { sourceHealths } from "../../shared/utils/source-query.ts";
import { dateInput, defineTool, pageInput, typeId } from "./tool.ts";

/**
 * The values of a `[value, label]` list, for an enum.
 * @param choices The list.
 * @returns Its values.
 */
function values<T extends string>(
  choices: readonly (readonly [T, string])[],
): T[] {
  return choices.map(([value]) => value);
}

export const readTools = [
  defineTool({
    name: "get_overview",
    title: "Overview",
    description:
      "The health of imports, transcription, archiving and backfills, and what needs attention: failed and stuck runs, failing sources and paused schedules. A good first call.",
    effect: "read",
    input: z.object({}),
    run: (_, api) => api({ path: "/api/admin/overview" }),
  }),
  defineTool({
    name: "search_records",
    title: "Search records",
    description:
      "Full-text search over meetings, agenda items, documents and transcripts.",
    effect: "read",
    input: z.object({
      q: z.string().min(1).max(200),
      jurisdiction: typeId("jurisdiction").optional(),
      body: typeId("body").optional(),
      from: dateInput.optional(),
      to: dateInput.optional(),
      sort: z.enum(["relevance", "newest"]).optional(),
      page: pageInput,
    }),
    run: (query, api) => api({ path: "/api/search", query }),
  }),
  defineTool({
    name: "find_places",
    title: "Find places",
    description:
      "Looks up US governments in the national directory by name. Shows each one's census ID, its jurisdiction ID if it's already set up here, and whether an import is running (`tracking`).",
    effect: "read",
    input: z.object({
      q: z.string().min(1).max(200),
      state: z.string().length(2).optional().describe("Such as or"),
      page: pageInput,
    }),
    run: (query, api) => api({ path: "/api/directory", query }),
  }),
  defineTool({
    name: "get_place",
    title: "Place details",
    description: "One place's editable fields and all of its public bodies.",
    effect: "read",
    input: z.object({ id: typeId("jurisdiction") }),
    run: async ({ id }, api) => {
      const [editable, record] = await Promise.all([
        api({ path: `/api/admin/jurisdictions/${id}` }),
        api({ path: `/api/jurisdictions/${id}` }),
      ]);
      return { editable, record };
    },
  }),
  defineTool({
    name: "find_bodies",
    title: "Find public bodies",
    description:
      "Finds public bodies by their name or their place's name, 25 a page.",
    effect: "read",
    input: z.object({
      q: z.string().max(200).optional(),
      state: z.string().length(2).optional().describe("Such as or"),
      includeDissolved: z.boolean().default(false),
      page: pageInput,
    }),
    run: ({ includeDissolved, ...query }, api) =>
      api({
        path: "/api/bodies",
        query: { ...query, dissolved: includeDissolved ? 1 : undefined },
      }),
  }),
  defineTool({
    name: "get_body",
    title: "Public body details",
    description:
      "One public body: its editable fields, legal basis, related bodies and when an import last confirmed its records.",
    effect: "read",
    input: z.object({ id: typeId("body") }),
    run: async ({ id }, api) => {
      const [editable, record] = await Promise.all([
        api({ path: `/api/admin/bodies/${id}` }),
        api({ path: `/api/bodies/${id}` }),
      ]);
      return { editable, record };
    },
  }),
  defineTool({
    name: "list_body_meetings",
    title: "A body's meetings",
    description:
      "A public body's upcoming meetings, and its past meetings for one year (the latest by default).",
    effect: "read",
    input: z.object({
      id: typeId("body"),
      year: z.int().min(1900).max(2200).optional(),
    }),
    run: ({ id, year }, api) =>
      api({ path: `/api/bodies/${id}/meetings`, query: { year } }),
  }),
  defineTool({
    name: "get_body_coverage",
    title: "A body's missing records",
    description:
      "Which of a public body's meetings are missing agendas, minutes, recordings or transcripts, and the rules that say which are expected.",
    effect: "read",
    input: z.object({ id: typeId("body") }),
    run: ({ id }, api) => api({ path: `/api/bodies/${id}/coverage` }),
  }),
  defineTool({
    name: "get_meeting",
    title: "Meeting details",
    description:
      "One meeting: its editable fields, agenda, records, corrections and transcription state.",
    effect: "read",
    input: z.object({ id: typeId("meeting") }),
    run: async ({ id }, api) => {
      const [editable, record, transcription] = await Promise.all([
        api({ path: `/api/admin/meetings/${id}` }),
        api({ path: `/api/meetings/${id}` }),
        api({ path: `/api/admin/meetings/${id}/transcription` }),
      ]);
      return { editable, record, transcription };
    },
  }),
  defineTool({
    name: "list_sources",
    title: "Sources",
    description:
      "The data sources meetings are imported from, failing ones first.",
    effect: "read",
    input: z.object({
      q: z.string().max(100).optional().describe("Part of a source's name"),
      plugin: z.string().max(64).optional(),
      place: typeId("jurisdiction").optional(),
      health: z.enum(values(sourceHealths)).optional(),
      page: pageInput,
    }),
    run: (query, api) => api({ path: "/api/admin/sources", query }),
  }),
  defineTool({
    name: "get_source",
    title: "Source details",
    description:
      "One data source: its plugin settings, body mappings, title rules, recent import runs, backfills and meetings by year.",
    effect: "read",
    input: z.object({ id: typeId("source") }),
    run: ({ id }, api) => api({ path: `/api/admin/sources/${id}` }),
  }),
  defineTool({
    name: "list_plugins",
    title: "Source plugins",
    description:
      "The plugins a source can use, each with the JSON Schema its settings must match.",
    effect: "read",
    input: z.object({}),
    run: (_, api) => api({ path: "/api/admin/plugins" }),
  }),
  defineTool({
    name: "list_activity",
    title: "Background work",
    description:
      "Background runs such as imports, transcriptions and backfills, newest first.",
    effect: "read",
    input: z.object({
      kind: z.enum(values(activityKinds)).optional(),
      status: z.enum(values(activityStatuses)).optional(),
      trigger: z.enum(values(activityTriggers)).optional(),
      target: z
        .string()
        .max(50)
        .optional()
        .describe("The ID of a source, meeting or backfill"),
      since: z.enum(values(activitySince)).optional(),
      page: pageInput,
    }),
    run: (query, api) => api({ path: "/api/admin/activity", query }),
  }),
  defineTool({
    name: "get_run",
    title: "Run details",
    description:
      "One background run in full: its timing, error, import log and history. `actions` says why it can't be retried, cancelled or marked failed; null means it can.",
    effect: "read",
    input: z.object({ id: typeId("job_run") }),
    run: ({ id }, api) => api({ path: `/api/admin/activity/${id}` }),
  }),
  defineTool({
    name: "get_schedule",
    title: "Schedule",
    description:
      "What runs on a schedule, when each last ran and runs next, and what is paused.",
    effect: "read",
    input: z.object({}),
    run: (_, api) => api({ path: "/api/admin/schedule" }),
  }),
  defineTool({
    name: "get_transcription_queue",
    title: "Transcription queue",
    description:
      "The transcription engine in use, the workers, and the latest jobs.",
    effect: "read",
    input: z.object({}),
    run: (_, api) => api({ path: "/api/admin/transcription" }),
  }),
  defineTool({
    name: "list_problem_links",
    title: "Broken links",
    description:
      "Records and press articles whose published link is broken or has moved, and the Internet Archive backlog.",
    effect: "read",
    input: z.object({}),
    run: (_, api) => api({ path: "/api/admin/links" }),
  }),
  defineTool({
    name: "list_press_items",
    title: "Press coverage",
    description:
      "News articles and the meetings, bodies and people they cover.",
    effect: "read",
    input: z.object({}),
    run: (_, api) => api({ path: "/api/admin/press" }),
  }),
  defineTool({
    name: "list_recording_channels",
    title: "Recording channels",
    description:
      "The YouTube channels checked for each public body's recordings.",
    effect: "read",
    input: z.object({}),
    run: (_, api) => api({ path: "/api/admin/recordings" }),
  }),
];
