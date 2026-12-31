/** The file someone gets from "Download my data" (ADR 0027). */
import { ACCOUNT_DATA } from "./account-data.ts";
import { contactEmail } from "./account-email.ts";
import type { ExportContext } from "./account-export-sections.ts";
import type { Db } from "./index.ts";

/** Secrets in tables that are otherwise exported. */
const SECRETS =
  "Your recovery code's hash, the tokens that keep you signed in, and your passkeys' key material. They could be used to sign in.";

/**
 * Reads what the account's own row says.
 * @param db The database.
 * @param userId The account.
 * @returns Its details, with an address only if it has one.
 */
async function readAccount(db: Db, userId: string) {
  const row = await db
    .selectFrom("auth_user")
    .selectAll()
    .where("id", "=", userId)
    .executeTakeFirstOrThrow();
  const emailAddress = contactEmail(row.email);
  return {
    emailAddress,
    details: {
      id: row.id,
      name: row.name,
      ...(emailAddress
        ? {
            emailAddress,
            emailsAboutDecisions: row.notify_decisions === 1,
          }
        : {}),
      role: row.role,
      created: row.created_at,
      lastChanged: row.updated_at,
      requestToContribute: row.contributor_requested_at
        ? {
            whatYouWrote: row.contributor_request,
            sent: row.contributor_requested_at,
          }
        : null,
    },
  };
}

/**
 * Lists the public bodies an address gets updates about. They're stored by
 * address, not by account.
 * @param db The database.
 * @param email The address.
 * @returns Each body and its dates.
 */
async function readEmailUpdates(db: Db, email: string) {
  return await db
    .selectFrom("email_subscription as s")
    .innerJoin("body as b", "b.id", "s.body_id")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .select([
      "b.name as publicBody",
      "j.name as place",
      "s.created_at as askedFor",
      "s.confirmed_at as confirmed",
    ])
    .where("s.email", "=", email.trim().toLowerCase())
    .orderBy("s.created_at")
    .execute();
}

/**
 * Gathers everything stored about an account, except secrets.
 * @param db The database.
 * @param context The account and the site's origin.
 * @param now When, ISO 8601.
 * @returns The file's contents.
 */
export async function exportAccount(
  db: Db,
  context: ExportContext,
  now: string,
): Promise<Record<string, unknown>> {
  const leftOut = new Set([SECRETS]);
  const reads: Promise<[string, unknown]>[] = [];
  for (const { inExport } of ACCOUNT_DATA) {
    if ("leftOut" in inExport) leftOut.add(inExport.leftOut);
    else {
      const { section, read } = inExport;
      reads.push(read(db, context).then((data) => [section, data]));
    }
  }
  const [{ details, emailAddress }, ...sections] = await Promise.all([
    readAccount(db, context.userId),
    ...reads,
  ]);
  return {
    about: `Everything the Open Minutes Project stores about this account, from ${context.siteUrl}. Dates are in UTC.`,
    downloaded: now,
    leftOut: [...leftOut],
    account: details,
    ...Object.fromEntries(sections),
    ...(emailAddress
      ? { emailUpdates: await readEmailUpdates(db, emailAddress) }
      : {}),
  };
}
