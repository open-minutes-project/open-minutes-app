/** Admin MCP tools for data sources and the work that runs on them. */
import type { SourceDetail } from "@pma/db";
import { z } from "zod";

import { dateInput, defineTool, typeId, type CallApi } from "./tool.ts";

const settings = z.object({
  name: z.string().min(1),
  config: z
    .record(z.string(), z.unknown())
    .describe("All of the plugin's settings, matching its JSON Schema"),
  enabled: z.boolean().describe("Whether scheduled imports run"),
  lookbackDays: z.int().min(0).max(3650),
  lookaheadDays: z.int().min(0).max(3650),
  alertAfterRuns: z.int().min(1).max(100),
  expectsMeetings: z
    .boolean()
    .describe("Whether finding no meetings is a problem"),
});

const mapping = z.object({
  scheme: z.string().min(1),
  value: z.string().min(1),
  bodyId: typeId("body"),
});

const titleRules = z
  .array(
    z.object({
      titleIncludes: z.string().min(1),
      bodyId: typeId("body")
        .nullable()
        .describe("The body to give the meeting to, or null to skip it"),
    }),
  )
  .describe("Checked in order; the first match wins");

/** The parts of a source its two forms save. */
type SourceForm = Pick<
  SourceDetail,
  | "pluginId"
  | "name"
  | "config"
  | "enabled"
  | "lookbackDays"
  | "lookaheadDays"
  | "alertAfterRuns"
  | "expectsMeetings"
  | "bodies"
  | "titleRules"
>;

/**
 * Shapes a source as its form posts it.
 * @param source The source.
 * @returns The form's fields.
 */
function sourceBody(source: SourceForm) {
  return {
    pluginId: source.pluginId,
    name: source.name,
    config: source.config,
    enabled: source.enabled,
    lookbackDays: source.lookbackDays,
    lookaheadDays: source.lookaheadDays,
    alertAfterRuns: source.alertAfterRuns,
    expectsMeetings: source.expectsMeetings,
    bodies: source.bodies.map(({ scheme, value, bodyId }) => ({
      scheme,
      value,
      bodyId,
    })),
    // The form says "" for "skip the meeting".
    titleRules: source.titleRules.map((rule) => ({
      titleIncludes: rule.titleIncludes,
      bodyId: rule.bodyId ?? "",
    })),
  };
}

/**
 * Reads a source, changes it, and saves one of its forms. The save is refused
 * if someone else changed the source in between.
 * @param api Calls the API.
 * @param id The source.
 * @param section The form to save.
 * @param change Returns the fields to change.
 * @returns The API's answer.
 */
async function editSource(
  api: CallApi,
  id: string,
  section: "settings" | "mappings",
  change: (current: SourceDetail) => Partial<SourceForm>,
): Promise<unknown> {
  const path = `/api/admin/sources/${id}`;
  const current = (await api({ path })) as SourceDetail;
  return await api({
    method: "PUT",
    path,
    headers: {
      "x-source-section": section,
      "if-match": `"${current.editVersion}"`,
    },
    body: sourceBody({ ...current, ...change(current) }),
  });
}

