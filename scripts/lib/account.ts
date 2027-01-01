/**
 * What's in the Cloudflare account a deploy goes to: the two Workers, their
 * secrets and versions, and the database, bucket and queues they use. All of it
 * is found by name, so no ID has to be copied into the repository.
 */
import ingestConfig from "../../workers/ingest/cloudflare.config.ts";
import webConfig from "../../workers/web/cloudflare.config.ts";
import { cf } from "./cf.ts";

/** The parts of a `cloudflare.config.ts` read here. */
interface WorkerConfig {
  name: string;
  domains?: string[];
  env: Record<string, { type: string; name?: string }>;
}

const web = (webConfig as unknown as { worker: WorkerConfig }).worker;
const ingest = (ingestConfig as unknown as { worker: WorkerConfig }).worker;

/** The Workers' names. */
export const workerNames = { web: web.name, ingest: ingest.name };

/** The web app's custom domains. */
export const webHostnames = web.domains ?? [];

/** The two Workers deployed together. */
export type DeploymentTarget = "ingest" | "web";

/**
 * Orders deployments so an old API never sees jobs it cannot understand.
 * @param ingestExists Whether the ingest Worker is already deployed.
 * @returns The Workers in deployment order.
 */
export function deploymentOrder(ingestExists: boolean): DeploymentTarget[] {
  return ingestExists ? ["web", "ingest"] : ["ingest", "web"];
}

/**
 * Names what both Workers bind of one kind.
 * @param type The kind, such as `queue`.
 * @returns Each name once.
 */
function bound(type: string): string[] {
  const all = [web, ingest].flatMap((worker) => Object.values(worker.env));
  return [
    ...new Set(all.flatMap((b) => (b.type === type && b.name ? [b.name] : []))),
  ];
}

/**
 * Runs a lookup.
 * @param args Arguments for `cf`.
 * @param missing The API's error code for something that doesn't exist.
 * @returns The result, or undefined if it doesn't exist. Any other failure is
 *   thrown, so that nothing is made or replaced on a guess.
 */
function lookUp<T>(args: string[], missing: number): T | undefined {
  try {
    return JSON.parse(cf(args, { capture: true })) as T;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (new RegExp(String.raw`"code":\s*${missing}\b`, "u").test(message)) {
      return undefined;
    }
    throw error;
  }
}

/** A Worker's deployments, the live one first. */
interface Deployments {
  deployments: { versions: { version_id: string; percentage: number }[] }[];
}

/**
 * Lists a Worker's deployments.
 * @param name The Worker.
 * @returns Them, or undefined if the account has no such Worker.
 */
function deployments(name: string): Deployments | undefined {
  return lookUp(["workers", "deployments", "list", "--worker", name], 10007);
}

/**
 * Checks whether a Worker already exists.
 * @param name The Worker.
 * @returns Whether the account has it.
 */
export function workerExists(name: string): boolean {
  return deployments(name) !== undefined;
}

/**
 * The versions of a Worker taking traffic.
 * @param name The Worker.
 * @returns Their IDs.
 */
export function liveVersions(name: string): string[] {
  const [live] = deployments(name)?.deployments ?? [];
  return (live?.versions ?? [])
    .filter((v) => v.percentage > 0)
    .map((v) => v.version_id);
}

/**
 * Lists the names of a Worker's secrets.
 * @param name The Worker.
 * @returns Secret names; empty before its first deploy.
 */
export function secretNames(name: string): string[] {
  const list = lookUp<{ name: string }[]>(
    ["workers", "secrets", "list", "--worker", name],
    10007,
  );
  return (list ?? []).map((secret) => secret.name);
}

/**
 * Looks up the production database by name.
 * @param create Create it if it doesn't exist yet (the first deploy).
 * @returns Its ID.
 */
export function findDatabase(create: boolean): string {
  const [name = ""] = bound("d1");
  const find = (): string | undefined =>
    (
      JSON.parse(cf(["d1", "list", "--name", name], { capture: true })) as {
        name: string;
        uuid: string;
      }[]
    ).find((db) => db.name === name)?.uuid;
  let id = find();
  if (!id && create) {
    console.log(`Creating D1 database "${name}"…`);
    cf(["d1", "create", "--name", name], { capture: true });
    id = find();
  }
  if (!id) throw new Error(missingDatabaseMessage(name));
  return id;
}

/**
 * Explains a missing database. The usual cause is `cf` pointing at a different
 * account from the one CI deploys to, so name the account searched.
 * @param name The database name.
 * @returns A message that says how to point `cf` at the right account.
 */
function missingDatabaseMessage(name: string): string {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  return [
    `No D1 database named "${name}" in ${account ? `account ${account}` : "the account cf chose"}.`,
    "It's created by the first deploy, in the account set by the repo's CLOUDFLARE_ACCOUNT_ID variable.",
    "Point cf at that account and try again:",
    "  export CLOUDFLARE_ACCOUNT_ID=<the repo variable's value>",
    "and either run `pnpm --filter @pma/web-worker exec cf auth login` with a user who can reach it,",
    "or export CLOUDFLARE_API_TOKEN=<a token for that account with D1 Edit>.",
  ].join("\n");
}

/** Creates the R2 buckets and queues the Workers use, if missing. */
export function ensureResources(): void {
  for (const name of bound("r2")) {
    if (!lookUp(["r2", "buckets", "get", name], 10006)) {
      console.log(`Creating R2 bucket "${name}"…`);
      cf(["r2", "buckets", "create", "--name", name], { capture: true });
    }
  }
  for (const name of bound("queue")) {
    const found = JSON.parse(
      cf(["queues", "list", "--name", name], { capture: true }),
    ) as { queue_name: string }[];
    if (!found.some((queue) => queue.queue_name === name)) {
      console.log(`Creating queue "${name}"…`);
      cf(["queues", "create", "--queue-name", name], { capture: true });
    }
  }
}
