import { emailVolume, subscriptionCounts, type EmailVolume } from "@pma/db";

/** Emails a month included with Workers Paid; then $0.35 per 1,000. */
const EMAILS_PER_MONTH = 3000;

/**
 * This month's and today's email volume against the budget, and how many
 * people are subscribed (docs/research/email-provider.md). Never lists
 * addresses.
 * @param event The current request.
 * @returns Counts.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{
    month: EmailVolume;
    today: EmailVolume;
    included: number;
    subscriptions: { confirmed: number; pending: number };
  }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    const now = new Date();
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    ).toISOString();
    const dayStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    ).toISOString();
    const db = useDb(event);
    const [month, today, subscriptions] = await Promise.all([
      emailVolume(db, monthStart),
      emailVolume(db, dayStart),
      subscriptionCounts(db),
    ]);
    return { month, today, included: EMAILS_PER_MONTH, subscriptions };
  },
);
