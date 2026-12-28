/** The shape of a state's entry, and reading states from division IDs. */

/** One state's (or DC's) codes and name. */
export interface StateProfile {
  /** Postal code, lowercase, e.g. `or`. */
  code: string;
  name: string;
  /** Census FIPS state code, e.g. `41`. */
  fips: string;
}

/**
 * The OCD division ID of a state or DC.
 *
 * @param code Postal code, e.g. `or` or `dc`.
 * @returns e.g. `ocd-division/country:us/state:or`.
 */
export function stateDivisionId(code: string): string {
  return code === "dc"
    ? "ocd-division/country:us/district:dc"
    : `ocd-division/country:us/state:${code}`;
}

const stateIn =
  /^ocd-division\/country:us\/(?:state:([a-z]{2})|district:(dc))(?:\/|$)/u;

/**
 * The postal code of the state a US division lies in.
 *
 * @param divisionId Any OCD division ID, e.g. a county's.
 * @returns e.g. `or`, or undefined outside a US state or DC.
 */
export function stateCodeOf(divisionId: string): string | undefined {
  const m = stateIn.exec(divisionId);
  return m?.[1] ?? m?.[2];
}
