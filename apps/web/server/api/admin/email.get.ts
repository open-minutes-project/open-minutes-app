import { emailVolume, subscriptionCounts, type EmailVolume } from "@pma/db";

/** Emails a month included with Workers Paid; then $0.35 per 1,000. */
const INCLUDED_PER_MONTH = 3000;

/**
 * This month's email volume against the budget, and how many people are
 * subscribed (docs/research/email-provider.md). Never lists addresses.
 * @param event The current request.
 * @returns Counts.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{
    month: EmailVolume;
    included: number;
    subscriptions: { confirmed: number; pending: number };
  }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    const now = new Date();
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    ).toISOString();
    const db = useDb(event);
    const [month, subscriptions] = await Promise.all([
      emailVolume(db, monthStart),
      subscriptionCounts(db),
    ]);
    return { month, included: INCLUDED_PER_MONTH, subscriptions };
  },
);
