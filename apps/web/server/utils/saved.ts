import type { SessionUser } from "@pma/auth";
import {
  canBeSaved,
  removeAllSavedIn,
  removeSaved,
  saveItem,
  takeRateLimit,
  type SavedItem,
} from "@pma/db";
import type { H3Event } from "h3";
import { z } from "zod";

/** How often an account may change what it saved. */
const changes = { windowMs: 60 * 60 * 1000, max: 200 };

/** What a form or the page's script posts. */
const changeForm = z
  .object({
    meeting: z.string().regex(/^meeting_[0-7][0-9a-z]{25}$/u),
    /** The transcript and time, for a moment. */
    transcript: z.string().optional(),
    start: z.coerce.number().int().min(0).optional(),
    /** `1` saves it, `0` removes it, and `none` removes all of its meeting. */
    saved: z.enum(["0", "1", "none"]),
  })
  .refine(
    (form) => (form.transcript === undefined) === (form.start === undefined),
  );

/** What became of a change. */
export type SavedOutcome = "done" | "full" | "limit" | "missing";

/** A change someone asked for. */
export interface SavedChange {
  item: SavedItem;
  saved: "0" | "1" | "none";
}

/**
 * The signed-in owner of the saved items asked for, whose answer nothing may
 * keep a copy of.
 * @param event The current request.
 * @returns The user, or 401 when signed out.
 */
export async function savedOwner(event: H3Event): Promise<SessionUser> {
  setResponseHeader(event, "cache-control", "private, no-store");
  return await requireCan(event, "saved:manage");
}

/**
 * Reads a change from a posted form.
 * @param event The current request.
 * @returns The change, or 400 when it makes no sense.
 */
export async function readSavedChange(event: H3Event): Promise<SavedChange> {
  const form = changeForm.safeParse(await readBody(event));
  if (!form.success) {
    throw createError({ statusCode: 400, statusMessage: "Unknown change" });
  }
  const { meeting, transcript, start, saved } = form.data;
  return {
    item: {
      meetingId: meeting,
      moment:
        transcript !== undefined && start !== undefined
          ? { artifactId: transcript, start }
          : null,
    },
    saved,
  };
}

/**
 * Makes a change, counting it against the account's hourly limit.
 * @param event The current request.
 * @param userId The account.
 * @param change The change.
 * @returns What became of it.
 */
export async function changeSaved(
  event: H3Event,
  userId: string,
  change: SavedChange,
): Promise<SavedOutcome> {
  const db = useDb(event);
  const { item, saved } = change;
  const limit = { ...changes, now: new Date() };
  if (!(await takeRateLimit(db, `saved:${userId}`, limit))) return "limit";
  if (saved === "none") await removeAllSavedIn(db, userId, item.meetingId);
  else if (saved === "0") await removeSaved(db, userId, item);
  else if (!(await canBeSaved(db, item))) return "missing";
  else if (!(await saveItem(db, userId, item))) return "full";
  return "done";
}