export const sourceTools = [
  defineTool({
    name: "add_source",
    title: "Add a source",
    description:
      "Adds a data source for a place that's already set up. Get the plugin and settings from detect_platform, and each body's scheme and value from list_platform_bodies. It imports on the schedule once enabled; use run_import to start sooner.",
    effect: "write",
    input: settings.partial().extend({
      pluginId: z.string().min(1),
      name: settings.shape.name,
      config: settings.shape.config,
      enabled: settings.shape.enabled,
      bodies: z.array(mapping),
      titleRules: titleRules.optional(),
    }),
    run: (input, api) =>
      api({
        method: "POST",
        path: "/api/admin/sources",
        body: sourceBody({
          // The same defaults as a place's first source.
          lookbackDays: 30,
          lookaheadDays: 60,
          alertAfterRuns: 3,
          expectsMeetings: true,
          titleRules: [],
          ...input,
          config: JSON.stringify(input.config),
          bodies: input.bodies.map((b) => ({ ...b, bodyName: "" })),
        }),
      }),
  }),
  defineTool({
    name: "update_source",
    title: "Edit a source's settings",
    description:
      "Changes a data source's settings, or turns it on or off. Fields left out stay as they are, but `config` replaces all of the plugin's settings, so start from get_source.",
    effect: "write",
    input: settings.partial().extend({ id: typeId("source") }),
    run: ({ id, config, ...changes }, api) =>
      editSource(api, id, "settings", () => ({
        ...changes,
        ...(config ? { config: JSON.stringify(config) } : {}),
      })),
  }),
  defineTool({
    name: "map_source_bodies",
    title: "Edit a source's body mappings",
    description:
      "Sets which public body each of a source's meetings belong to. `add` maps a platform's scheme and value to a body, replacing any mapping it had; `remove` drops mappings. `titleRules`, if given, replaces all of the source's title rules.",
    effect: "write",
    input: z.object({
      id: typeId("source"),
      add: z.array(mapping).default([]),
      remove: z.array(mapping.omit({ bodyId: true })).default([]),
      titleRules: titleRules.optional(),
    }),
    run: ({ id, add, remove, titleRules: rules }, api) =>
      editSource(api, id, "mappings", (current) => {
        const replaced = new Set(
          [...add, ...remove].map((m) => JSON.stringify([m.scheme, m.value])),
        );
        return {
          bodies: [
            ...current.bodies.filter(
              (m) => !replaced.has(JSON.stringify([m.scheme, m.value])),
            ),
            ...add.map((m) => ({ ...m, bodyName: "" })),
          ],
          titleRules: rules ?? current.titleRules,
        };
      }),
  }),
  defineTool({
    name: "run_import",
    title: "Import a source now",
    description:
      "Queues an import of one enabled source's recent and upcoming meetings. Follow it with get_run.",
    effect: "write",
    input: z.object({ sourceId: typeId("source") }),
    run: ({ sourceId }, api) =>
      api({ method: "POST", path: `/api/admin/sources/${sourceId}/import` }),
  }),
  defineTool({
    name: "start_backfill",
    title: "Backfill a source's history",
    description:
      "Imports a source's older meetings between two dates, newest first, in chunks. A source has one backfill at a time.",
    effect: "write",
    input: z.object({
      sourceId: typeId("source"),
      from: dateInput,
      to: dateInput,
    }),
    run: ({ sourceId, ...body }, api) =>
      api({
        method: "POST",
        path: `/api/admin/sources/${sourceId}/backfills`,
        body,
      }),
  }),
  defineTool({
    name: "change_backfill",
    title: "Pause, resume or cancel a backfill",
    description:
      "Pauses, resumes or cancels a backfill. A cancelled one can't be resumed; meetings it already imported stay.",
    effect: "destroy",
    input: z.object({
      id: typeId("source_backfill"),
      action: z.enum(["pause", "resume", "cancel"]),
    }),
    run: ({ id, action }, api) =>
      api({ method: "POST", path: `/api/admin/backfills/${id}/${action}` }),
  }),
  defineTool({
    name: "run_job",
    title: "Run a scheduled job now",
    description:
      "Queues a job for the whole site: `imports` (every enabled source), `links` (check published links) or `transcripts` (look for captions and start transcriptions within the budget).",
    effect: "write",
    input: z.object({ job: z.enum(["imports", "links", "transcripts"]) }),
    run: ({ job }, api) =>
      api({ method: "POST", path: `/api/admin/jobs/${job}` }),
  }),
  defineTool({
    name: "transcribe_meeting",
    title: "Transcribe a meeting",
    description:
      "Queues a transcription of one meeting's recording. get_meeting says whether it's eligible.",
    effect: "write",
    input: z.object({ meetingId: typeId("meeting") }),
    run: ({ meetingId }, api) =>
      api({
        method: "POST",
        path: `/api/admin/meetings/${meetingId}/transcription`,
      }),
  }),
  defineTool({
    name: "retry_run",
    title: "Retry a run",
    description: "Queues a failed or partly failed run's work again.",
    effect: "write",
    input: z.object({ id: typeId("job_run") }),
    run: ({ id }, api) =>
      api({ method: "POST", path: `/api/admin/activity/${id}/retry` }),
  }),
  defineTool({
    name: "stop_run",
    title: "Stop a run",
    description:
      "Cancels a queued run or asks a running import to stop. For a stuck run that has stopped reporting progress, use `mark_failed`, which frees its place for a new one.",
    effect: "destroy",
    input: z.object({
      id: typeId("job_run"),
      how: z.enum(["cancel", "mark_failed"]).default("cancel"),
    }),
    run: ({ id, how }, api) =>
      api({
        method: "POST",
        path: `/api/admin/activity/${id}/${how === "cancel" ? "cancel" : "mark-failed"}`,
      }),
  }),
  defineTool({
    name: "set_schedule_paused",
    title: "Pause or resume a schedule",
    description:
      "Pauses or resumes one schedule by its key from get_schedule, or `all` scheduled work. Runs already under way continue.",
    effect: "write",
    input: z.object({ target: z.string().min(1), paused: z.boolean() }),
    run: (body, api) =>
      api({ method: "POST", path: "/api/admin/schedule/pause", body }),
  }),
];
