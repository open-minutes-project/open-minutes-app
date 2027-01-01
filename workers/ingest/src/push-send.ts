/**
 * Delivers browser notifications through the push services of the browsers'
 * makers. An endpoint reaches one person's browser, so nothing here logs one,
 * or an error that could quote one.
 */
import { encryptNotification, vapidHeaders } from "@block65/webcrypto-web-push";
import {
  addPushTotals,
  createDb,
  isPushEndpoint,
  pushDeviceKeys,
  removePushDevice,
  type Db,
  type PushSubscriptionKeys,
} from "@pma/db";

import { TEST_NOTE, type PushNote } from "./push-message.ts";

/** The queue of notifications, in `cloudflare.config.ts`. */
export const PUSH_QUEUE = "public-meetings-notifications";

/** Tries for one notification, the first included; one more than `max_retries`. */
const MAX_TRIES = 6;
const MAX_WAIT_SECONDS = 60 * 60;
/** How long a test stays worth delivering. */
const TEST_TTL_SECONDS = 10 * 60;

/** One notification for one device. */
export type PushMessage =
  | { kind: "news"; deviceId: string; note: PushNote; expiresAt: string }
  | { kind: "test"; deviceId: string };

/** The key pair that shows push services who is sending. */
export interface PushKeys {
  publicKey: string;
  privateKey: string;
}

/** What sending needs. */
export interface PushEnv {
  DB: D1Database;
  /** The signing key, a private JWK made by `scripts/deploy.ts` (a secret). */
  PUSH_SIGNING_KEY?: string;
  /** The site's origin, which push services can contact us at. */
  SITE_URL: string;
}

/** What became of one message. */
type Outcome = "sent" | "failed" | "off" | { retryIn: number };

const base64url = /^[\w-]{43}$/u;

/**
 * Reads the signing key.
 * @param secret The private JWK, if it's set.
 * @returns The pair, base64url; null without a usable key.
 */
export function readPushKeys(secret: string | undefined): PushKeys | null {
  if (!secret) return null;
  let jwk: Partial<Record<"x" | "y" | "d", unknown>>;
  try {
    jwk = JSON.parse(secret) as typeof jwk;
  } catch {
    return null;
  }
  const { x, y, d } = jwk;
  const parts = [x, y, d].filter(
    (part): part is string => typeof part === "string" && base64url.test(part),
  );
  if (parts.length < 3) return null;
  // An uncompressed point: 4, then both coordinates.
  const point = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(parts[0]!, "base64url"),
    Buffer.from(parts[1]!, "base64url"),
  ]);
  return { publicKey: point.toString("base64url"), privateKey: parts[2]! };
}

/** Signed headers by push service, since Apple asks for hourly at most. */
const signed = new Map<
  string,
  { until: number; headers: Record<string, string> }
>();

/**
 * Signs for a push service, reusing the last signature for an hour.
 * @param keys The device.
 * @param vapid The key pair.
 * @param siteUrl Who is sending.
 * @param now The time.
 * @returns The headers.
 */
async function signFor(
  keys: PushSubscriptionKeys,
  vapid: PushKeys,
  siteUrl: string,
  now: Date,
): Promise<Record<string, string>> {
  const id = `${new URL(keys.endpoint).origin} ${vapid.publicKey}`;
  const last = signed.get(id);
  if (last && last.until > now.getTime()) return last.headers;
  const { headers } = await vapidHeaders(
    { endpoint: keys.endpoint, expirationTime: null, keys },
    { subject: siteUrl, ...vapid },
  );
  signed.set(id, { until: now.getTime() + 60 * 60_000, headers });
  return headers;
}

/**
 * How long to wait before trying again.
 * @param response What the push service said, if it answered.
 * @param tries Tries so far.
 * @returns Seconds.
 */
function waitSeconds(response: Response | null, tries: number): number {
  const asked = Number(response?.headers.get("retry-after"));
  const wait = asked > 0 ? asked : 30 * 2 ** tries;
  return Math.min(Math.ceil(wait), MAX_WAIT_SECONDS);
}

/** One delivery. */
interface Delivery {
  keys: PushSubscriptionKeys;
  note: PushNote;
  ttl: number;
  tries: number;
}

/**
 * Reads a push service's answer.
 * @param response The answer; null when there was none.
 * @param keys The device.
 * @param tries Tries so far.
 * @returns What became of the notification.
 */
