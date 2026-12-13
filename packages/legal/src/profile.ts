/**
 * The shape of a state's legal profile: its open meetings act, and how its
 * closed-session citations are written.
 */

/** How a state's statute citations are recognized and normalized. */
export interface CitationStyle {
  /**
   * Regular expression source for a section number with its prefix, with the
   * section number in group 1, e.g. `ORS\s*(\d+\.\d+)`. Parenthesized
   * subsections after it are read by the parser.
   */
  section: string;
  /** Written before the section number when normalized, e.g. `ORS `. */
  prefix: string;
  /** Whether letters in subsections are lowercased, as ORS citations are. */
  lowercaseSubsections: boolean;
}

/** One state's (or DC's) profile. */
export interface StateProfile {
  /** Postal code, lowercase, e.g. `or`. */
  code: string;
  name: string;
  /** Census FIPS state code, e.g. `41`. */
  fips: string;
  /** The state's open meetings law. */
  act: {
    /** Its common name, e.g. "Public Meetings Law". */
    name: string;
    /** Its citation, e.g. "ORS 192.610 to 192.705". */
    citation: string;
    /** The official text, when checked. */
    url?: string;
  };
  /**
   * The provision that makes a local government's governing body subject to
   * the act, when narrower than the whole act (Oregon: `ORS 192.610(5)`).
   */
  governingBodyCitation?: string;
  /** How closed-session citations are written, when researched. */
  citations?: CitationStyle;
  /**
   * Date the act's name and citation were checked against the official
   * text. Absent means taken from secondary sources and not yet checked.
   */
  verifiedAt?: string;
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
