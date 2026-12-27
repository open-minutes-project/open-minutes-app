import { directoryEntry, pendingTracking, requestTracking } from "@pma/db";
import { z } from "zod";

const requestForm = z.object({
  census: z.string().regex(/^\d{6}$/u),
  body: z.string().trim().min(1).max(200),
  website: z
    .union([
      z.literal(""),
      z
        .url({ protocol: /^https$/u, normalize: true })
        .max(1000)
        .refine((address) => {
          if (!URL.canParse(address)) return false;
          const link = new URL(address);
          return !link.username && !link.password;
        }),
    ])
    .default(""),
  note: z.string().trim().max(1000).default(""),
});

/**
 * Record demand without contacting a publisher or scheduling an import.
 * @param event Plain form submission from a signed-in reader.
 * @returns The requester's account or the form with field errors.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "tracking:request");
  const form = await readForm(event);
  const parsed = requestForm.safeParse(form);
  if (!parsed.success) {
    const errors = failedFields(parsed.error);
    if (errors.includes("census"))
      throw createError({ statusCode: 400, statusMessage: "Choose a place" });
    // Keep private notes and links out of URLs, logs and browser history.
    return backToForm(
      event,
      "/request-tracking",
      { census: form.census! },
      errors,
    );
  }
  const db = useDb(event);
  const { census } = parsed.data;
  const entry = await directoryEntry(db, census);
  if (!entry || !entry.active || entry.tracking) {
    throw createError({
      statusCode: 409,
      statusMessage: "This listing no longer accepts requests",
    });
  }
  const saved = await requestTracking(db, {
    ...parsed.data,
    userId: user.id,
    now: new Date().toISOString(),
    dailyLimit: LIMITS.reportsPerDay,
  });
  if (!saved && !(await pendingTracking(db, user.id, census))) {
    throw createError({
      statusCode: 429,
      statusMessage: "Request limit reached. Try again tomorrow.",
    });
  }
  return sendRedirect(event, "/account?sent=tracking#suggestions", 303);
});
