/**
 * State legal profiles: each state's open meetings law and how its
 * closed-session citations are written. Pure data and functions, so the
 * ingest Worker and the web app share them, and so they can move to a
 * community-maintained repository later.
 */
export * from "./citations.ts";
export * from "./divisions.ts";
export * from "./profile.ts";
export * from "./states.ts";

import type { StateProfile } from "./profile.ts";
import { stateCodeOf } from "./profile.ts";
import { states } from "./states.ts";

const byCode = new Map(states.map((s) => [s.code, s]));

/**
 * The profile of the state a division lies in.
 *
 * @param divisionId Any US OCD division ID.
 * @returns The state's profile, or undefined outside the US.
 */
export function profileFor(divisionId: string): StateProfile | undefined {
  const code = stateCodeOf(divisionId);
  return code === undefined ? undefined : byCode.get(code);
}
