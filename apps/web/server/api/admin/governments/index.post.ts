import { buildAddGovernment, jobDedupKeyForImport, type Actor } from "@pma/db";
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

const governmentForm = z.strictObject({
  state: z.enum(states.map((s) => s.code) as [string, ...string[]], {
    message: "Choose a state",
  }),
  classification: z.enum(kinds, { message: "Choose a kind of government" }),
  name: z.string().trim().min(1, "Enter the government's name"),
  divisionId: z
    .string()
    .trim()
    .regex(
      /^ocd-division\/country:us\/[a-z_]+:[^/\s]+(?:\/[a-z_]+:[^/\s]+)*$/u,
      "Division ID: use an OCD division ID",
    )
    .or(z.literal("")),
  timeZone: z.string().min(1, "Choose a time zone"),
  url: z.url("Website: enter a full address").or(z.literal("")),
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
});

/**
 * Queues the first import for a newly created source and job run.
 * @param event The current request.
 * @param admin The admin who added the government.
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
      "The government was added, but its first import couldn't be queued",
    );
  }
}

/**
 * Adds a government, its bodies and the source that imports them, all at
 * once, then queues the source's first import.
 * @param event The current request.
 * @returns The new jurisdiction and source.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{ jurisdictionId: string; sourceId: string | null }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    const admin = event.context.admin ?? (await requireAdmin(event));
    const parsed = governmentForm.safeParse(await readBody(event));
    if (!parsed.success) {
      throw createError({
        statusCode: 422,
        statusMessage: "The government has problems",
        data: { issues: parsed.error.issues.map((i) => i.message) },
      });
    }
    const input = parsed.data;
    const source = input.source && {
      pluginId: input.source.pluginId,
      name: `${input.name}: ${input.source.pluginId}`,
      config: await checkConfig(
        event,
        input.source.pluginId,
        input.source.config,
      ),
    };
    const plan = buildAddGovernment(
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
    await runBatch(event, plan.statements);
    if (plan.sourceId) {
      await queueFirstImport(event, actorOf(admin), plan.sourceId);
    }
    setResponseStatus(event, 201);
    return { jurisdictionId: plan.jurisdictionId, sourceId: plan.sourceId };
  },
);
