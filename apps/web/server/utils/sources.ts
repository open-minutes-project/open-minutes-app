import {
  buildSaveSource,
  chunk,
  D1_MAX_PARAMETERS,
  matchTitleRule,
  parseTypeId,
  type SourceInput,
  type SourceDetail,
} from "@pma/db";
import { checkSourceConfig, plugins, type ConfigCheck } from "@pma/plugins";
import type { H3Event } from "h3";
import type { CompiledQuery } from "kysely";
import { z } from "zod";

// The form posts settings as JSON text so admins can paste them.
const sourceForm = z.strictObject({
  pluginId: z.string().min(1, "Choose a plugin"),
  name: z.string().trim().min(1, "Enter a name"),
  config: z.string(),
  enabled: z.boolean(),
  lookbackDays: z.int().min(0).max(3650),
  lookaheadDays: z.int().min(0).max(3650),
  alertAfterRuns: z.int().min(1, "Alert after at least 1 run").max(100),
  expectsMeetings: z.boolean(),
  bodies: z.array(
    z.strictObject({
      scheme: z.string().trim().min(1, "Enter a scheme"),
      value: z.string().trim().min(1, "Enter a value"),
      bodyId: z.string().min(1, "Choose a body"),
    }),
  ),
  titleRules: z
    .array(
      z.strictObject({
        titleIncludes: z
          .string()
          .trim()
          .min(1, "Enter the text titles contain"),
        // "" from the form's "Skip the meeting".
        bodyId: z.string().transform((v) => (v === "" ? null : v)),
      }),
    )
    .default([]),
});

/**
 * Stops the request with a 422 listing what to fix.
 * @param issues One line per problem.
 * @returns Never.
 */
function reject(issues: string[]): never {
  throw createError({
    statusCode: 422,
    statusMessage: "The source has problems",
    data: { issues },
  });
}

/**
 * Checks settings against a plugin's `configSchema`: bundled plugins here,
 * plugins written in the admin editor in their sandbox.
 * @param event The current request.
 * @param pluginId The plugin chosen.
 * @param config The settings.
 * @returns The check.
 */
async function checkPlugin(
  event: H3Event,
  pluginId: string,
  config: unknown,
): Promise<ConfigCheck> {
  if (plugins.has(pluginId)) return checkSourceConfig(pluginId, config);
  const service = event.context.cloudflare?.env.INGEST;
  if (!service) {
    return { ok: false, issues: [`no plugin "${pluginId}" in this Worker`] };
  }
  return await service
    .checkConfig(pluginId, config)
    .catch((error: unknown) => ({
      ok: false as const,
      issues: [error instanceof Error ? error.message : String(error)],
    }));
}

/**
 * Parses the settings text and checks it against the plugin's `configSchema`.
 * @param event The current request.
 * @param pluginId The plugin chosen.
 * @param text The settings, as JSON text.
 * @returns The settings, re-serialized.
 */
export async function checkConfig(
  event: H3Event,
  pluginId: string,
  text: string,
): Promise<string> {
  let config: unknown;
  try {
    config = JSON.parse(text.trim() === "" ? "{}" : text);
  } catch {
    reject(["Settings: not valid JSON"]);
  }
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    reject(["Settings: must be a JSON object"]);
  }
  const check = await checkPlugin(event, pluginId, config);
  if (!check.ok) reject(check.issues.map((i) => `Settings: ${i}`));
  // Store what the admin wrote, not the parsed form, so defaults stay implicit.
  return JSON.stringify(config, null, 2);
}

/**
 * Checks that each mapping is unique and names a real body.
 * @param event The current request.
 * @param bodies The mappings entered.
 */
