/**
 * The states: their names and codes, Open Civic Data division IDs and time
 * zones. Pure data and functions, shared by the web app, the database package
 * and the scripts. It holds no laws or citations (ADR 0024).
 */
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
