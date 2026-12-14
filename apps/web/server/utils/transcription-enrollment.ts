import { isAdmin, type Auth, type SessionUser } from "@pma/auth";
import {
  createTranscriptionWorker,
  revokeTranscriptionWorker,
  type Db,
} from "@pma/db";

/** How long a worker's display name may be. */
const MAX_WORKER_NAME = 80;

const UNAUTHORIZED = "An approved temporary sign-in is required.";

/** A refusal from worker enrollment with a readable reason. */
export class TranscriptionEnrollmentError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, message: string, code: string) {
    super(message);
    this.name = "TranscriptionEnrollmentError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

/** What enrolling one named worker needs. */
export interface EnrollmentInput {
  auth: Auth;
  db: Db;
  /** The raw Authorization header. Cookies are deliberately not accepted. */
  authorization: string | null | undefined;
  name: unknown;
  now?: Date;
}

/**
 * Reads the temporary Better Auth session token from a bearer header.
 * @param authorization The raw Authorization header.
 * @returns The token, or undefined when no bearer token was sent.
 */
function bearerToken(
  authorization: string | null | undefined,
): string | undefined {
  return /^Bearer\s+(\S+)$/iu.exec(authorization ?? "")?.[1];
}

/**
 * Normalizes the worker name or refuses an unusable one.
 * @param value What the CLI sent.
 * @returns A 1 to 80 character name.
 */
function workerName(value: unknown): string {
  const name =
    typeof value === "string" ? value.trim().replaceAll(/\s+/gu, " ") : "";
  if (name.length === 0 || name.length > MAX_WORKER_NAME) {
    throw new TranscriptionEnrollmentError(
      422,
      "Worker name must be 1 to 80 characters.",
      "invalid_name",
    );
  }
  return name;
}

/**
 * Authenticates the temporary bearer session and requires an admin.
 * @param auth The Better Auth instance.
 * @param authorization The raw Authorization header.
 * @returns The bearer-only headers and admin user.
 */
async function adminBearerSession(
  auth: Auth,
  authorization: string | null | undefined,
): Promise<{ headers: Headers; user: SessionUser; token: string }> {
  const token = bearerToken(authorization);
  if (!token) {
    throw new TranscriptionEnrollmentError(401, UNAUTHORIZED, "unauthorized");
  }
  // Only the bearer header goes to Better Auth, so a browser cookie can
  // never stand in for the device-flow session.
  const headers = new Headers({ authorization: "Bearer " + token });
  let session: Awaited<ReturnType<Auth["api"]["getSession"]>>;
  try {
    session = await auth.api.getSession({ headers });
  } catch {
    throw new TranscriptionEnrollmentError(401, UNAUTHORIZED, "unauthorized");
  }
  if (!session) {
    throw new TranscriptionEnrollmentError(401, UNAUTHORIZED, "unauthorized");
  }
  if (!isAdmin(session.user)) {
    throw new TranscriptionEnrollmentError(403, "Admins only", "forbidden");
  }
  return { headers, user: session.user, token };
}

/**
 * Revokes exactly the temporary bearer session used for enrollment and checks
 * that it can no longer authenticate.
 * @param auth The Better Auth instance.
 * @param headers Bearer-only headers for that session.
 * @param token The raw temporary session token.
 * @returns Nothing.
 */
async function invalidateSession(
  auth: Auth,
  headers: Headers,
  token: string,
): Promise<void> {
  try {
    const revoked = await auth.api.revokeSession({ body: { token }, headers });
    if (!revoked?.status || (await auth.api.getSession({ headers }))) {
      throw new Error("The temporary session is still active");
    }
  } catch {
    throw new TranscriptionEnrollmentError(
      500,
      "Enrollment couldn't finish. Run setup again to try again.",
      "revocation_failed",
    );
  }
}

/**
 * Turns an approved device session into one named transcription worker. The
 * session token is accepted only as a bearer token, must belong to an admin,
 * and is revoked before the dedicated worker token is returned. Cookies and
 * worker tokens cannot enroll.
 * @param input The auth instance, database, bearer header and worker name.
 * @returns The new worker's ID, name and one-time token.
 */
export async function enrollTranscriptionWorker(
  input: EnrollmentInput,
): Promise<{ id: string; name: string; token: string }> {
  const name = workerName(input.name);
  const { headers, user, token } = await adminBearerSession(
    input.auth,
    input.authorization,
  );
  const now = input.now ?? new Date();
  const worker = await createTranscriptionWorker(input.db, {
    name,
    createdBy: user.id,
    now,
  });
  try {
    await invalidateSession(input.auth, headers, token);
  } catch (error) {
    await revokeTranscriptionWorker(input.db, worker.id, now);
    throw error;
  }
  return { id: worker.id, name, token: worker.token };
}
