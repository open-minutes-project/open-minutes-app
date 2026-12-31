/**
 * How far an admin's session can be trusted (ADR 0024). A role says what a
 * person may do; this says whether the session in front of us has shown
 * enough to do it. Pure, so every combination is unit-tested.
 */
import { roleOf, type RoleHolder } from "./roles.ts";

/** How long an admin's session lasts, however much it's used. */
export const ADMIN_SESSION_MS = 12 * 60 * 60 * 1000;

/**
 * How recently someone must have proved who they are for the riskiest
 * actions: an admin with a code, anyone else by signing in.
 */
export const FRESH_MS = 10 * 60 * 1000;

/**
 * The rollout stage. In `enroll`, an admin without a second factor is asked
 * to set one up but can still work. In `required`, they can only set one up
 * or sign out.
 */
export type MfaStage = "enroll" | "required";

/** What a session still has to do before it can use admin access. */
export type AssuranceNeed = "sign-in" | "enroll" | "verify";

/** The parts of a user this looks at. */
export type AssuredUser = RoleHolder & {
  twoFactorEnabled?: boolean | null | undefined;
};

/** The parts of a session this looks at. */
export interface SessionProof {
  createdAt: Date | string;
  mfaVerifiedAt?: string | null | undefined;
}

/**
 * Reads the rollout stage from configuration. Anything but `enroll`, such as
 * a missing or misspelled value, means `required`.
 * @param value The `ADMIN_MFA` variable.
 * @returns The stage.
 */
export function mfaStage(value?: string): MfaStage {
  return value === "enroll" ? "enroll" : "required";
}

/**
 * Whether a time is within a period before now. A time in the future isn't.
 * @param time The time.
 * @param period Milliseconds.
 * @param now The current time.
 * @returns True when it is.
 */
function within(time: Date | string, period: number, now: Date): boolean {
  const age = now.getTime() - new Date(time).getTime();
  return age >= 0 && age < period;
}

/**
 * What an admin must do before this session can use their access.
 * @param user The signed-in user.
 * @param session Their session.
 * @param stage The rollout stage.
 * @param now The current time.
 * @returns The next step, or null when there's none. People who aren't
 *   admins never need one.
 */
export function assuranceNeed(
  user: AssuredUser,
  session: SessionProof,
  stage: MfaStage,
  now: Date,
): AssuranceNeed | null {
  if (roleOf(user) !== "admin") return null;
  if (!within(session.createdAt, ADMIN_SESSION_MS, now)) return "sign-in";
  if (!user.twoFactorEnabled) return stage === "required" ? "enroll" : null;
  return session.mfaVerifiedAt ? null : "verify";
}

/**
 * Whether a session was verified recently enough for the riskiest actions:
 * connecting an app, approving a worker, activating plugin code, or changing
 * how you sign in.
 * @param user The signed-in user.
 * @param session Their session.
 * @param stage The rollout stage.
 * @param now The current time.
 * @returns True when no new code is needed.
 */
export function isFresh(
  user: AssuredUser,
  session: SessionProof,
  stage: MfaStage,
  now: Date,
): boolean {
  if (roleOf(user) !== "admin") return within(session.createdAt, FRESH_MS, now);
  if (assuranceNeed(user, session, stage, now)) return false;
  // Only while enrolling is optional: there's no factor to ask for yet.
  if (!user.twoFactorEnabled) return true;
  return within(session.mfaVerifiedAt ?? "", FRESH_MS, now);
}
