/** Sending notifications to a stand-in push service. */
import { createDecipheriv, createECDH, hkdfSync } from "node:crypto";

import {
  addPushDevice,
  createDb,
  getMeta,
  listPushDevices,
  PUSH_PUBLIC_KEY,
  recentPushTotals,
  type Db,
} from "@pma/db";
import { createTestDatabase, type TestDatabase } from "@pma/db/testing";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";

import { newPushKey } from "../../../scripts/lib/push-key.ts";
import { queueNotifications } from "./push-schedule.ts";
import {
  handlePushBatch,
  readPushKeys,
  type PushEnv,
  type PushMessage,
} from "./push-send.ts";

const now = new Date("2027-01-04T18:30:00.000Z");
const endpoint = "https://fcm.googleapis.com/fcm/send/very-secret-address";
const browser = createECDH("prime256v1");
const p256dh = browser.generateKeys("base64url");
const auth = Buffer.alloc(16, 7).toString("base64url");
const note = { title: "Council", body: "Posted an agenda", path: "/x" };

let testDb: TestDatabase;
let db: Db;
let env: PushEnv;
let deviceId = "";
const service = vi.fn<typeof fetch>();
const logged = vi.fn<(...words: unknown[]) => void>();

beforeAll(async () => {
  testDb = await createTestDatabase();
  db = createDb(testDb.d1);
  const at = now.toISOString();
  await db
    .insertInto("auth_user")
    .values({
      id: "ana",
      name: "Ana",
      email: "ana@example.org",
      role: "reader",
      created_at: at,
      updated_at: at,
    })
    .execute();
  env = {
    DB: testDb.d1,
    PUSH_SIGNING_KEY: await newPushKey(),
    SITE_URL: "https://example.org",
  };
});