async function checkBodies(
  event: H3Event,
  bodies: SourceInput["bodies"],
): Promise<void> {
  const keys = bodies.map((b) => `${b.scheme} ${b.value}`);
  const issues = keys
    .filter((k, i) => keys.indexOf(k) !== i)
    .map((k) => `Bodies: "${k}" is mapped twice`);
  const ids = [...new Set(bodies.map((b) => b.bodyId))];
  if (ids.length > 0) {
    const db = useDb(event);
    const found = (
      await Promise.all(
        chunk(ids, D1_MAX_PARAMETERS).map((group) =>
          db.selectFrom("body").select("id").where("id", "in", group).execute(),
        ),
      )
    ).flat();
    const known = new Set(found.map((b) => b.id));
    for (const id of ids) {
      if (!known.has(id)) issues.push(`Bodies: no body "${id}"`);
    }
  }
  if (issues.length > 0) reject(issues);
}

/**
 * Reads and validates a source from the admin form.
 * @param event The current request.
 * @param current Use stored mappings on the settings tab.
 * @returns The source, with settings valid for its plugin.
 */
export async function readSourceInput(
  event: H3Event,
  current?: SourceDetail,
): Promise<SourceInput> {
  const parsed = sourceForm.safeParse(await readBody(event));
  if (!parsed.success) {
    reject(
      parsed.error.issues.map((i) =>
        [i.path.map(String).join("."), i.message].filter(Boolean).join(": "),
      ),
    );
  }
  const input = parsed.data;
  if (current) {
    input.bodies = current.bodies;
    input.titleRules = current.titleRules;
  }
  for (const [index, rule] of input.titleRules.entries()) {
    if (
      rule.bodyId &&
      matchTitleRule(input.titleRules.slice(0, index), rule.titleIncludes)
    ) {
      reject([
        `Title rule ${index + 1} is hidden by an earlier rule. Put more specific rules first.`,
      ]);
    }
  }
  const config = await checkConfig(event, input.pluginId, input.config);
  if (
    input.enabled &&
    input.bodies.length === 0 &&
    !input.titleRules.some((rule) => rule.bodyId)
  )
    reject(["Select a public body before enabling imports."]);
  await checkBodies(event, [
    ...input.bodies,
    ...input.titleRules.flatMap((r) =>
      r.bodyId === null
        ? []
        : [{ scheme: "title", value: r.titleIncludes, bodyId: r.bodyId }],
    ),
  ]);
  return { ...input, config };
}

/**
 * Adds a source, or replaces an existing one's settings, all at once.
 * @param event The current request.
 * @param input The validated source.
 * @param id The source to edit; omit to add one.
 * @param edit Which tab and version the admin submitted.
 * @param edit.section Fields to save.
 * @param edit.editVersion Version sent by the form.
 * @param extra More statements to run in the same batch, such as an audit.
 * @returns The source's ID.
 */
export async function saveSource(
  event: H3Event,
  input: SourceInput,
  id?: string,
  extra: readonly CompiledQuery[] = [],
  edit?: { section: "settings" | "mappings"; editVersion: number },
): Promise<string> {
  const plan = buildSaveSource(useDb(event), input, {
    id,
    ...edit,
    now: new Date().toISOString(),
  });
  try {
    await runBatch(event, [...plan.statements, ...extra]);
  } catch (error) {
    if (String(error).includes("Stale source edit")) staleSource();
    throw error;
  }
  return plan.id;
}

/**
 * Stop an old form from undoing another admin's changes.
 * @returns Never.
 */
export function staleSource(): never {
  throw createError({
    statusCode: 409,
    statusMessage: "Source changed",
    data: { issues: ["This source changed. Refresh the page before saving."] },
  });
}

/**
 * Check before queuing a manual import, starting or resuming a backfill.
 * @param event Admin request.
 * @param id The source.
 * @returns The enabled source ID.
 */
export async function requireEnabledSource(
  event: H3Event,
  id: string,
): Promise<string> {
  const source = parseTypeId(id, "source")
    ? await useDb(event)
        .selectFrom("source")
        .select(["id", "enabled"])
        .where("id", "=", id)
        .executeTakeFirst()
    : undefined;
  if (!source)
    throw createError({ statusCode: 404, statusMessage: "No such source" });
  if (!source.enabled)
    throw createError({
      statusCode: 409,
      statusMessage: "Enable this source before importing meetings",
    });
  return source.id;
}