function outcomeOf(
  response: Response | null,
  keys: PushSubscriptionKeys,
  tries: number,
): Outcome {
  if (response?.ok) return "sent";
  const status = response?.status ?? 0;
  if (status === 404 || status === 410) return "off";
  if (status === 0 || status === 429 || status >= 500) {
    return tries < MAX_TRIES
      ? { retryIn: waitSeconds(response, tries) }
      : "failed";
  }
  console.error("A push service refused a notification", {
    status,
    service: new URL(keys.endpoint).hostname.split(".").slice(-2).join("."),
  });
  return "failed";
}

/**
 * Sends one notification to a device's push service.
 * @param delivery What to send where.
 * @param vapid The key pair.
 * @param siteUrl Who is sending.
 * @param now The time.
 * @returns What became of it; "off" when the service says the device is gone.
 */
async function deliver(
  delivery: Delivery,
  vapid: PushKeys,
  siteUrl: string,
  now: Date,
): Promise<Outcome> {
  const { keys, note, ttl, tries } = delivery;
  const signature = await signFor(keys, vapid, siteUrl, now);
  let content: BodyInit;
  try {
    content = await encryptNotification(
      { endpoint: keys.endpoint, expirationTime: null, keys },
      new TextEncoder().encode(JSON.stringify(note)),
    );
  } catch {
    // The browser gave keys that can't be used.
    return "off";
  }
  let response: Response | null = null;
  try {
    response = await fetch(keys.endpoint, {
      method: "POST",
      // Never follow a service somewhere else.
      redirect: "manual",
      headers: {
        ...signature,
        ttl: String(ttl),
        urgency: "normal",
        "content-encoding": "aes128gcm",
        "content-type": "application/octet-stream",
      },
      body: content,
      signal: AbortSignal.timeout(10_000),
    });
    await response.body?.cancel();
  } catch {
    // The error can quote the address, so it isn't logged.
  }
  return outcomeOf(response, keys, tries);
}

/**
 * Sends one queued message, or finds it's no longer wanted.
 * @param db The database.
 * @param env The key and origin.
 * @param message The message, and how often it was tried.
 * @param message.body The message.
 * @param message.attempts Tries, this one included.
 * @param now The time.
 * @returns What became of it.
 */
async function sendOne(
  db: Db,
  env: PushEnv,
  { body, attempts }: Pick<Message<PushMessage>, "body" | "attempts">,
  now: Date,
): Promise<Outcome> {
  const vapid = readPushKeys(env.PUSH_SIGNING_KEY);
  if (!vapid) return "failed";
  // Looked up now, so nothing goes to a device turned off since.
  const keys = await pushDeviceKeys(db, body.deviceId);
  if (!keys) return "off";
  const isTest = body.kind === "test";
  const ttl = isTest
    ? TEST_TTL_SECONDS
    : Math.floor((Date.parse(body.expiresAt) - now.getTime()) / 1000);
  if (!isPushEndpoint(keys.endpoint) || ttl <= 0) return "failed";
  const note = isTest ? TEST_NOTE : body.note;
  const delivery = { keys, note, ttl, tries: attempts };
  const outcome = await deliver(delivery, vapid, env.SITE_URL, now);
  if (outcome === "off") await removePushDevice(db, body.deviceId);
  return outcome;
}

/**
 * Sends a batch of queued notifications.
 * @param batch The queue batch.
 * @param env The bindings.
 * @param now The time.
 * @returns Nothing.
 */
export async function handlePushBatch(
  batch: Pick<MessageBatch<PushMessage>, "messages">,
  env: PushEnv,
  now = new Date(),
): Promise<void> {
  const db = createDb(env.DB);
  const totals = { sent: 0, failed: 0 };
  await Promise.all(
    batch.messages.map(async (message) => {
      let outcome: Outcome;
      try {
        outcome = await sendOne(db, env, message, now);
      } catch {
        // Not logged in full: the error could quote a device.
        console.error("Preparing a notification failed");
        outcome =
          message.attempts < MAX_TRIES
            ? { retryIn: waitSeconds(null, message.attempts) }
            : "failed";
      }
      if (typeof outcome === "object") {
        message.retry({ delaySeconds: outcome.retryIn });
        return;
      }
      if (outcome !== "off") totals[outcome] += 1;
      message.ack();
    }),
  );
  await addPushTotals(db, totals, now).catch(() => {
    console.error("Counting notifications failed");
  });
}
