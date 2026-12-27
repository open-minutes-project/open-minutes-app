import {
  buildAddJurisdiction,
  buildAuditEvent,
  buildTrackingDecision,
  directoryEntry,
  jobDedupKeyForImport,
  type Actor,
} from "@pma/db";
import { ocdDivisionId, states } from "@pma/legal";
import type { H3Event } from "h3";
import { z } from "zod";

import {
  enqueueManualJobs,
  jobQueueBindings,
  throwJobEnqueueError,
} from "../../../utils/job-queue";

const kinds = [
  "state",
  "county",
  "city",
  "township",
  "school_district",
  "special_district",
  "regional",
  "tribal",
] as const;

const jurisdictionForm = z
  .strictObject({
    census: z
      .string()
      .regex(/^\d{6}$/u)
      .optional(),
    requestIds: z.array(z.string().max(50)).max(200).default([]),
    enable: z.boolean().default(false),
    state: z.enum(states.map((s) => s.code) as [string, ...string[]], {
      message: "Choose a state",
    }),
    classification: z.enum(kinds, { message: "Choose a kind of place" }),
    name: z.string().trim().min(1, "Enter the place's name"),
    divisionId: z
      .string()
      .trim()
      .regex(
        /^ocd-division\/country:us\/[a-z_]+:[^/\s]+(?:\/[a-z_]+:[^/\s]+)*$/u,
        "Division ID: use an OCD division ID",
      )
      .or(z.literal("")),
    timeZone: z.string().min(1, "Choose a time zone"),
    url: z
      .url({ protocol: /^https?$/u, message: "Website: enter a full address" })
      .or(z.literal("")),
    source: z
      .strictObject({ pluginId: z.string().min(1), config: z.string() })
      .nullable(),
    bodies: z
      .array(
        z.strictObject({
          name: z.string().trim().min(1, "Enter each body's name"),
          classification: z.enum([
            "council",
            "board",
            "commission",
            "committee",
            "subcommittee",
          ]),
          governing: z.boolean(),
          scheme: z.string().min(1),
          value: z.string().min(1),
        }),
      )
      .min(1, "Pick at least one body"),
  })
  .refine((input) => !input.source || input.enable, {
    message: "Confirm that this source should start importing meetings",
  });

/**
 * Queues the first import for a newly created source and job run.
 * @param event The current request.
 * @param admin The admin who added the place.
 * @param sourceId The new source.
 * @returns Nothing.
 */
async function queueFirstImport(
  event: H3Event,
  admin: Actor,
  sourceId: string,
): Promise<void> {
  const { d1, queue } = jobQueueBindings(event);
  try {
    await enqueueManualJobs({
      d1,
      db: useDb(event),
      queue,
      admin,
      jobs: [
        {
          kind: "import",
          targetId: sourceId,
          dedupKey: jobDedupKeyForImport(sourceId),
          message: (jobRunId) => ({
            sourceId,
            trigger: "manual",
            jobRunId,
          }),
        },
      ],
    });
  } catch (error) {
    throwJobEnqueueError(
      error,
      "The place was added, but its first import couldn't be queued",
    );
  }
}

/**
 * Adds a place, its bodies and the source that imports them, all at once, then
 * queues the source's first import.
 * @param event The current request.
 * @returns The new jurisdiction and source.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{ jurisdictionId: string; sourceId: string | null }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    const admin = event.context.admin ?? (await requireAdmin(event));
    const parsed = jurisdictionForm.safeParse(await readBody(event));
    if (!parsed.success) {
      throw createError({
        statusCode: 422,
        statusMessage: "The place has problems",
        data: { issues: parsed.error.issues.map((i) => i.message) },
      });
    }
    const input = parsed.data;
    const plan = await preparePlace(event, input);
    if (input.census) {
      const db = useDb(event);
      plan.statements.push(
        db
          .updateTable("jurisdiction_directory")
          .set({ jurisdiction_id: plan.jurisdictionId })
          .where("census_id", "=", input.census)
          .compile(),
        ...buildTrackingDecision(db, `census_${input.census}`, {
          status: "closed",
          ids: input.requestIds,
          actor: actorOf(admin),
          now: new Date().toISOString(),
          note: plan.sourceId
            ? "The place was set up. Check its public bodies for coverage."
            : "The place was added. Meeting imports are still off.",
        }),
        buildAuditEvent(db, {
          action: "directory.link",
          targetId: plan.jurisdictionId,
          actor: actorOf(admin),
          after: { census: input.census, sourceId: plan.sourceId },
          now: new Date().toISOString(),
        }),
      );
    }
    await runBatch(event, plan.statements);
    if (plan.sourceId) {
      await queueFirstImport(event, actorOf(admin), plan.sourceId);
    }
    setResponseStatus(event, 201);
    return { jurisdictionId: plan.jurisdictionId, sourceId: plan.sourceId };
  },
);

/**
 * Check the directory entry and source before building the atomic setup.
 * @param event The admin request.
 * @param input The validated setup form.
 * @returns The jurisdiction and source plan.
 */
async function preparePlace(
  event: H3Event,
  input: z.infer<typeof jurisdictionForm>,
) {
  if (input.census) {
    const entry = await directoryEntry(useDb(event), input.census);
    if (
      !entry ||
      entry.jurisdictionId ||
      entry.state !== input.state ||
      !entry.active
    ) {
      throw createError({
        statusCode: 409,
        statusMessage:
          "Choose an active, unlinked listing in the selected state",
      });
    }
  }
  const source = input.source && {
    pluginId: input.source.pluginId,
    name: `${input.name}: ${input.source.pluginId}`,
    config: await checkConfig(
      event,
      input.source.pluginId,
      input.source.config,
    ),
  };
  const plan = buildAddJurisdiction(
    useDb(event),
    {
      ...input,
      divisionId:
        input.divisionId ||
        ocdDivisionId(input.state, input.classification, input.name),
      url: input.url || null,
      source: source ?? undefined,
    },
    new Date().toISOString(),
  );
  return plan;
}