beforeEach(async () => {
  await db.deleteFrom("push_total").execute();
  const keys = { endpoint, p256dh, auth };
  deviceId = (await addPushDevice(db, "ana", keys, now)) ?? "";
  service.mockReset().mockResolvedValue(new Response(null, { status: 201 }));
  logged.mockReset();
  vi.stubGlobal("fetch", service);
  for (const level of ["log", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation(logged);
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await testDb.dispose();
});

/**
 * Handles one message.
 * @param body Changes to a message about news.
 * @param attempts Tries, this one included.
 * @returns What was asked of the queue.
 */
async function send(body: Partial<PushMessage> = {}, attempts = 1) {
  const ack = vi.fn<() => void>();
  const retry = vi.fn<(options?: QueueRetryOptions) => void>();
  const expiresAt = "2027-01-05T05:00:00.000Z";
  const message = {
    body: { kind: "news", deviceId, note, expiresAt, ...body },
    attempts,
    ack,
    retry,
  } as unknown as Message<PushMessage>;
  await handlePushBatch({ messages: [message] }, env, now);
  const words = JSON.stringify(logged.mock.calls);
  if (words.includes("secret")) throw new Error("An address was logged");
  return { ack, retry };
}

/**
 * Decrypts a message as a browser does (RFC 8291).
 * @param body The request's body.
 * @returns The text.
 */
function decrypt(body: Uint8Array): string {
  const bytes = Buffer.from(body);
  const salt = bytes.subarray(0, 16);
  const sender = bytes.subarray(21, 86);
  const info = Buffer.concat([
    Buffer.from("WebPush: info\0"),
    browser.getPublicKey(),
    sender,
  ]);
  const secret = browser.computeSecret(sender);
  const ikm = hkdfSync("sha256", secret, Buffer.alloc(16, 7), info, 32);
  const derive = (name: string, length: number) =>
    Buffer.from(
      hkdfSync(
        "sha256",
        Buffer.from(ikm),
        salt,
        `Content-Encoding: ${name}\0`,
        length,
      ),
    );
  const decipher = createDecipheriv(
    "aes-128-gcm",
    derive("aes128gcm", 16),
    derive("nonce", 12),
  );
  decipher.setAuthTag(bytes.subarray(-16));
  const text = Buffer.concat([
    decipher.update(bytes.subarray(86, -16)),
    decipher.final(),
  ]).toString();
  return text.slice(0, text.indexOf("\u0002"));
}

it("sends what only the browser can read, until 9 p.m.", async () => {
  const { ack } = await send();
  expect(ack).toHaveBeenCalledOnce();
  const [url, request] = service.mock.calls[0]!;
  expect(url).toBe(endpoint);
  const headers = new Headers(request?.headers);
  expect(headers.get("ttl")).toBe(String(10.5 * 60 * 60));
  expect(request?.redirect).toBe("manual");
  expect(JSON.parse(decrypt(request?.body as Uint8Array))).toEqual(note);

  const publicKey = readPushKeys(env.PUSH_SIGNING_KEY)!.publicKey;
  const signature = String(headers.get("authorization"));
  expect(signature).toMatch(new RegExp(`^vapid t=.+, k=${publicKey}$`, "u"));
  const token = signature.slice("vapid t=".length).split(",")[0]!;
  const claims = JSON.parse(
    Buffer.from(token.split(".")[1]!, "base64url").toString(),
  ) as unknown;
  expect(claims).toMatchObject({
    aud: "https://fcm.googleapis.com",
    sub: "https://example.org",
  });
  expect(await recentPushTotals(db, now)).toEqual({ sent: 1, failed: 0 });
});

it.each([404, 410])("forgets a device that's gone (%i)", async (status) => {
  service.mockResolvedValue(new Response(null, { status }));
  const { ack } = await send();
  expect(ack).toHaveBeenCalledOnce();
  expect(await listPushDevices(db, "ana")).toEqual([]);
});

it("tries again when the service is busy, for a while", async () => {
  const headers = { "retry-after": "120" };
  service.mockResolvedValueOnce(new Response(null, { status: 429, headers }));
  expect((await send()).retry).toHaveBeenCalledWith({ delaySeconds: 120 });
  service.mockResolvedValueOnce(new Response(null, { status: 503 }));
  expect((await send({}, 2)).retry).toHaveBeenCalledWith({ delaySeconds: 120 });
  service.mockRejectedValueOnce(new Error(`no route to ${endpoint}`));
  expect((await send({}, 3)).retry).toHaveBeenCalledOnce();
  service.mockResolvedValueOnce(new Response(null, { status: 503 }));
  const last = await send({}, 6);
  expect(last.retry).not.toHaveBeenCalled();
  expect(last.ack).toHaveBeenCalledOnce();
  expect(await recentPushTotals(db, now)).toEqual({ sent: 0, failed: 1 });
});

it("keeps the device when the service refuses the message", async () => {
  service.mockResolvedValue(new Response(null, { status: 403 }));
  await send();
  expect(logged).toHaveBeenCalledOnce();
  expect(await listPushDevices(db, "ana")).toHaveLength(1);
});

it("sends nothing late, or to a device that was turned off", async () => {
  await send({ expiresAt: now.toISOString() });
  await send({ deviceId: "gone" });
  expect(service).not.toHaveBeenCalled();
});

it("sends a test", async () => {
  await send({ kind: "test" });
  const body = service.mock.calls[0]?.[1]?.body as Uint8Array;
  expect(decrypt(body)).toContain("Notifications are on");
});

it("queues nothing without a key, and publishes the key it has", async () => {
  const sendBatch = vi.fn<Queue<PushMessage>["sendBatch"]>();
  const queue = { sendBatch } as unknown as Queue<PushMessage>;
  const { PUSH_SIGNING_KEY: _, ...without } = env;
  expect(await queueNotifications({ ...without, PUSH_QUEUE: queue }, now)).toBe(
    0,
  );
  expect(await getMeta(db, PUSH_PUBLIC_KEY)).toBeUndefined();
  await queueNotifications({ ...env, PUSH_QUEUE: queue }, now);
  expect(await getMeta(db, PUSH_PUBLIC_KEY)).toBe(
    readPushKeys(env.PUSH_SIGNING_KEY)?.publicKey,
  );
  expect(sendBatch).not.toHaveBeenCalled();
});
