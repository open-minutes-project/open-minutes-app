/** Queues browser notifications about favorites, every hour. */
import {
  createDb,
  isSchedulePaused,
  publishPushKey,
  takePushNews,
} from "@pma/db";

import { newsNote } from "./push-message.ts";
import { readPushKeys, type PushEnv, type PushMessage } from "./push-send.ts";

/** The most messages a queue takes at once. */
const QUEUE_BATCH = 100;

/** The bindings needed to queue notifications. */
export interface PushScheduleEnv extends PushEnv {
  PUSH_QUEUE: Queue<PushMessage>;
}

/**
 * Queues one notification for each device with news. Without a signing key it
 * does nothing.
 * @param env The bindings.
 * @param now The time.
 * @returns How many were queued.
 */
export async function queueNotifications(
  env: PushScheduleEnv,
  now: Date,
): Promise<number> {
  const keys = readPushKeys(env.PUSH_SIGNING_KEY);
  if (!keys) {
    console.warn("Skipped notifications: PUSH_SIGNING_KEY isn't set");
    return 0;
  }
  const db = createDb(env.DB);
  await publishPushKey(db, keys.publicKey);
  if (await isSchedulePaused(db, "notifications")) return 0;
  const messages = (await takePushNews(db, now)).flatMap((news) => {
    const note = newsNote(news.notices);
    const { deviceId, expiresAt } = news;
    const body: PushMessage | null = note && {
      kind: "news",
      deviceId,
      note,
      expiresAt,
    };
    return body ? [{ body }] : [];
  });
  for (let i = 0; i < messages.length; i += QUEUE_BATCH) {
    // oxlint-disable-next-line no-await-in-loop -- a few batches, in order
    await env.PUSH_QUEUE.sendBatch(messages.slice(i, i + QUEUE_BATCH));
  }
  return messages.length;
}
