import {
  buildSetRole,
  buildSuspend,
  buildUnsuspend,
  listAccounts,
} from "@pma/db";
import { z } from "zod";

const change = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("role"),
    role: z.enum(["reader", "contributor"]),
  }),
  z.object({
    action: z.literal("suspend"),
    reason: z.string().trim().min(1, "Say why").max(500),
  }),
  z.object({ action: z.literal("unsuspend") }),
]);

/**
 * Changes someone's role, or suspends them, recording it in the audit trail.
 * Admins can't be changed here; they're made by `pnpm admin:create`.
 * @param event The current request; `id` is the account.
 * @returns The account after the change.
 */
export default defineEventHandler(async (event) => {
  const admin = event.context.admin ?? (await requireAdmin(event));
  const id = getRouterParam(event, "id") ?? "";
  const parsed = change.safeParse(await readBody(event));
  if (!parsed.success) {
    throw createError({
      statusCode: 422,
      statusMessage: parsed.error.issues[0]?.message ?? "Invalid change",
    });
  }
  const db = useDb(event);
  const [account] = await listAccounts(db, id);
  if (!account) {
    throw createError({ statusCode: 404, statusMessage: "No such account" });
  }
  if (account.role === "admin") {
    throw createError({
      statusCode: 403,
      statusMessage: "Admins can't be changed here",
    });
  }
  const actor = actorOf(admin);
  const now = new Date().toISOString();
  const body = parsed.data;
  const statements =
    body.action === "role"
      ? buildSetRole(db, account, body.role, actor, now)
      : body.action === "suspend"
        ? buildSuspend(db, id, body.reason, actor, now)
        : buildUnsuspend(db, id, actor, now);
  await runBatch(event, statements);
  return (await listAccounts(db, id))[0];
});
