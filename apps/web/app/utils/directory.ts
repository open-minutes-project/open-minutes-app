// cspell:ignore RFPD
import { states } from "@pma/legal";

export const stateNames = new Map(
  states.map((state) => [state.code, state.name]),
);

/**
 * Set all-capital Census labels in mixed case for easier reading. Keep
 * local spellings and common acronyms, and retain the original in the API.
 * @param label Published label.
 * @returns Display name.
 */
export function directoryLabel(label: string): string {
  if (label !== label.toUpperCase()) return label;
  return label.replaceAll(/\p{L}+/gu, (word, index: number) => {
    if (
      /^(?:ISD|USD|CSD|EMS|ESD|RFPD|TDD|DC|II|III|IV|VI|VII|VIII|IX)$/u.test(
        word,
      )
    )
      return word;
    if (index && /^(?:OF|THE|AND|IN|FOR|AT)$/u.test(word))
      return word.toLowerCase();
    return word.charAt(0) + word.slice(1).toLowerCase();
  });
}

/**
 * Say where a listed place is, such as "Multnomah County, Oregon". The Census
 * gives the main county by its bare name, or a full name for places without an
 * ordinary county.
 * @param kind Type of place. A county's own listing only needs its state.
 * @param state Postal code.
 * @param area Census county area name, if listed.
 * @returns The county or its equivalent, then the state.
 */
export function placeLocation(
  kind: string,
  state: string,
  area: string | null,
): string {
  const stateName = stateNames.get(state) ?? state;
  const name = area?.trim();
  if (!name || kind === "county" || state === "dc") return stateName;
  return `${countyName(state, name)}, ${stateName}`;
}

/**
 * Say how large a listed place is, such as "715,522 residents".
 * @param place Its residents or students, where the Census lists them.
 * @param place.population Residents.
 * @param place.enrollment Students.
 * @param locale The visitor's locale.
 * @returns The count with its unit, or null when there is none to show.
 */
export function placeSize(
  place: { population: number | null; enrollment: number | null },
  locale: string,
): string | null {
  const count = place.population ?? place.enrollment;
  if (!count) return null;
  const one = place.population === null ? "student" : "resident";
  return `${count.toLocaleString(locale)} ${count === 1 ? one : `${one}s`}`;
}

/**
 * Add the word a state uses for its counties, unless the name has its own.
 * @param state Postal code.
 * @param area Census county area name.
 * @returns Display name.
 */
function countyName(state: string, area: string): string {
  const label = directoryLabel(area);
  if (state === "ct") return `${label} planning region`;
  if (state === "la") return `${label} Parish`;
  // Two Virginia counties are named for cities. The rest ending in "City"
  // are cities outside any county.
  if (state === "va" && /^(?:Charles|James) City$/u.test(label))
    return `${label} County`;
  return /(?:City|County|Borough|Municipality|Census Area)$/u.test(label)
    ? label
    : `${label} County`;
}
